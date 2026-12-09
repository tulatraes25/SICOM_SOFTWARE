-- SICOM - Planilla colaborativa mensual por edificio (dos visitas)
-- Control operativo independiente de service_records e informes aprobados.
CREATE SCHEMA IF NOT EXISTS sicom_monthly_private;
REVOKE ALL ON SCHEMA sicom_monthly_private FROM PUBLIC;
REVOKE ALL ON SCHEMA sicom_monthly_private FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.monthly_building_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE RESTRICT,
  visit_year integer NOT NULL CHECK (visit_year BETWEEN 2020 AND 2100),
  visit_month integer NOT NULL CHECK (visit_month BETWEEN 1 AND 12),
  visit_number integer NOT NULL CHECK (visit_number IN (1, 2)),
  completed boolean NOT NULL DEFAULT false,
  visit_date date,
  technician_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  row_version integer NOT NULL DEFAULT 1 CHECK (row_version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT monthly_building_visits_unique_slot UNIQUE (building_id, visit_year, visit_month, visit_number),
  CONSTRAINT monthly_building_visits_complete_data CHECK (
    (completed = false AND visit_date IS NULL AND technician_id IS NULL)
    OR
    (completed = true AND visit_date IS NOT NULL AND technician_id IS NOT NULL
     AND EXTRACT(YEAR FROM visit_date) = visit_year
     AND EXTRACT(MONTH FROM visit_date) = visit_month)
  )
);
CREATE INDEX IF NOT EXISTS monthly_building_visits_period_idx
  ON public.monthly_building_visits (visit_year, visit_month, building_id);

CREATE TABLE IF NOT EXISTS public.monthly_building_visit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.monthly_building_visits(id) ON DELETE RESTRICT,
  operation text NOT NULL CHECK (operation IN ('created', 'updated')),
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  before_state jsonb,
  after_state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS monthly_building_visit_events_visit_idx
  ON public.monthly_building_visit_events (visit_id, created_at DESC);

CREATE OR REPLACE FUNCTION sicom_monthly_private.guard_visit_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.building_id IS DISTINCT FROM OLD.building_id
       OR NEW.visit_year IS DISTINCT FROM OLD.visit_year
       OR NEW.visit_month IS DISTINCT FROM OLD.visit_month
       OR NEW.visit_number IS DISTINCT FROM OLD.visit_number THEN
      RAISE EXCEPTION 'La identidad de la visita no puede cambiarse';
    END IF;
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
    NEW.row_version := OLD.row_version + 1;
  ELSE
    NEW.created_by := v_actor;
    NEW.created_at := now();
    NEW.row_version := 1;
  END IF;

  NEW.updated_by := v_actor;
  NEW.updated_at := now();

  IF NEW.completed THEN
    IF NEW.visit_date > (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date THEN
      RAISE EXCEPTION 'No se pueden registrar visitas futuras como realizadas';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.technician_id AND p.role = 'technician'
    ) THEN
      RAISE EXCEPTION 'Debe identificarse un técnico registrado';
    END IF;
  END IF;

  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION sicom_monthly_private.audit_visit_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.monthly_building_visit_events
    (visit_id, operation, actor_id, before_state, after_state)
  VALUES
    (NEW.id, CASE WHEN TG_OP = 'INSERT' THEN 'created' ELSE 'updated' END,
     NEW.updated_by,
     CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END,
     to_jsonb(NEW));
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION sicom_monthly_private.guard_visit_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION sicom_monthly_private.audit_visit_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS monthly_building_visits_guard ON public.monthly_building_visits;
CREATE TRIGGER monthly_building_visits_guard
  BEFORE INSERT OR UPDATE ON public.monthly_building_visits
  FOR EACH ROW EXECUTE FUNCTION sicom_monthly_private.guard_visit_changes();
DROP TRIGGER IF EXISTS monthly_building_visits_audit ON public.monthly_building_visits;
CREATE TRIGGER monthly_building_visits_audit
  AFTER INSERT OR UPDATE ON public.monthly_building_visits
  FOR EACH ROW EXECUTE FUNCTION sicom_monthly_private.audit_visit_changes();

ALTER TABLE public.monthly_building_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_building_visit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS monthly_visits_staff_read ON public.monthly_building_visits;
CREATE POLICY monthly_visits_staff_read ON public.monthly_building_visits
  FOR SELECT TO authenticated USING ((SELECT public.is_active_staff()));

DROP POLICY IF EXISTS monthly_visits_staff_add ON public.monthly_building_visits;
CREATE POLICY monthly_visits_staff_add ON public.monthly_building_visits
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role IN ('technician', 'admin') AND p.active = true
      AND COALESCE(p.is_active, true) = true
  ) AND created_by = (SELECT auth.uid()) AND updated_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS monthly_visits_staff_edit ON public.monthly_building_visits;
CREATE POLICY monthly_visits_staff_edit ON public.monthly_building_visits
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role IN ('technician', 'admin') AND p.active = true
      AND COALESCE(p.is_active, true) = true
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid())
      AND p.role IN ('technician', 'admin') AND p.active = true
      AND COALESCE(p.is_active, true) = true
  ) AND updated_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS monthly_visits_history_staff_read ON public.monthly_building_visit_events;
CREATE POLICY monthly_visits_history_staff_read ON public.monthly_building_visit_events
  FOR SELECT TO authenticated USING ((SELECT public.is_active_staff()));

REVOKE ALL ON public.monthly_building_visits FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.monthly_building_visits TO authenticated;
REVOKE ALL ON public.monthly_building_visit_events FROM anon, authenticated;
GRANT SELECT ON public.monthly_building_visit_events TO authenticated;

COMMENT ON TABLE public.monthly_building_visits IS
  'Planilla operativa compartida; no representa la aprobación del parte técnico ni modifica el libro oficial.';
