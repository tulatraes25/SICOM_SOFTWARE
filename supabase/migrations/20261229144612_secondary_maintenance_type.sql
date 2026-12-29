-- One intervention, one checklist, two distinct service categories at most.
-- Existing records and old clients still have a single primary type.
SET LOCAL lock_timeout = '4s';
ALTER TABLE public.service_records ADD COLUMN secondary_service_type text
  CONSTRAINT service_records_secondary_type_check CHECK (
    secondary_service_type IS NULL OR (
      secondary_service_type IN ('preventivo','correctivo','emergencia','inspeccion','instalacion','otro')
      AND secondary_service_type <> service_type
    )
  );


CREATE OR REPLACE FUNCTION public.save_service_record_draft(
  p_record_id uuid,
  p_elevator_id uuid,
  p_values jsonb,
  p_checklist jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_role text;
  v_record public.service_records;
BEGIN
  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.id = v_user AND p.active = true AND coalesce(p.is_active, true) = true;

  IF v_user IS NULL OR v_role IS NULL OR v_role NOT IN ('technician', 'admin') THEN
    RAISE EXCEPTION 'No tenés permisos para guardar este mantenimiento'
      USING ERRCODE = '42501';
  END IF;

  IF p_record_id IS NULL OR p_elevator_id IS NULL
     OR jsonb_typeof(p_values) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_checklist) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Los datos del mantenimiento y del checklist no son válidos'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_checklist) AS item
    WHERE jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR nullif(btrim(item ->> 'item_name'), '') IS NULL
       OR item ->> 'status' IS NULL
       OR item ->> 'status' NOT IN ('ok', 'needs_attention', 'failed', 'na')
  ) THEN
    RAISE EXCEPTION 'El checklist contiene un control sin nombre o con estado inválido'
      USING ERRCODE = '22023';
  END IF;

  -- The client retains this UUID for retries after an uncertain HTTP response.
  -- ON CONFLICT locks the same row; only its permitted editable fields change.
  -- Existing technician, elevator, review fields and status are never replaced.
  INSERT INTO public.service_records AS existing (
    id, elevator_id, technician_id, status,
    service_date, service_type, secondary_service_type, operational_status_at_service,
    conservation_status_at_service, description, observations, technical_report
  ) VALUES (
    p_record_id, p_elevator_id, v_user, 'draft',
    (p_values ->> 'service_date')::date,
    p_values ->> 'service_type',
    p_values ->> 'secondary_service_type',
    p_values ->> 'operational_status_at_service',
    p_values ->> 'conservation_status_at_service',
    coalesce(p_values ->> 'description', ''),
    coalesce(p_values ->> 'observations', ''),
    coalesce(p_values ->> 'technical_report', '')
  )
  ON CONFLICT (id) DO UPDATE SET
    service_date = EXCLUDED.service_date,
    service_type = EXCLUDED.service_type,
    -- Missing key: an old client. Explicit JSON null: user cleared the selection.
    secondary_service_type = CASE WHEN p_values ? 'secondary_service_type'
      THEN EXCLUDED.secondary_service_type ELSE existing.secondary_service_type END,
    operational_status_at_service = EXCLUDED.operational_status_at_service,
    conservation_status_at_service = EXCLUDED.conservation_status_at_service,
    description = EXCLUDED.description,
    observations = EXCLUDED.observations,
    technical_report = EXCLUDED.technical_report,
    updated_at = now()
  WHERE existing.elevator_id = p_elevator_id
    AND existing.status IN ('draft', 'rejected')
    AND (existing.technician_id = v_user OR v_role = 'admin')
  RETURNING * INTO v_record;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El mantenimiento ya no admite cambios o no tenés acceso'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.service_checklist_items
  WHERE service_record_id = v_record.id;

  INSERT INTO public.service_checklist_items (service_record_id, item_name, status, notes)
  SELECT v_record.id, item ->> 'item_name', item ->> 'status', coalesce(item ->> 'notes', '')
  FROM jsonb_array_elements(p_checklist) AS item;

  RETURN to_jsonb(v_record);
END;
$$;

REVOKE ALL ON FUNCTION public.save_service_record_draft(uuid, uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_service_record_draft(uuid, uuid, jsonb, jsonb) TO authenticated;


-- Preserve the responsible portal's existing result schema, scope and grants.
CREATE OR REPLACE FUNCTION public.get_responsible_service_records(p_elevator_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, elevator_id uuid, technician_id uuid, service_date date, service_time time without time zone, service_type text, status text, description text, technical_report text, observations text, operational_status_at_service text, conservation_status_at_service text, approved_at timestamp with time zone, final_report_text text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    sr.id, sr.elevator_id, sr.technician_id, sr.service_date,
    sr.service_time, concat_ws(' + ', sr.service_type, sr.secondary_service_type), sr.status,
    sr.description, sr.technical_report, sr.observations,
    sr.operational_status_at_service, sr.conservation_status_at_service,
    sr.approved_at, sr.final_report_text
  FROM service_records sr
  JOIN elevators e ON e.id = sr.elevator_id
  WHERE public.is_active_responsible()
    AND sr.status = 'approved'
    AND e.responsible_user_id = auth.uid()
    AND e.active = true
    AND (p_elevator_id IS NULL OR sr.elevator_id = p_elevator_id)
  ORDER BY sr.service_date DESC;
$function$;
REVOKE ALL ON FUNCTION public.get_responsible_service_records(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_responsible_service_records(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
