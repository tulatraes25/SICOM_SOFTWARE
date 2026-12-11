-- 076 - Fotografías de trabajo en reclamos y órdenes de servicio.
-- Bucket privado, trazabilidad inmutable y acceso exclusivamente por permisos del trabajo.
BEGIN;
CREATE TABLE IF NOT EXISTS public.work_evidence_photos (
  id uuid PRIMARY KEY,
  entity_type text NOT NULL CHECK (entity_type IN ('claim','service_order')),
  claim_id uuid REFERENCES public.claims(id) ON DELETE RESTRICT,
  service_order_id uuid REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  stage text NOT NULL CHECK (stage IN ('before','during','after')),
  caption text NOT NULL DEFAULT '' CHECK (length(caption)<=500),
  storage_object_id uuid NOT NULL UNIQUE REFERENCES storage.objects(id) ON DELETE RESTRICT,
  storage_path text NOT NULL UNIQUE,
  file_size bigint NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT evidence_one_parent CHECK (
    (entity_type='claim' AND claim_id IS NOT NULL AND service_order_id IS NULL)
    OR (entity_type='service_order' AND service_order_id IS NOT NULL AND claim_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS work_evidence_claim_idx ON public.work_evidence_photos(claim_id,uploaded_at DESC);
CREATE INDEX IF NOT EXISTS work_evidence_order_idx ON public.work_evidence_photos(service_order_id,uploaded_at DESC);
ALTER TABLE public.work_evidence_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.work_evidence_photos FROM public,anon,authenticated;
GRANT SELECT ON public.work_evidence_photos TO authenticated;
DROP POLICY IF EXISTS work_evidence_read ON public.work_evidence_photos;
CREATE POLICY work_evidence_read ON public.work_evidence_photos FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
      AND p.active=true AND coalesce(p.is_active,true)=true
      AND p.role IN ('admin','supervisor','technician'))
    AND (
      (entity_type='claim' AND EXISTS (SELECT 1 FROM public.claims c WHERE c.id=claim_id))
      OR (entity_type='service_order' AND EXISTS (SELECT 1 FROM public.service_orders so WHERE so.id=service_order_id))
    )
  );

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('work-evidence','work-evidence',false,10485760,ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public=false,
  file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- Se exige pertenecer al trabajo al cargar evidencia como técnico.
DROP POLICY IF EXISTS work_evidence_upload ON storage.objects;
CREATE POLICY work_evidence_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id='work-evidence'
    AND owner_id=(SELECT auth.uid())::text
    AND array_length(storage.foldername(name),1)=3
    AND (storage.foldername(name))[1] IN ('claim','service_order')
    AND (storage.foldername(name))[3]=(SELECT auth.uid())::text
    AND (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg
    AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
        AND p.active=true AND coalesce(p.is_active,true)=true
        AND p.role IN ('admin','supervisor','technician')
        AND (
          p.role IN ('admin','supervisor')
          OR (
            ((storage.foldername(name))[1]='claim' AND EXISTS (
              SELECT 1 FROM public.claims c WHERE c.id::text=(storage.foldername(name))[2]
                AND c.assigned_to=(SELECT auth.uid()) AND c.status IN ('assigned','in_progress','visited')
            ))
            OR ((storage.foldername(name))[1]='service_order' AND EXISTS (
              SELECT 1 FROM public.service_orders so
              JOIN public.service_order_technicians st ON st.service_order_id=so.id
              WHERE so.id::text=(storage.foldername(name))[2]
                AND st.technician_id=(SELECT auth.uid())
                AND so.status IN ('assigned','in_progress','visited','changes_requested')
            ))
          )
        )
    )
    AND (
      ((storage.foldername(name))[1]='claim'
        AND EXISTS (SELECT 1 FROM public.claims c WHERE c.id::text=(storage.foldername(name))[2]
          AND c.status NOT IN ('closed','cancelled','resolved')))
      OR
      ((storage.foldername(name))[1]='service_order'
        AND EXISTS (SELECT 1 FROM public.service_orders so WHERE so.id::text=(storage.foldername(name))[2]
          AND so.status NOT IN ('draft','completed','approved','cancelled')))
    )
  );

DROP POLICY IF EXISTS work_evidence_download ON storage.objects;
CREATE POLICY work_evidence_download ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id='work-evidence'
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
      AND p.active=true AND coalesce(p.is_active,true)=true)
    AND (
      EXISTS (SELECT 1 FROM public.work_evidence_photos ep WHERE ep.storage_path=name)
      OR (owner_id=(SELECT auth.uid())::text
        AND NOT EXISTS (SELECT 1 FROM public.work_evidence_photos ep WHERE ep.storage_path=name))
    )
  );
DROP POLICY IF EXISTS work_evidence_cleanup ON storage.objects;
CREATE POLICY work_evidence_cleanup ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id='work-evidence' AND owner_id=(SELECT auth.uid())::text
    AND NOT EXISTS (SELECT 1 FROM public.work_evidence_photos ep WHERE ep.storage_path=name)
  );

CREATE OR REPLACE FUNCTION public.register_work_evidence_photo(
  p_id uuid,p_entity_type text,p_entity_id uuid,p_stage text,p_caption text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
AS $$
DECLARE v_user uuid:=auth.uid(); v_role text;
  v_object storage.objects; v_result public.work_evidence_photos;
  v_path text; v_size bigint;
BEGIN
  SELECT role INTO v_role FROM public.profiles
  WHERE id=v_user AND active=true AND coalesce(is_active,true)=true;
  IF v_role NOT IN ('admin','supervisor','technician') OR v_role IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_entity_id IS NULL OR p_entity_type NOT IN ('claim','service_order')
      OR p_stage NOT IN ('before','during','after')
      OR length(coalesce(p_caption,''))>500 THEN
    RAISE EXCEPTION 'Parámetros inválidos' USING ERRCODE='22023';
  END IF;
  IF p_entity_type='claim' THEN
    IF NOT EXISTS(SELECT 1 FROM public.claims c WHERE c.id=p_entity_id
      AND c.status IN ('open','assigned','in_progress','visited')
      AND (v_role IN ('admin','supervisor') OR c.assigned_to=v_user)) THEN
      RAISE EXCEPTION 'El reclamo no admite evidencia para este usuario' USING ERRCODE='42501';
    END IF;
  ELSE
    IF NOT EXISTS(SELECT 1 FROM public.service_orders so WHERE so.id=p_entity_id
      AND so.status IN ('ready','assigned','in_progress','visited','changes_requested')
      AND (v_role IN ('admin','supervisor') OR EXISTS (
        SELECT 1 FROM public.service_order_technicians st
        WHERE st.service_order_id=so.id AND st.technician_id=v_user))) THEN
      RAISE EXCEPTION 'La orden no admite evidencia para este usuario' USING ERRCODE='42501';
    END IF;
  END IF;
  v_path:=p_entity_type||'/'||p_entity_id||'/'||v_user||'/'||p_id||'.jpg';
  SELECT * INTO v_object FROM storage.objects
    WHERE bucket_id='work-evidence' AND name=v_path
      AND owner_id=v_user::text FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fotografía no encontrada' USING ERRCODE='22023'; END IF;
  IF v_object.metadata->>'mimetype' IS DISTINCT FROM 'image/jpeg'
     OR coalesce(v_object.metadata->>'size','') !~ '^[0-9]{1,12}$' THEN
    RAISE EXCEPTION 'Archivo de imagen inválido' USING ERRCODE='22023';
  END IF;
  v_size:=(v_object.metadata->>'size')::bigint;
  IF v_size NOT BETWEEN 1 AND 10485760 THEN
    RAISE EXCEPTION 'La fotografía debe pesar menos de 10 MB' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_result FROM public.work_evidence_photos WHERE id=p_id;
  IF FOUND THEN
    IF v_result.storage_path IS DISTINCT FROM v_path THEN
      RAISE EXCEPTION 'Identificador reutilizado' USING ERRCODE='22023';
    END IF;
    RETURN to_jsonb(v_result);
  END IF;
  INSERT INTO public.work_evidence_photos(id,entity_type,claim_id,service_order_id,
    stage,caption,storage_object_id,storage_path,file_size,uploaded_by)
  VALUES(p_id,p_entity_type,
    CASE WHEN p_entity_type='claim' THEN p_entity_id END,
    CASE WHEN p_entity_type='service_order' THEN p_entity_id END,
    p_stage,coalesce(btrim(p_caption),''),v_object.id,v_path,v_size,v_user)
  RETURNING * INTO v_result;
  INSERT INTO public.audit_logs(user_id,action,entity_type,entity_id,new_data)
    VALUES(v_user,'create','work_evidence_photos',p_id,to_jsonb(v_result));
  RETURN to_jsonb(v_result);
END;
$$;
REVOKE ALL ON FUNCTION public.register_work_evidence_photo(uuid,text,uuid,text,text)
  FROM public,anon;
GRANT EXECUTE ON FUNCTION public.register_work_evidence_photo(uuid,text,uuid,text,text)
  TO authenticated;
COMMIT;

    AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
        AND p.active=true AND coalesce(p.is_active,true)=true
        AND p.role IN ('admin','supervisor','technician')
        AND (
          p.role IN ('admin','supervisor')
          OR (
            ((storage.foldername(name))[1]='claim' AND EXISTS (
              SELECT 1 FROM public.claims c WHERE c.id::text=(storage.foldername(name))[2]
                AND c.assigned_to=(SELECT auth.uid()) AND c.status IN ('assigned','in_progress','visited')
            ))
            OR ((storage.foldername(name))[1]='service_order' AND EXISTS (
              SELECT 1 FROM public.service_orders so
              JOIN public.service_order_technicians st ON st.service_order_id=so.id
              WHERE so.id::text=(storage.foldername(name))[2]
                AND st.technician_id=(SELECT auth.uid())
                AND so.status IN ('assigned','in_progress','visited','changes_requested')
            ))
          )
        )
    )
    AND (
      ((storage.foldername(name))[1]='claim'
        AND EXISTS (SELECT 1 FROM public.claims c WHERE c.id::text=(storage.foldername(name))[2]
          AND c.status NOT IN ('closed','cancelled','resolved')))
      OR
      ((storage.foldername(name))[1]='service_order'
        AND EXISTS (SELECT 1 FROM public.service_orders so WHERE so.id::text=(storage.foldername(name))[2]
          AND so.status NOT IN ('draft','completed','approved','cancelled')))
    )
  );

DROP POLICY IF EXISTS work_evidence_download ON storage.objects;
CREATE POLICY work_evidence_download ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id='work-evidence'
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
      AND p.active=true AND coalesce(p.is_active,true)=true)
    AND (
      EXISTS (SELECT 1 FROM public.work_evidence_photos ep WHERE ep.storage_path=name)
      OR (owner_id=(SELECT auth.uid())::text
        AND NOT EXISTS (SELECT 1 FROM public.work_evidence_photos ep WHERE ep.storage_path=name))
    )
  );
DROP POLICY IF EXISTS work_evidence_cleanup ON storage.objects;
CREATE POLICY work_evidence_cleanup ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id='work-evidence' AND owner_id=(SELECT auth.uid())::text
    AND NOT EXISTS (SELECT 1 FROM public.work_evidence_photos ep WHERE ep.storage_path=name)
  );

CREATE OR REPLACE FUNCTION public.register_work_evidence_photo(
  p_id uuid,p_entity_type text,p_entity_id uuid,p_stage text,p_caption text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
AS $$
DECLARE v_user uuid:=auth.uid(); v_role text;
  v_object storage.objects; v_result public.work_evidence_photos;
  v_path text; v_size bigint;
BEGIN
  SELECT role INTO v_role FROM public.profiles
  WHERE id=v_user AND active=true AND coalesce(is_active,true)=true;
  IF v_role NOT IN ('admin','supervisor','technician') OR v_role IS NULL THEN
    RAISE EXCEPTION 'Acceso denegado' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_entity_id IS NULL OR p_entity_type NOT IN ('claim','service_order')
      OR p_stage NOT IN ('before','during','after')
      OR length(coalesce(p_caption,''))>500 THEN
    RAISE EXCEPTION 'Parámetros inválidos' USING ERRCODE='22023';
  END IF;
  IF p_entity_type='claim' THEN
    IF NOT EXISTS(SELECT 1 FROM public.claims c WHERE c.id=p_entity_id
      AND c.status IN ('open','assigned','in_progress','visited')
      AND (v_role IN ('admin','supervisor') OR c.assigned_to=v_user)) THEN
      RAISE EXCEPTION 'El reclamo no admite evidencia para este usuario' USING ERRCODE='42501';
    END IF;
  ELSE
    IF NOT EXISTS(SELECT 1 FROM public.service_orders so WHERE so.id=p_entity_id
      AND so.status IN ('ready','assigned','in_progress','visited','changes_requested')
      AND (v_role IN ('admin','supervisor') OR EXISTS (
        SELECT 1 FROM public.service_order_technicians st
        WHERE st.service_order_id=so.id AND st.technician_id=v_user))) THEN
      RAISE EXCEPTION 'La orden no admite evidencia para este usuario' USING ERRCODE='42501';
    END IF;
  END IF;
  v_path:=p_entity_type||'/'||p_entity_id||'/'||v_user||'/'||p_id||'.jpg';
  SELECT * INTO v_object FROM storage.objects
    WHERE bucket_id='work-evidence' AND name=v_path
      AND owner_id=v_user::text FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fotografía no encontrada' USING ERRCODE='22023'; END IF;
  IF v_object.metadata->>'mimetype' IS DISTINCT FROM 'image/jpeg'
     OR coalesce(v_object.metadata->>'size','') !~ '^[0-9]{1,12}$' THEN
    RAISE EXCEPTION 'Archivo de imagen inválido' USING ERRCODE='22023';
  END IF;
  v_size:=(v_object.metadata->>'size')::bigint;
  IF v_size NOT BETWEEN 1 AND 10485760 THEN
    RAISE EXCEPTION 'La fotografía debe pesar menos de 10 MB' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_result FROM public.work_evidence_photos WHERE id=p_id;
  IF FOUND THEN
    IF v_result.storage_path IS DISTINCT FROM v_path THEN
      RAISE EXCEPTION 'Identificador reutilizado' USING ERRCODE='22023';
    END IF;
    RETURN to_jsonb(v_result);
  END IF;
  INSERT INTO public.work_evidence_photos(id,entity_type,claim_id,service_order_id,
    stage,caption,storage_object_id,storage_path,file_size,uploaded_by)
  VALUES(p_id,p_entity_type,
    CASE WHEN p_entity_type='claim' THEN p_entity_id END,
    CASE WHEN p_entity_type='service_order' THEN p_entity_id END,
    p_stage,coalesce(btrim(p_caption),''),v_object.id,v_path,v_size,v_user)
  RETURNING * INTO v_result;
  INSERT INTO public.audit_logs(user_id,action,entity_type,entity_id,new_data)
    VALUES(v_user,'create','work_evidence_photos',p_id,to_jsonb(v_result));
  RETURN to_jsonb(v_result);
END;
$$;
REVOKE ALL ON FUNCTION public.register_work_evidence_photo(uuid,text,uuid,text,text)
  FROM public,anon;
GRANT EXECUTE ON FUNCTION public.register_work_evidence_photo(uuid,text,uuid,text,text)
  TO authenticated;
COMMIT;
