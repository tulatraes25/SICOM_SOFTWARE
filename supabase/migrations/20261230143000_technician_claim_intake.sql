-- Una solicitud de guardia puede llegar dos veces si se corta la conexión al guardar.
alter table public.claims add column if not exists technician_request_id uuid;
create unique index if not exists claims_technician_request_uidx
  on public.claims(received_by, technician_request_id) where technician_request_id is not null;

-- No se amplían los permisos de create_claim ni de create_service_case.
create or replace function public.register_technician_claim(
  p_request_id uuid, p_building_id uuid, p_elevator_id uuid,
  p_subject text, p_description text, p_claim_date date, p_claim_time time,
  p_channel text, p_category text, p_priority text,
  p_claimant_name text default null, p_claimant_phone text default null
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  client uuid;
  settings public.document_numbering_settings;
  number_to_use integer;
  new_case public.service_cases;
  ticket public.claims;
  result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = actor and p.role = 'technician'
    and p.active and coalesce(p.is_active,true)) then
    return jsonb_build_object('error','Solo los técnicos activos pueden cargar reclamos de guardia.');
  end if;
  if p_request_id is null or p_claim_date is null or p_claim_time is null
    or coalesce(length(btrim(p_subject)),0) not between 1 and 160
    or coalesce(length(btrim(p_description)),0) not between 1 and 4000
    or length(p_claimant_name)>120 or length(p_claimant_phone)>50 then
    return jsonb_build_object('error','Revisá la fecha, la hora y los datos del reclamo.');
  end if;

  -- El mismo bloqueo que usa create_service_case serializa la numeración y los reintentos.
  select * into settings from public.document_numbering_settings where id = true for update;
  if not found then return jsonb_build_object('error','Falta la configuración de numeración.'); end if;
  select * into ticket from public.claims where received_by=actor and technician_request_id=p_request_id;
  if found then
    if row(ticket.building_id,ticket.elevator_id,ticket.subject,ticket.description,ticket.claim_date,
           ticket.claim_time,ticket.channel,ticket.category,ticket.priority,ticket.claimant_name,ticket.claimant_phone)
       is distinct from row(p_building_id,p_elevator_id,btrim(p_subject),btrim(p_description),p_claim_date,
           p_claim_time,p_channel,p_category,p_priority,nullif(btrim(p_claimant_name),''),nullif(btrim(p_claimant_phone),'')) then
      return jsonb_build_object('error','El envío anterior ya se guardó. Revisá Mis Reclamos antes de cargar otro.');
    end if;
    return jsonb_build_object('claim_id',ticket.id);
  end if;

  select b.client_id into client from public.buildings b join public.clients c on c.id=b.client_id
    where b.id=p_building_id and b.active and c.active;
  if client is null then return jsonb_build_object('error','Elegí un edificio y cliente activos.'); end if;
  if p_elevator_id is not null and not exists (
    select 1 from public.elevators e where e.id=p_elevator_id and e.active and e.building_id=p_building_id
  ) then return jsonb_build_object('error','El ascensor no está activo en ese edificio.'); end if;

  if settings.current_mode='test' then
    number_to_use := settings.next_test_number;
    if number_to_use>1999 then return jsonb_build_object('error','Se agotó la numeración de prueba.'); end if;
    update public.document_numbering_settings set next_test_number=next_test_number+1,updated_at=now() where id=true;
  else
    number_to_use := settings.next_production_number;
    update public.document_numbering_settings set next_production_number=next_production_number+1,updated_at=now() where id=true;
  end if;
  insert into public.service_cases(case_number,numbering_mode,origin_type,status,client_id,building_id,
    elevator_id,title,description,created_by,assigned_to)
    values(number_to_use,settings.current_mode,'claim','open',client,p_building_id,p_elevator_id,
      btrim(p_subject),btrim(p_description),actor,actor) returning * into new_case;
  insert into public.service_case_events(service_case_id,event_type,performed_by,details)
    values(new_case.id,'case_created',actor,jsonb_build_object('origin_type','claim',
      'case_number',number_to_use,'numbering_mode',settings.current_mode));

  insert into public.claims(technician_request_id,service_case_id,client_id,building_id,elevator_id,
    claim_date,claim_time,received_by,claimant_name,claimant_phone,channel,category,priority,subject,
    description,assigned_to,assigned_at,status)
    values(p_request_id,new_case.id,client,p_building_id,p_elevator_id,p_claim_date,p_claim_time,actor,
      nullif(btrim(p_claimant_name),''),nullif(btrim(p_claimant_phone),''),p_channel,p_category,p_priority,
      btrim(p_subject),btrim(p_description),actor,now(),'assigned') returning * into ticket;
  insert into public.claim_events(claim_id,event_type,performed_by,details) values
    (ticket.id,'claim_created',actor,jsonb_build_object('priority',p_priority,'category',p_category,'source','technician')),
    (ticket.id,'assigned',actor,jsonb_build_object('technician_id',actor,'source','technician'));
  insert into public.audit_logs(user_id,action,entity_type,entity_id,new_data) values
    (actor,'create','service_cases',new_case.id,to_jsonb(new_case)),
    (actor,'create','claims',ticket.id,to_jsonb(ticket));

  result := public.start_claim_work(ticket.id);
  if result->>'success' is distinct from 'true' then
    raise exception 'No se pudo iniciar la atención del reclamo.';
  end if;
  return jsonb_build_object('claim_id',ticket.id);
end;
$$;
revoke all on function public.register_technician_claim(uuid,uuid,uuid,text,text,date,time,text,text,text,text,text) from public, anon;
grant execute on function public.register_technician_claim(uuid,uuid,uuid,text,text,date,time,text,text,text,text,text) to authenticated;
