import { supabase } from '@/config/supabase';

export interface MonthlyBuilding {
  id: string;
  name: string;
  address: string;
  locality: string;
}

export interface MonthlyTechnician {
  id: string;
  full_name: string;
  active: boolean;
  is_active?: boolean | null;
  role: 'technician' | 'admin' | 'supervisor';
}

export interface MonthlyBuildingVisit {
  id: string;
  building_id: string;
  visit_year: number;
  visit_month: number;
  visit_number: 1 | 2;
  completed: boolean;
  visit_date: string | null;
  technician_id: string | null;
  notes: string;
  created_by: string;
  updated_by: string;
  updated_at: string;
  row_version: number;
}

export interface MonthlyVisitEvent {
  id: string;
  actor_id: string;
  operation: 'created' | 'updated';
  before_state: MonthlyBuildingVisit | null;
  after_state: MonthlyBuildingVisit;
  created_at: string;
}

export interface MonthlyVisitDashboard {
  buildings: MonthlyBuilding[];
  technicians: MonthlyTechnician[];
  staff: MonthlyTechnician[];
  visits: MonthlyBuildingVisit[];
}

/** Pagination avoids the default Supabase 1,000-row result limit. */
async function allPages<T>(queryPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const pageSize = 500;
  const output: T[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await queryPage(page * pageSize, (page + 1) * pageSize - 1);
    if (error) throw new Error(error.message);
    output.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return output;
}

export async function getMonthlyVisitDashboard(year: number, month: number): Promise<MonthlyVisitDashboard> {
  const [buildings, staff, visits] = await Promise.all([
    allPages<MonthlyBuilding>((from, to) => supabase.from('buildings')
      .select('id, name, address, locality').eq('active', true)
      .order('name').order('id').range(from, to)),
    allPages<MonthlyTechnician>((from, to) => supabase.from('profiles')
      .select('id, full_name, active, is_active, role').in('role', ['technician', 'admin', 'supervisor'])
      .order('full_name').order('id').range(from, to)),
    allPages<MonthlyBuildingVisit>((from, to) => supabase.from('monthly_building_visits')
      .select('id, building_id, visit_year, visit_month, visit_number, completed, visit_date, technician_id, notes, created_by, updated_by, updated_at, row_version')
      .eq('visit_year', year).eq('visit_month', month)
      .order('building_id').order('visit_number').range(from, to)),
  ]);

  return { buildings, staff, technicians: staff.filter(p => p.role === 'technician'), visits };
}

export interface SaveMonthlyVisitInput {
  existing?: MonthlyBuildingVisit;
  building_id: string;
  year: number;
  month: number;
  number: 1 | 2;
  completed: boolean;
  visit_date: string;
  technician_id: string;
  notes: string;
  actor_id: string;
}

export async function saveMonthlyVisit(input: SaveMonthlyVisitInput): Promise<MonthlyBuildingVisit> {
  const payload = {
    completed: input.completed,
    visit_date: input.completed ? input.visit_date : null,
    technician_id: input.completed ? input.technician_id : null,
    notes: input.notes.trim(),
    updated_by: input.actor_id,
  };

  if (input.existing) {
    const { data, error } = await supabase.from('monthly_building_visits')
      .update(payload)
      .eq('id', input.existing.id)
      .eq('row_version', input.existing.row_version)
      .select('*').maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new Error('Otro usuario modificó esta visita. Actualizá la planilla antes de guardar.');
    return data as MonthlyBuildingVisit;
  }

  const { data, error } = await supabase.from('monthly_building_visits')
    .insert({
      ...payload,
      building_id: input.building_id,
      visit_year: input.year,
      visit_month: input.month,
      visit_number: input.number,
      created_by: input.actor_id,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') throw new Error('Otro usuario ya registró esta casilla. Actualizá la planilla.');
    throw new Error(error.message);
  }
  return data as MonthlyBuildingVisit;
}

export async function getMonthlyVisitEvents(visitId: string): Promise<MonthlyVisitEvent[]> {
  const { data, error } = await supabase.from('monthly_building_visit_events')
    .select('id, actor_id, operation, before_state, after_state, created_at')
    .eq('visit_id', visitId).order('created_at', { ascending: false }).limit(30);
  if (error) throw new Error(error.message);
  return (data || []) as MonthlyVisitEvent[];
}
