-- 078 - Technician-specific progress drafts and auditable edits before completion.
-- Draft notes never appear in service_order_progress, reports, or activity feeds.
-- Submitted progress remains immutable after order completion; edits preserve history.
BEGIN;

CREATE TABLE public.service_order_progress_drafts (
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE CASCADE,
  technician_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 2000),
  progress_type text NOT NULL DEFAULT 'update'
    CHECK (progress_type IN ('update','diagnostic','material_needed','waiting_client','waiting_parts','safety_stop','completion_note')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service_order_id, technician_id)
);
ALTER TABLE public.service_order_progress_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.service_order_progress_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_order_progress_drafts TO authenticated;

CREATE POLICY sod_technician_read_own ON public.service_order_progress_drafts
  FOR SELECT TO authenticated USING (
    technician_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
        AND p.role='technician' AND p.active=true AND coalesce(p.is_active,true)=true
    )
    AND EXISTS (
      SELECT 1 FROM public.service_order_technicians st
        WHERE st.service_order_id=service_order_progress_drafts.service_order_id
          AND st.technician_id=(SELECT auth.uid())
    )
  );

ALTER TABLE public.service_order_progress
  ADD COLUMN edited_at timestamptz;

ALTER TABLE public.service_order_events
  DROP CONSTRAINT IF EXISTS service_order_events_event_type_check;
ALTER TABLE public.service_order_events
  ADD CONSTRAINT service_order_events_event_type_check
    CHECK (event_type IN ('order_created','marked_ready','technician_assigned','technician_removed','technician_notified','order_started','order_reopened','visit_registered','progress_added','progress_edited','order_completed','order_cancelled','pdf_generated','email_sent','corrections_requested','order_approved','team_access_enabled'));
    
CREATE OR REPLACE FUNCTION public.save_service_order_progress_draft(
 p_order_id uuid, p_note text, p_progress_type text DEFAULT 'update'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_user uuid := auth.uid(); v_order public.service_orders; v_result public.service_order_progress_drafts;
BEGIN
  IF v_user IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.profiles p WHERE p.id=v_user
      AND p.role='technician' AND p.active=true AND coalesce(p.is_active,true)=true
  ) THEN
    RETURN jsonb_build_object('error','Solo técnicos activos pueden guardar borradores');
  END IF;
  SELECT * INTO v_order FROM public.service_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF v_order.status NOT IN ('assigned','in_progress','visited','changes_requested') THEN
    RETURN jsonb_build_object('error','La orden ya no admite borradores');
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.service_order_technicians st
    WHERE st.service_order_id=p_order_id AND st.technician_id=v_user) THEN
    RETURN jsonb_build_object('error','No participás de esta orden');
  END IF;
  IF p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 1 AND 2000 OR
     p_progress_type IS NULL OR p_progress_type NOT IN
    ('update','diagnostic','material_needed','waiting_client','waiting_parts','safety_stop','completion_note') THEN
    RETURN jsonb_build_object('error','La nota debe contener entre 1 y 2000 caracteres y un tipo válido');
  END IF;
  INSERT INTO public.service_order_progress_drafts(service_order_id,technician_id,note,progress_type,updated_at)
  VALUES(p_order_id,v_user,btrim(p_note),p_progress_type,now())
  ON CONFLICT(service_order_id,technician_id) DO UPDATE SET
    note=EXCLUDED.note,progress_type=EXCLUDED.progress_type,updated_at=now()
  RETURNING * INTO v_result;
  RETURN jsonb_build_object('success',true,'updated_at',v_result.updated_at);
END;
$$;
REVOKE ALL ON FUNCTION public.save_service_order_progress_draft(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_service_order_progress_draft(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.discard_service_order_progress_draft(
 p_order_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_user
      AND p.role='technician' AND p.active=true AND coalesce(p.is_active,true)=true) THEN
    RETURN jsonb_build_object('error','Solo técnicos activos pueden descartar borradores');
  END IF;
  DELETE FROM public.service_order_progress_drafts
    WHERE service_order_id=p_order_id AND technician_id=v_user;
  RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.discard_service_order_progress_draft(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discard_service_order_progress_draft(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.edit_service_order_progress(
 p_progress_id uuid, p_expected_note text, p_expected_type text,
 p_note text, p_progress_type text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_user uuid := auth.uid(); v_order_id uuid; v_order public.service_orders;
        v_progress public.service_order_progress; v_before jsonb; v_after jsonb;
BEGIN
  IF v_user IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_user
      AND p.role='technician' AND p.active=true AND coalesce(p.is_active,true)=true) THEN
    RETURN jsonb_build_object('error','Solo técnicos activos pueden editar avances propios');
  END IF;
  SELECT service_order_id INTO v_order_id
    FROM public.service_order_progress WHERE id=p_progress_id;
  IF v_order_id IS NULL THEN RETURN jsonb_build_object('error','Avance no encontrado'); END IF;
  -- Lock the order first, matching completion RPC lock order; prevents edit/completion races.
  SELECT * INTO v_order FROM public.service_orders WHERE id=v_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF v_order.status NOT IN ('in_progress','visited','changes_requested') THEN
    RETURN jsonb_build_object('error','No es posible editar un avance tras completar la orden');
  END IF;
  SELECT * INTO v_progress FROM public.service_order_progress WHERE id=p_progress_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Avance no encontrado'); END IF;
  IF v_progress.technician_id IS DISTINCT FROM v_user OR NOT EXISTS(
    SELECT 1 FROM public.service_order_technicians st
      WHERE st.service_order_id=v_order_id AND st.technician_id=v_user) THEN
    RETURN jsonb_build_object('error','Solo podés corregir tus propios avances');
  END IF;
  IF p_expected_note IS DISTINCT FROM v_progress.note OR
     p_expected_type IS DISTINCT FROM v_progress.progress_type THEN
    RETURN jsonb_build_object('error','Este avance cambió desde que lo abriste. Actualizá la orden.');
  END IF;
  IF p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 1 AND 2000 OR
    p_progress_type IS NULL OR p_progress_type NOT IN
    ('update','diagnostic','material_needed','waiting_client','waiting_parts','safety_stop','completion_note') THEN
    RETURN jsonb_build_object('error','La nota debe contener entre 1 y 2000 caracteres y un tipo válido');
  END IF;
  IF btrim(p_note)=v_progress.note AND p_progress_type=v_progress.progress_type THEN
    RETURN jsonb_build_object('success',true,'unchanged',true);
  END IF;
  v_before:=jsonb_build_object('note',v_progress.note,'progress_type',v_progress.progress_type);
  UPDATE public.service_order_progress
    SET note=btrim(p_note),progress_type=p_progress_type,edited_at=now()
    WHERE id=p_progress_id;
  v_after:=jsonb_build_object('note',btrim(p_note),'progress_type',p_progress_type);
  INSERT INTO public.service_order_events(service_order_id,event_type,performed_by,details)
    VALUES(v_order_id,'progress_edited',v_user,
      jsonb_build_object('progress_id',p_progress_id,'previous',v_before,'updated',v_after));
  INSERT INTO public.audit_logs(user_id,action,entity_type,entity_id,old_data,new_data)
    VALUES(v_user,'update','service_order_progress',p_progress_id,v_before,v_after);
  RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.edit_service_order_progress(uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_service_order_progress(uuid,text,text,text,text) TO authenticated;

-- All existing direct submissions continue to work. Publishing clears only the
-- submitting technician's draft in the same transaction, never somebody else's.
CREATE OR REPLACE FUNCTION public.add_service_order_progress(
 p_order_id uuid,p_note text,p_progress_type text DEFAULT 'update'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_role text; v_order public.service_orders; v_user uuid:=auth.uid();
BEGIN
  SELECT role INTO v_role FROM public.profiles
    WHERE id=v_user AND active=true AND coalesce(is_active,true)=true;
  IF v_user IS NULL OR v_role NOT IN ('admin','supervisor','technician') OR v_role IS NULL THEN
    RETURN jsonb_build_object('error','Sin permisos');
  END IF;
  SELECT * INTO v_order FROM public.service_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF v_order.status NOT IN ('in_progress','visited','changes_requested') THEN
    RETURN jsonb_build_object('error','Solo se agregan avances a trabajos en ejecución');
  END IF;
  IF v_role='technician' AND NOT EXISTS(
    SELECT 1 FROM public.service_order_technicians
    WHERE service_order_id=p_order_id AND technician_id=v_user
  ) THEN
    RETURN jsonb_build_object('error','Debés participar en la orden para registrar un avance');
  END IF;
  IF p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 1 AND 2000 OR
     p_progress_type IS NULL OR p_progress_type NOT IN
     ('update','diagnostic','material_needed','waiting_client','waiting_parts','safety_stop','completion_note') THEN
    RETURN jsonb_build_object('error','Completá una nota y un tipo de avance válidos');
  END IF;
  INSERT INTO public.service_order_progress(service_order_id,technician_id,note,progress_type)
    VALUES(p_order_id,v_user,btrim(p_note),p_progress_type);
  DELETE FROM public.service_order_progress_drafts
    WHERE service_order_id=p_order_id AND technician_id=v_user;
  INSERT INTO public.service_order_events(service_order_id,event_type,performed_by,details)
    VALUES(p_order_id,'progress_added',v_user,jsonb_build_object('type',p_progress_type));
  RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.add_service_order_progress(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_service_order_progress(uuid,text,text) TO authenticated;

-- An order cannot be completed while any teammate has a private unsent draft.
-- The lead receives an actionable error instead of silently stranding evidence.
CREATE OR REPLACE FUNCTION public.guard_service_order_unsubmitted_drafts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $draft_guard$
DECLARE v_pending integer;
BEGIN
  IF NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status THEN
    SELECT count(*) INTO v_pending FROM public.service_order_progress_drafts
      WHERE service_order_id=NEW.id;
    IF v_pending>0 THEN
      RAISE EXCEPTION 'Hay % borrador(es) de avance sin enviar. Los técnicos deben enviarlos o descartarlos antes de completar la orden.',v_pending
        USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$draft_guard$;
DROP TRIGGER IF EXISTS trg_guard_service_order_drafts ON public.service_orders;
CREATE TRIGGER trg_guard_service_order_drafts
  BEFORE UPDATE OF status ON public.service_orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_service_order_unsubmitted_drafts();

COMMIT;
