// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(resolve('supabase/migrations/079_atomic_service_record_draft.sql'), 'utf8');
const existingPolicies = [
  '015_fix_service_record_permissions.sql',
  '017_lock_service_children_after_submit.sql',
  '020_remove_supervisor_direct_update.sql',
  '007_fix_technician_submit_rls.sql',
].map(name => readFileSync(resolve('supabase/migrations', name), 'utf8')).join('\n');

const ids = {
  technician: '10000000-0000-4000-8000-000000000001',
  other: '10000000-0000-4000-8000-000000000002',
  admin: '10000000-0000-4000-8000-000000000003',
  supervisor: '10000000-0000-4000-8000-000000000004',
  inactive: '10000000-0000-4000-8000-000000000005',
  responsible: '10000000-0000-4000-8000-000000000006',
  elevator: '20000000-0000-4000-8000-000000000001',
  otherElevator: '20000000-0000-4000-8000-000000000002',
  record: '30000000-0000-4000-8000-000000000001',
};

const values = {
  service_date: '2026-12-18', service_type: 'preventivo',
  operational_status_at_service: 'operativo', conservation_status_at_service: 'conforme',
  description: 'Trabajo de prueba', observations: 'Observación de prueba', technical_report: 'Informe de prueba',
};
const checklist = [
  { item_name: 'Estado de puertas', status: 'ok', notes: 'Sin observaciones' },
  { item_name: 'Sistema de freno', status: 'needs_attention', notes: 'Revisar ajuste' },
];

let db: PGlite;

async function actAs(id: string, role = 'authenticated') {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec(`SET ROLE ${role}`);
}

async function save(overrides: { recordId?: string; elevatorId?: string; values?: object; checklist?: unknown } = {}) {
  return db.query<{ record: { id: string; technician_id: string; status: string; description: string } }>(
    'SELECT public.save_service_record_draft($1, $2, $3::jsonb, $4::jsonb) AS record',
    [overrides.recordId || ids.record, overrides.elevatorId || ids.elevator,
      JSON.stringify(overrides.values || values), JSON.stringify(overrides.checklist ?? checklist)],
  );
}

describe('atomic maintenance draft migration', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE TABLE profiles (id uuid PRIMARY KEY, role text, active boolean, is_active boolean);
      CREATE TABLE elevators (id uuid PRIMARY KEY, responsible_user_id uuid);
      CREATE TABLE service_records (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        elevator_id uuid NOT NULL REFERENCES elevators(id),
        technician_id uuid NOT NULL REFERENCES profiles(id),
        service_date date NOT NULL, service_type text NOT NULL CHECK (service_type IN ('preventivo','correctivo','emergencia','inspeccion','instalacion','otro')),
        status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','in_review','approved','rejected')),
        operational_status_at_service text, conservation_status_at_service text,
        description text, observations text, technical_report text,
        approved_by uuid, approved_at timestamptz, rejection_reason text,
        created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
      );
      CREATE TABLE service_checklist_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        service_record_id uuid NOT NULL REFERENCES service_records(id),
        item_name text NOT NULL, status text CHECK (status IN ('ok','needs_attention','failed','na')),
        notes text, created_at timestamptz DEFAULT now()
      );
      CREATE TABLE service_photos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), service_record_id uuid REFERENCES service_records(id));
      GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
      GRANT SELECT ON profiles, elevators TO authenticated;
      GRANT SELECT, INSERT, UPDATE, DELETE ON service_records, service_checklist_items, service_photos TO authenticated;
      ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
      CREATE POLICY own_profile ON profiles FOR SELECT TO authenticated USING (id = auth.uid());
      ALTER TABLE service_records ENABLE ROW LEVEL SECURITY;
      ALTER TABLE service_checklist_items ENABLE ROW LEVEL SECURITY;
      ALTER TABLE service_photos ENABLE ROW LEVEL SECURITY;
      INSERT INTO profiles VALUES
        ('${ids.technician}', 'technician', true, true), ('${ids.other}', 'technician', true, true),
        ('${ids.admin}', 'admin', true, true), ('${ids.supervisor}', 'supervisor', true, true),
        ('${ids.inactive}', 'technician', false, false), ('${ids.responsible}', 'responsible', true, true);
      INSERT INTO elevators VALUES ('${ids.elevator}', NULL), ('${ids.otherElevator}', NULL);
    `);
    await db.exec(existingPolicies);
    await db.exec(migration);
    await db.exec(`
      ALTER TABLE elevators ADD COLUMN active boolean DEFAULT true;
      ALTER TABLE service_records ADD COLUMN service_time time, ADD COLUMN final_report_text text;
      CREATE FUNCTION public.is_active_responsible() RETURNS boolean LANGUAGE sql STABLE AS
        $$ SELECT EXISTS (SELECT FROM profiles WHERE id = auth.uid() AND role = 'responsible' AND active) $$;
    `);
    await db.exec(readFileSync(resolve('supabase/migrations/20261229144612_secondary_maintenance_type.sql'), 'utf8'));
  }, 30_000);
  beforeEach(async () => { await db.exec('BEGIN'); });
  afterEach(async () => { await db.exec('ROLLBACK; RESET ROLE'); });
  afterAll(async () => { await db?.close(); });

  it('keeps both categories on one draft, preserves old clients and supports explicit removal', async () => {
    await actAs(ids.technician);
    const pair = { ...values, secondary_service_type: 'correctivo' };
    expect((await save({ values: pair })).rows[0].record).toMatchObject(pair);
    expect((await save()).rows[0].record).toMatchObject(pair);
    expect((await db.query('SELECT id FROM service_records')).rows).toHaveLength(1);
    expect((await db.query('SELECT id FROM service_checklist_items')).rows).toHaveLength(checklist.length);
    expect((await save({ values: { ...values, secondary_service_type: null } })).rows[0].record)
      .toMatchObject({ service_type: 'preventivo', secondary_service_type: null });
  });

  it.each(['preventivo', 'incorrecto', ['correctivo', 'otro']])('rejects duplicate or invalid second category %j', async second => {
    await actAs(ids.technician);
    await expect(save({ values: { ...values, secondary_service_type: second } })).rejects.toMatchObject({ code: '23514' });
  });

  it('shows both types only on approved records in the assigned responsible portal', async () => {
    await actAs(ids.technician);
    await save({ values: { ...values, secondary_service_type: 'correctivo' } });
    await db.exec('RESET ROLE');
    await db.query('UPDATE elevators SET responsible_user_id=$1 WHERE id=$2', [ids.responsible, ids.elevator]);
    await actAs(ids.responsible);
    const history = async () => (await db.query('SELECT service_type FROM get_responsible_service_records()')).rows;
    expect(await history()).toEqual([]);
    await db.exec("RESET ROLE; UPDATE service_records SET status='approved'");
    await actAs(ids.responsible);
    expect(await history()).toEqual([{ service_type: 'preventivo + correctivo' }]);
    await actAs(ids.other);
    expect(await history()).toEqual([]);
  });

  it('uses invoker security and never grants anonymous execution', async () => {
    expect((await db.query('SELECT prosecdef FROM pg_proc WHERE proname = $1', ['save_service_record_draft'])).rows).toEqual([{ prosecdef: false }]);
    await actAs('', 'anon');
    await expect(save()).rejects.toMatchObject({ code: '42501' });
  });

  it('creates the own draft with all controls and ignores privileged payload fields', async () => {
    await actAs(ids.technician);
    const result = await save({ values: { ...values, status: 'approved', technician_id: ids.other, approved_by: ids.admin } });
    expect(result.rows[0].record).toMatchObject({ id: ids.record, technician_id: ids.technician, status: 'draft', description: values.description });
    expect((await db.query('SELECT approved_by FROM service_records')).rows).toEqual([{ approved_by: null }]);
    expect((await db.query('SELECT item_name, status, notes FROM service_checklist_items ORDER BY item_name')).rows).toEqual(checklist);
  });

  it('retries the same client UUID without creating duplicate records or controls', async () => {
    await actAs(ids.technician);
    await save();
    await save({ values: { ...values, description: 'Edición posterior' }, checklist: [{ item_name: 'Estado de puertas', status: 'failed', notes: 'Nota nueva' }] });
    expect((await db.query('SELECT id, description FROM service_records')).rows).toEqual([{ id: ids.record, description: 'Edición posterior' }]);
    expect((await db.query('SELECT item_name, status, notes FROM service_checklist_items')).rows).toEqual([{ item_name: 'Estado de puertas', status: 'failed', notes: 'Nota nueva' }]);
  });

  it('rolls back the newly inserted record if checklist insertion fails after that write', async () => {
    await db.exec("ALTER TABLE service_checklist_items ADD CONSTRAINT simulated_storage_failure CHECK (notes <> 'REJECT_THIS_WRITE')");
    await actAs(ids.technician);
    await db.exec('SAVEPOINT save_attempt');
    await expect(save({ checklist: [{ item_name: 'Estado de puertas', status: 'ok', notes: 'REJECT_THIS_WRITE' }] })).rejects.toMatchObject({ code: '23514' });
    await db.exec('ROLLBACK TO save_attempt');
    expect((await db.query('SELECT id FROM service_records')).rows).toEqual([]);
    expect((await db.query('SELECT id FROM service_checklist_items')).rows).toEqual([]);
  });

  it('restores both the previous record and its checklist when replacement fails after deletion', async () => {
    await actAs(ids.technician);
    await save();
    const before = (await db.query('SELECT * FROM service_checklist_items ORDER BY item_name')).rows;
    await db.exec('RESET ROLE');
    await db.exec("ALTER TABLE service_checklist_items ADD CONSTRAINT simulated_storage_failure CHECK (notes <> 'REJECT_THIS_WRITE')");
    await actAs(ids.technician);
    await db.exec('SAVEPOINT save_attempt');
    await expect(save({ values: { ...values, description: 'No debe persistir' }, checklist: [{ item_name: 'Nuevo control', status: 'ok', notes: 'REJECT_THIS_WRITE' }] })).rejects.toMatchObject({ code: '23514' });
    await db.exec('ROLLBACK TO save_attempt');
    expect((await db.query('SELECT description FROM service_records')).rows).toEqual([{ description: values.description }]);
    expect((await db.query('SELECT * FROM service_checklist_items ORDER BY item_name')).rows).toEqual(before);
  });

  it.each([ids.supervisor, ids.responsible, ids.inactive])('denies unauthorized or inactive caller %s', async (id) => {
    await actAs(id);
    await expect(save()).rejects.toMatchObject({ code: '42501' });
  });

  it('cannot replace another technician record by reusing its UUID', async () => {
    await actAs(ids.technician);
    await save();
    await actAs(ids.other);
    await expect(save()).rejects.toMatchObject({ code: '42501' });
  });

  it('cannot move an existing maintenance record to another elevator', async () => {
    await actAs(ids.technician);
    await save();
    await expect(save({ elevatorId: ids.otherElevator })).rejects.toMatchObject({ code: '42501' });
  });

  it.each(['submitted', 'in_review', 'approved'])('does not overwrite a record in %s state', async (status) => {
    await actAs(ids.technician);
    await save();
    await db.exec('RESET ROLE');
    await db.query('UPDATE service_records SET status = $1 WHERE id = $2', [status, ids.record]);
    await actAs(ids.technician);
    await expect(save()).rejects.toMatchObject({ code: '42501' });
  });

  it('allows correction of an own rejected maintenance without resetting its review state', async () => {
    await actAs(ids.technician);
    await save();
    await db.exec('RESET ROLE');
    await db.query("UPDATE service_records SET status = 'rejected', rejection_reason = 'Completar datos' WHERE id = $1", [ids.record]);
    await actAs(ids.technician);
    const result = await save({ values: { ...values, description: 'Corrección de prueba' } });
    expect(result.rows[0].record).toMatchObject({ status: 'rejected', description: 'Corrección de prueba' });
    expect((await db.query('SELECT rejection_reason FROM service_records')).rows).toEqual([{ rejection_reason: 'Completar datos' }]);
  });

  it('permits resubmitting an own corrected rejected record through the existing combined RLS policies', async () => {
    await actAs(ids.technician);
    await save();
    await db.exec('RESET ROLE');
    await db.query("UPDATE service_records SET status = 'rejected' WHERE id = $1", [ids.record]);
    await actAs(ids.technician);
    await save({ values: { ...values, description: 'Corrección lista para revisión' } });
    const result = await db.query("UPDATE service_records SET status = 'submitted' WHERE id = $1 RETURNING status, description", [ids.record]);
    expect(result.rows).toEqual([{ status: 'submitted', description: 'Corrección lista para revisión' }]);
    expect((await db.query('SELECT item_name, status, notes FROM service_checklist_items ORDER BY item_name')).rows).toEqual(checklist);
  });

  it('does not let another technician submit the rejected record', async () => {
    await actAs(ids.technician);
    await save();
    await db.exec('RESET ROLE');
    await db.query("UPDATE service_records SET status = 'rejected' WHERE id = $1", [ids.record]);
    await actAs(ids.other);
    expect((await db.query("UPDATE service_records SET status = 'submitted' WHERE id = $1 RETURNING id", [ids.record])).rows).toEqual([]);
  });

  it.each(['submitted', 'in_review', 'approved'])('does not reopen %s records through the combined submission policies', async (status) => {
    await actAs(ids.technician);
    await save();
    await db.exec('RESET ROLE');
    await db.query('UPDATE service_records SET status = $1 WHERE id = $2', [status, ids.record]);
    await actAs(ids.technician);
    expect((await db.query("UPDATE service_records SET status = 'draft' WHERE id = $1 RETURNING id", [ids.record])).rows).toEqual([]);
  });

  it('preserves existing admin access without changing the original technician', async () => {
    await actAs(ids.technician);
    await save();
    await actAs(ids.admin);
    const result = await save();
    expect(result.rows[0].record.technician_id).toBe(ids.technician);
  });

  it('still obeys table RLS if an additional restrictive policy denies the row', async () => {
    await db.exec('CREATE POLICY block_insert_for_test ON service_records AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (false)');
    await actAs(ids.technician);
    await expect(save()).rejects.toMatchObject({ code: '42501' });
  });
});
