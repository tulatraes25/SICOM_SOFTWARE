-- Save an editable maintenance record and its checklist as one transaction.
-- Invoker security keeps the existing table grants and RLS policies in force.
BEGIN;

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
    service_date, service_type, operational_status_at_service,
    conservation_status_at_service, description, observations, technical_report
  ) VALUES (
    p_record_id, p_elevator_id, v_user, 'draft',
    (p_values ->> 'service_date')::date,
    p_values ->> 'service_type',
    p_values ->> 'operational_status_at_service',
    p_values ->> 'conservation_status_at_service',
    coalesce(p_values ->> 'description', ''),
    coalesce(p_values ->> 'observations', ''),
    coalesce(p_values ->> 'technical_report', '')
  )
  ON CONFLICT (id) DO UPDATE SET
    service_date = EXCLUDED.service_date,
    service_type = EXCLUDED.service_type,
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

COMMIT;
