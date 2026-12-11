-- 077 Mobile photo access: allow after-work evidence until final closure/approval,
-- and enable intentional shared access on already-assigned or in-progress orders.
-- Do not touch work history, participants, lead roles, existing visits, or PDFs.
BEGIN;

ALTER TABLE public.service_order_events
  DROP CONSTRAINT IF EXISTS service_order_events_event_type_check;
ALTER TABLE public.service_order_events
  ADD CONSTRAINT service_order_events_event_type_check CHECK (event_type IN
    ('order_created', 'marked_ready', 'technician_assigned', 'technician_removed', 'technician_notified', 'order_started', 'order_reopened', 'visit_registered', 'progress_added', 'order_completed', 'order_cancelled', 'pdf_generated', 'email_sent', 'corrections_requested', 'order_approved', 'team_access_enabled'));

-- Photo storage permissions retain role, owner, membership and private-bucket restrictions.
DROP POLICY IF EXISTS work_evidence_upload ON storage.objects;
CREATE POLICY work_evidence_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id='work-evidence'
    AND owner_id=(SELECT auth.uid())::text
    AND array_length(storage.foldername(name),1)=3
    AND (storage.foldername(name))[1] IN ('claim','service_order')
    AND (storage.foldername(name))[3]=(SELECT auth.uid())::text
    AND (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$'
    AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
        AND p.active=true AND coalesce(p.is_active,true)=true
        AND p.role IN ('admin','supervisor','technician')
        AND (
          p.role IN ('admin','supervisor')
          OR (
            ((storage.foldername(name))[1]='claim' AND EXISTS (
              SELECT 1 FROM public.claims c WHERE c.id::text=(storage.foldername(name))[2]
                AND c.assigned_to=(SELECT auth.uid()) AND c.status IN ('assigned','in_progress','visited','resolved')
            ))
            OR ((storage.foldername(name))[1]='service_order' AND EXISTS (
              SELECT 1 FROM public.service_orders so
              JOIN public.service_order_technicians st ON st.service_order_id=so.id
              WHERE so.id::text=(storage.foldername(name))[2]
                AND st.technician_id=(SELECT auth.uid())
                AND so.status IN ('assigned','in_progress','visited','changes_requested','completed')
            ))
          )
        )
    )
    AND (
      ((storage.foldername(name))[1]='claim'
        AND EXISTS (SELECT 1 FROM public.claims c WHERE c.id::text=(storage.foldername(name))[2]
          AND c.status NOT IN ('closed','cancelled')))
      OR
      ((storage.foldername(name))[1]='service_order'
        AND EXISTS (SELECT 1 FROM public.service_orders so WHERE so.id::text=(storage.foldername(name))[2]
          AND so.status NOT IN ('draft','approved','cancelled')))
    )
  );

DROP POLICY IF EXISTS work_evidence_cleanup ON storage.objects;
CREATE POLICY work_evidence_cleanup ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id='work-evidence' AND owner_id=(SELECT auth.uid())::text
    AND created_at > now() - interval '2 hours'
    AND (
      EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
        AND p.role IN ('admin','supervisor') AND p.active=true
        AND coalesce(p.is_active,true)=true)
      OR ((storage.foldername(name))[1]='claim' AND EXISTS (
        SELECT 1 FROM public.claims c WHERE c.id::text=(storage.foldername(name))[2]
          AND c.assigned_to=(SELECT auth.uid())
          AND c.status IN ('assigned','in_progress','visited','resolved')
      ))
      OR ((storage.foldername(name))[1]='service_order' AND EXISTS (
        SELECT 1 FROM public.service_orders so
        JOIN public.service_order_technicians st ON st.service_order_id=so.id
        WHERE so.id::text=(storage.foldername(name))[2]
          AND st.technician_id=(SELECT auth.uid())
          AND so.status IN ('assigned','in_progress','visited','changes_requested','completed')
      ))
    )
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
      AND c.status IN ('open','assigned','in_progress','visited','resolved')
      AND (v_role IN ('admin','supervisor') OR c.assigned_to=v_user)) THEN
      RAISE EXCEPTION 'El reclamo no admite evidencia para este usuario' USING ERRCODE='42501';
    END IF;
  ELSE
    IF NOT EXISTS(SELECT 1 FROM public.service_orders so WHERE so.id=p_entity_id
      AND so.status IN ('ready','assigned','in_progress','visited','changes_requested','completed')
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

CREATE OR REPLACE FUNCTION public.share_active_service_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_order public.service_orders;
BEGIN
  IF v_admin IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
      WHERE p.id=v_admin AND p.role IN ('admin','supervisor')
        AND p.active=true AND coalesce(p.is_active,true)=true
  ) THEN
    RETURN jsonb_build_object('error','Solo administración puede habilitar acceso compartido');
  END IF;

  SELECT * INTO v_order FROM public.service_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF v_order.status NOT IN ('ready','assigned','in_progress','visited','changes_requested') THEN
    RETURN jsonb_build_object('error','Solo pueden compartirse órdenes activas sin aprobar');
  END IF;
  IF v_order.elevator_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.elevators
      WHERE id=v_order.elevator_id AND active=true
  ) THEN
    RETURN jsonb_build_object('error','Se necesita un ascensor activo');
  END IF;
  IF v_order.open_to_all THEN
    RETURN jsonb_build_object('success',true,'already_shared',true);
  END IF;

  UPDATE public.service_orders
    SET open_to_all=true,updated_at=now()
    WHERE id=p_order_id;
  INSERT INTO public.service_order_events(service_order_id,event_type,performed_by,details)
    VALUES(p_order_id,'team_access_enabled',v_admin,
      jsonb_build_object('shared',true,'preserved_assignments',true));
  RETURN jsonb_build_object('success',true,'open_to_all',true);
END;
$$;
REVOKE ALL ON FUNCTION public.share_active_service_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.share_active_service_order(uuid) TO authenticated;
COMMIT;
