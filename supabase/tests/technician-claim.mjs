// node supabase/tests/technician-claim.mjs — isolated PostgreSQL, no network.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const actor = crypto.randomUUID(), client = crypto.randomUUID(), building = crypto.randomUUID();
const lift = crypto.randomUUID(), request = crypto.randomUUID();
const text = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const tables = text('../migrations/038_claims_module.sql');
const dispatch = text('../migrations/075_shared_dispatch_claims_orders.sql');
await db.exec(`
create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql as $$select '${actor}'::uuid$$;
create table profiles(id uuid primary key, role text, active boolean, is_active boolean);
insert into profiles values ('${actor}','technician',true,true);
create table clients(id uuid primary key,active boolean);
insert into clients values ('${client}',true);
create table buildings(id uuid primary key,client_id uuid,active boolean);
insert into buildings values ('${building}','${client}',true);
create table elevators(id uuid primary key,building_id uuid,active boolean);
insert into elevators values ('${lift}','${building}',true);
create table document_numbering_settings(id boolean,current_mode text,next_test_number int,next_production_number int,updated_at timestamptz);
insert into document_numbering_settings values(true,'test',1900,2000,now());
create table service_cases(id uuid primary key default gen_random_uuid(),case_number int,numbering_mode text,origin_type text,
status text,client_id uuid,building_id uuid,elevator_id uuid,title text,description text,created_by uuid,assigned_to uuid);
create table service_case_events(service_case_id uuid,event_type text,performed_by uuid,details jsonb);
create table audit_logs(user_id uuid,action text,entity_type text,entity_id uuid,new_data jsonb);
${tables.slice(tables.indexOf('CREATE TABLE IF NOT EXISTS claims'),tables.indexOf('CREATE TABLE IF NOT EXISTS technician_notification_sends')).replaceAll('uuid_generate_v4()', 'gen_random_uuid()')}
${dispatch.slice(dispatch.indexOf('CREATE OR REPLACE FUNCTION public.start_claim_work'),dispatch.indexOf('GRANT EXECUTE ON FUNCTION public.start_claim_work'))}
`);
await db.exec(text('../migrations/20261230143000_technician_claim_intake.sql'));
const call = async (id=request,elevator=lift,priority='normal') => (await db.query(
  "select register_technician_claim($1,$2,$3,'Puerta','No abre','2026-12-30','10:45','whatsapp','door_problem',$4) as body",
  [id,building,elevator,priority])).rows[0].body;
const row = async query => (await db.query(query)).rows[0];
await db.exec('set role anon');
await assert.rejects(call(), /permission denied/);
await db.exec("reset role; update profiles set role='responsible'");
assert.ok((await call()).error);
await db.exec("update profiles set role='technician',is_active=false");
assert.ok((await call()).error);
await db.exec('update profiles set is_active=true; set role authenticated');
assert.ok((await call(request,crypto.randomUUID())).error);
await assert.rejects(call(request,lift,'invalid'),/check constraint/);
const result = await call();
assert.ok(result.claim_id);
assert.deepEqual(await call(),result);
assert.ok((await call(request,lift,'urgent')).error);
await db.exec('reset role');
assert.deepEqual(await row('select assigned_to,received_by,client_id,status from claims'),{
  assigned_to:actor,received_by:actor,client_id:client,status:'in_progress',
});
assert.deepEqual(await row('select count(*)::int as n,min(case_number) as num from service_cases'),{n:1,num:1900});
assert.equal((await row('select next_test_number from document_numbering_settings')).next_test_number,1901);
assert.equal((await row('select count(*)::int n from audit_logs')).n,2);
await db.exec("update document_numbering_settings set current_mode='production'");
assert.ok((await call(crypto.randomUUID(),null)).claim_id);
assert.equal((await row("select case_number from service_cases where numbering_mode='production'")).case_number,2000);
await db.close();
console.log('OK: permisos, validación, reversión, reintento, asignación y numeración.');
