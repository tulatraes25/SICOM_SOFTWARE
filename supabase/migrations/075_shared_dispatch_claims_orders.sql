-- 075 - Despacho compartido de reclamos y órdenes sin asignación individual
-- Publicar órdenes es explícito; borradores no se muestran a técnicos.
-- El alta de participantes no sustituye la aprobación ni el libro de visitas.
BEGIN;

ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS open_to_all boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_service_orders_open_pool
  ON public.service_orders (status, created_at DESC)
  WHERE open_to_all = true;

-- Reclamos libres son visibles a todos los técnicos activos.
DROP POLICY IF EXISTS claims_technician_select ON public.claims;
CREATE POLICY claims_technician_select ON public.claims
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role = 'technician' AND p.active = true AND coalesce(p.is_active, true) = true)
    AND (
      assigned_to = (SELECT auth.uid())
      OR (assigned_to IS NULL AND status = 'open')
    )
  );

DROP POLICY IF EXISTS ce_technician_select ON public.claim_events;
CREATE POLICY ce_technician_select ON public.claim_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role = 'technician' AND p.active = true AND coalesce(p.is_active, true) = true)
    AND EXISTS (SELECT 1 FROM public.claims c WHERE c.id = claim_id)
  );

-- Las órdenes de grupo permanecen visibles a todos cuando el primer técnico se une.
DROP POLICY IF EXISTS so_technician_select ON public.service_orders;
CREATE POLICY so_technician_select ON public.service_orders
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role = 'technician' AND p.active = true AND coalesce(p.is_active, true) = true)
    AND (public.is_service_order_technician(id)
      OR (open_to_all AND status NOT IN ('draft','cancelled')))
  );

DROP POLICY IF EXISTS sot_technician_select_shared ON public.service_order_technicians;
CREATE POLICY sot_technician_select_shared ON public.service_order_technicians
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role = 'technician' AND p.active = true AND coalesce(p.is_active, true) = true)
    AND EXISTS (SELECT 1 FROM public.service_orders so
      WHERE so.id = service_order_id AND so.open_to_all AND so.status <> 'draft')
  );
DROP POLICY IF EXISTS soe_technician_select_shared ON public.service_order_events;
CREATE POLICY soe_technician_select_shared ON public.service_order_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role = 'technician' AND p.active = true AND coalesce(p.is_active, true) = true)
    AND EXISTS (SELECT 1 FROM public.service_orders so
      WHERE so.id = service_order_id AND so.open_to_all AND so.status <> 'draft')
  );
DROP POLICY IF EXISTS sop_technician_select_shared ON public.service_order_progress;
CREATE POLICY sop_technician_select_shared ON public.service_order_progress
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role = 'technician' AND p.active = true AND coalesce(p.is_active, true) = true)
    AND EXISTS (SELECT 1 FROM public.service_orders so
      WHERE so.id = service_order_id AND so.open_to_all AND so.status <> 'draft')
  );

-- Un reclamo libre se toma exactamente una vez bajo bloqueo de fila.
CREATE OR REPLACE FUNCTION public.take_open_claim(p_claim_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user uuid := auth.uid(); v_claim public.claims; v_role text;
BEGIN
  SELECT role INTO v_role FROM public.profiles
  WHERE id = v_user AND active = true AND coalesce(is_active,true)=true;
  IF v_role IS DISTINCT FROM 'technician' THEN
    RETURN jsonb_build_object('error','Solo los técnicos activos pueden tomar reclamos');
  END IF;
  SELECT * INTO v_claim FROM public.claims WHERE id=p_claim_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Reclamo no encontrado'); END IF;
  IF v_claim.assigned_to = v_user AND v_claim.status IN ('assigned','in_progress','visited') THEN
    RETURN jsonb_build_object('success',true,'already_taken',true);
  END IF;
  IF v_claim.assigned_to IS NOT NULL OR v_claim.status <> 'open' THEN
    RETURN jsonb_build_object('error','Otro técnico ya tomó el reclamo o dejó de estar disponible');
  END IF;
  UPDATE public.claims SET assigned_to=v_user, assigned_at=now(),
    status='assigned', updated_at=now() WHERE id=p_claim_id;
  UPDATE public.service_cases SET assigned_to=v_user, updated_at=now()
    WHERE id=v_claim.service_case_id AND status NOT IN ('closed','cancelled');
  INSERT INTO public.claim_events(claim_id,event_type,performed_by,details)
    VALUES(p_claim_id,'assigned',v_user,jsonb_build_object('technician_id',v_user,'source','self_dispatch'));
  RETURN jsonb_build_object('success',true,'assigned_to',v_user);
END;
$$;
REVOKE ALL ON FUNCTION public.take_open_claim(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.take_open_claim(uuid) TO authenticated;

-- Impedir que un técnico cualquiera resuelva un reclamo de otra persona
-- (el RPC anterior no comprobaba el asignado).
CREATE OR REPLACE FUNCTION public.resolve_claim(p_claim_id uuid,p_resolution text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_role text; v_claim public.claims;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id=auth.uid()
    AND active=true AND coalesce(is_active,true)=true;
  IF v_role NOT IN ('admin','supervisor','technician') OR v_role IS NULL THEN
    RETURN jsonb_build_object('error','Sin permisos');
  END IF;
  IF p_resolution IS NULL OR char_length(btrim(p_resolution)) < 3
    OR char_length(p_resolution)>2000 THEN
    RETURN jsonb_build_object('error','Indicá un resumen de resolución válido');
  END IF;
  SELECT * INTO v_claim FROM public.claims WHERE id=p_claim_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Reclamo no encontrado'); END IF;
  IF v_role='technician' AND v_claim.assigned_to IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('error','No estás asignado a este reclamo');
  END IF;
  IF v_claim.status NOT IN ('in_progress','visited') THEN
    RETURN jsonb_build_object('error','Solo reclamos en atención pueden resolverse');
  END IF;
  UPDATE public.claims SET status='resolved', resolved_at=now(), resolved_by=auth.uid(),
    resolution_summary=btrim(p_resolution), updated_at=now() WHERE id=p_claim_id;
  INSERT INTO public.claim_events(claim_id,event_type,performed_by,details)
  VALUES(p_claim_id,'resolved',auth.uid(),jsonb_build_object('resolution',btrim(p_resolution)));
  RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.resolve_claim(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_claim(uuid,text) TO authenticated;

-- La empresa publica la orden a todos sólo después de terminar el borrador.
CREATE OR REPLACE FUNCTION public.publish_open_service_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_role text; v_order public.service_orders;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id=auth.uid()
    AND active=true AND coalesce(is_active,true)=true;
  IF v_role NOT IN ('admin','supervisor') OR v_role IS NULL THEN
    RETURN jsonb_build_object('error','Sin permisos para publicar órdenes');
  END IF;
  SELECT * INTO v_order FROM public.service_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF v_order.status NOT IN ('draft','ready') THEN
    RETURN jsonb_build_object('error','Sólo se publican órdenes sin iniciar');
  END IF;
  IF EXISTS (SELECT 1 FROM public.service_order_technicians WHERE service_order_id=p_order_id) THEN
    RETURN jsonb_build_object('error','La orden ya tiene técnicos asignados');
  END IF;
  IF v_order.elevator_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.elevators WHERE id=v_order.elevator_id AND active=true) THEN
    RETURN jsonb_build_object('error','La orden necesita un ascensor activo');
  END IF;
  IF v_order.status='ready' AND v_order.open_to_all THEN
    RETURN jsonb_build_object('success',true,'already_published',true);
  END IF;
  UPDATE public.service_orders SET status='ready', open_to_all=true,
    ready_by=coalesce(ready_by,auth.uid()),ready_at=coalesce(ready_at,now()),updated_at=now()
    WHERE id=p_order_id;
  INSERT INTO public.service_order_events(service_order_id,event_type,performed_by,details)
    VALUES(p_order_id,'marked_ready',auth.uid(),jsonb_build_object('open_to_all',true));
  RETURN jsonb_build_object('success',true,'status','ready','open_to_all',true);
END;
$$;
REVOKE ALL ON FUNCTION public.publish_open_service_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_open_service_order(uuid) TO authenticated;

-- Cada técnico se suma por iniciativa propia, incluso cuando otros ya trabajan.
CREATE OR REPLACE FUNCTION public.join_open_service_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user uuid:=auth.uid(); v_order public.service_orders; v_lead boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user
    AND p.role='technician' AND p.active=true AND coalesce(p.is_active,true)=true) THEN
    RETURN jsonb_build_object('error','Sólo técnicos activos pueden participar');
  END IF;
  SELECT * INTO v_order FROM public.service_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF NOT v_order.open_to_all OR v_order.status NOT IN
    ('ready','assigned','in_progress','visited','changes_requested') THEN
    RETURN jsonb_build_object('error','La orden no está abierta para todos');
  END IF;
  IF v_order.elevator_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.elevators WHERE id=v_order.elevator_id AND active=true) THEN
    RETURN jsonb_build_object('error','La orden no tiene ascensor activo');
  END IF;
  IF EXISTS (SELECT 1 FROM public.service_order_technicians
    WHERE service_order_id=p_order_id AND technician_id=v_user) THEN
    RETURN jsonb_build_object('success',true,'already_joined',true);
  END IF;
  v_lead:=NOT EXISTS (SELECT 1 FROM public.service_order_technicians
    WHERE service_order_id=p_order_id AND is_lead=true);
  INSERT INTO public.service_order_technicians(
    service_order_id,technician_id,assigned_by,is_lead,accepted_at
  ) VALUES(p_order_id,v_user,v_user,v_lead,now());
  UPDATE public.service_orders SET
    status=CASE WHEN status='ready' THEN 'assigned' ELSE status END,
    assigned_at=coalesce(assigned_at,now()),updated_at=now()
    WHERE id=p_order_id;
  INSERT INTO public.service_order_events(service_order_id,event_type,performed_by,details)
    VALUES(p_order_id,'technician_assigned',v_user,
      jsonb_build_object('technician_id',v_user,'self_joined',true,'is_lead',v_lead));
  RETURN jsonb_build_object('success',true,'is_lead',v_lead);
END;
$$;
REVOKE ALL ON FUNCTION public.join_open_service_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_open_service_order(uuid) TO authenticated;

-- La asignación administrativa individual cierra la modalidad compartida.
-- Evita borrar participantes de una orden que ya están trabajando.
CREATE OR REPLACE FUNCTION public.assign_service_order_technicians(
  p_order_id uuid, p_technician_ids uuid[], p_is_lead uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user uuid:=auth.uid(); v_order public.service_orders; v_tid uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=v_user
    AND p.role IN ('admin','supervisor') AND p.active=true AND coalesce(p.is_active,true)=true) THEN
    RETURN jsonb_build_object('error','Sin permisos para asignar técnicos');
  END IF;
  SELECT * INTO v_order FROM public.service_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF v_order.status NOT IN ('draft','ready','assigned') THEN
    RETURN jsonb_build_object('error','La orden no está disponible para asignación');
  END IF;
  IF v_order.open_to_all AND EXISTS (
    SELECT 1 FROM public.service_order_technicians WHERE service_order_id=p_order_id) THEN
    RETURN jsonb_build_object('error','El equipo ya comenzó a integrarse. No se puede borrar a los participantes.');
  END IF;
  IF v_order.elevator_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.elevators WHERE id=v_order.elevator_id AND active=true) THEN
    RETURN jsonb_build_object('error','La orden debe tener un ascensor activo');
  END IF;
  IF array_length(p_technician_ids,1) IS DISTINCT FROM 1 THEN
    RETURN jsonb_build_object('error','Debe seleccionar un técnico');
  END IF;
  v_tid:=p_technician_ids[1];
  IF p_is_lead IS NOT NULL AND p_is_lead IS DISTINCT FROM v_tid THEN
    RETURN jsonb_build_object('error','El técnico principal debe coincidir');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE id=v_tid
    AND role='technician' AND active=true AND coalesce(is_active,true)=true) THEN
    RETURN jsonb_build_object('error','El técnico seleccionado está inactivo o no existe');
  END IF;
  DELETE FROM public.service_order_technicians WHERE service_order_id=p_order_id;
  INSERT INTO public.service_order_technicians(service_order_id,technician_id,assigned_by,is_lead)
  VALUES(p_order_id,v_tid,v_user,true);
  UPDATE public.service_orders SET status='assigned',open_to_all=false,
    assigned_at=coalesce(assigned_at,now()),updated_at=now() WHERE id=p_order_id;
  INSERT INTO public.service_order_events(service_order_id,event_type,performed_by,details)
  VALUES(p_order_id,'technician_assigned',v_user,jsonb_build_object('technician_id',v_tid,'assigned_by',v_user));
  RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.assign_service_order_technicians(uuid,uuid[],uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.assign_service_order_technicians(uuid,uuid[],uuid) TO authenticated;


-- El inicio y la resolución siguen siendo exclusivos del responsable técnico,
-- aun cuando otro técnico pueda ver reclamos disponibles.
CREATE OR REPLACE FUNCTION public.start_claim_work(p_claim_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_role text; v_claim public.claims;
BEGIN
  SELECT role INTO v_role FROM public.profiles
  WHERE id=auth.uid() AND active=true AND coalesce(is_active,true)=true;
  IF v_role NOT IN ('admin','supervisor','technician') OR v_role IS NULL THEN
    RETURN jsonb_build_object('error','Sin permisos');
  END IF;
  SELECT * INTO v_claim FROM public.claims WHERE id=p_claim_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Reclamo no encontrado'); END IF;
  IF v_role='technician' AND v_claim.assigned_to IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('error','No estás asignado a este reclamo');
  END IF;
  IF v_claim.status <> 'assigned' THEN
    RETURN jsonb_build_object('error','Solo reclamos asignados pueden iniciarse');
  END IF;
  UPDATE public.claims SET status='in_progress', updated_at=now() WHERE id=p_claim_id;
  INSERT INTO public.claim_events(claim_id,event_type,performed_by,details)
  VALUES(p_claim_id,'status_changed',auth.uid(),jsonb_build_object('to','in_progress'));
  RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.start_claim_work(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_claim_work(uuid) TO authenticated;

-- La escritura de avances debe atravesar el RPC y verificar pertenencia:
-- un técnico no puede crear por REST avances de órdenes ajenas o cerradas.
DROP POLICY IF EXISTS sop_technician_all ON public.service_order_progress;
DROP POLICY IF EXISTS sop_technician_select_own ON public.service_order_progress;
CREATE POLICY sop_technician_select_own ON public.service_order_progress
FOR SELECT TO authenticated USING (
  technician_id=(SELECT auth.uid()) AND
  EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
    AND p.role='technician' AND p.active=true AND coalesce(p.is_active,true)=true)
);

CREATE OR REPLACE FUNCTION public.add_service_order_progress(
  p_order_id uuid,p_note text,p_progress_type text DEFAULT 'update'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_role text; v_order public.service_orders;
BEGIN
  SELECT role INTO v_role FROM public.profiles
    WHERE id=auth.uid() AND active=true AND coalesce(is_active,true)=true;
  IF v_role NOT IN ('admin','supervisor','technician') OR v_role IS NULL THEN
    RETURN jsonb_build_object('error','Sin permisos');
  END IF;
  SELECT * INTO v_order FROM public.service_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','Orden no encontrada'); END IF;
  IF v_order.status NOT IN ('in_progress','visited','changes_requested') THEN
    RETURN jsonb_build_object('error','Solo se agregan avances a trabajos en ejecución');
  END IF;
  IF v_role='technician' AND NOT EXISTS(
    SELECT 1 FROM public.service_order_technicians
    WHERE service_order_id=p_order_id AND technician_id=auth.uid()
  ) THEN
    RETURN jsonb_build_object('error','Debés participar en la orden para registrar un avance');
  END IF;
  IF p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 1 AND 2000 OR
     p_progress_type NOT IN ('update','diagnostic','material_needed','waiting_client',
       'waiting_parts','safety_stop','completion_note') THEN
    RETURN jsonb_build_object('error','Completá una nota y un tipo de avance válidos');
  END IF;
  INSERT INTO public.service_order_progress(service_order_id,technician_id,note,progress_type)
  VALUES(p_order_id,auth.uid(),btrim(p_note),p_progress_type);
  INSERT INTO public.service_order_events(service_order_id,event_type,performed_by,details)
  VALUES(p_order_id,'progress_added',auth.uid(),jsonb_build_object('type',p_progress_type));
  RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.add_service_order_progress(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_service_order_progress(uuid,text,text) TO authenticated;

COMMIT;
