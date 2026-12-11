import { supabase } from '@/config/supabase';
import type { ServiceOrder, ServiceOrderType } from '@/types/database';

export interface ServiceOrderWithRelations {
  id: string;
  status: string;
  subject: string;
  priority: string;
  scheduled_date: string | null;
  scheduled_time: string | null;
  order_type: string;
  service_case_id: string | null;
  client_id: string | null;
  building_id: string | null;
  elevator_id: string | null;
  order_date: string | null;
  open_to_all?: boolean;
  work_requested: string | null;
  completion_summary: string | null;
  reviewer_notes: string | null;
  service_case?: { case_number: number; numbering_mode: string; status?: string } | null;
  client?: { id: string; name: string; code: string; contact_name?: string; contact_phone?: string } | null;
  building?: { id: string; name: string; code: string; address?: string } | null;
  elevator?: { id: string; code: string; manufacturer?: string; model?: string } | null;
  technicians?: Array<{
    technician?: { id: string; full_name: string; email?: string } | null;
    is_lead: boolean;
    assigned_at?: string;
  }> | null;
}

export interface ServiceOrderProgress {
  id: string;
  service_order_id: string;
  technician_id: string;
  note: string;
  progress_type: string;
  created_at: string;
  edited_at?: string | null;
  tech?: { full_name: string } | null;
}

export interface ServiceOrderProgressDraft {
  note: string;
  progress_type: string;
  updated_at: string;
}

export interface ServiceOrderEvent {
  id: string;
  service_order_id: string;
  event_type: string;
  performed_by: string;
  details: Record<string, unknown>;
  created_at: string;
  performer?: { full_name: string } | null;
}

export interface TechnicianOption {
  id: string;
  full_name: string;
  email: string;
}

export async function listServiceOrders(filters?: {
  status?: string; priority?: string; order_type?: string;
  client_id?: string; building_id?: string; search?: string;
  limit?: number; offset?: number;
}): Promise<{ data: ServiceOrderWithRelations[]; count: number }> {
  let query = supabase.from('service_orders').select(`
    *, service_case:service_cases(case_number, numbering_mode),
    client:clients(name, code), building:buildings(name, code),
    elevator:elevators(code),
    technicians:service_order_technicians(technician:profiles!service_order_technicians_technician_id_fkey(full_name), is_lead)
  `, { count: 'exact' }).order('created_at', { ascending: false });

  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.priority) query = query.eq('priority', filters.priority);
  if (filters?.order_type) query = query.eq('order_type', filters.order_type);
  if (filters?.client_id) query = query.eq('client_id', filters.client_id);
  if (filters?.building_id) query = query.eq('building_id', filters.building_id);
  if (filters?.search) query = query.or(`subject.ilike.%${filters.search}%,service_cases.case_number::text.ilike.%${filters.search}%`);

  const from = filters?.offset || 0;
  query = query.range(from, from + (filters?.limit || 50) - 1);
  const { data, count, error } = await query;
  if (error) throw error;
  return { data: data || [], count: count || 0 };
}

/** Los técnicos ven sus asignaciones y las órdenes explícitamente abiertas para todos.
 * La seguridad de selección se aplica en Supabase mediante RLS. */
export async function listMyServiceOrders(_userId: string): Promise<ServiceOrderWithRelations[]> {
  const { data, error } = await supabase.from('service_orders').select(`
    id, status, open_to_all, subject, priority, scheduled_date, scheduled_time, order_type,
    service_case:service_cases(case_number, numbering_mode),
    client:clients(name, code), building:buildings(name, code), elevator:elevators(code),
    technicians:service_order_technicians(
      technician:profiles!service_order_technicians_technician_id_fkey(id, full_name),
      is_lead, assigned_at
    )
  `).in('status', ['ready','assigned','in_progress','visited','changes_requested','completed'])
    .order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data || []) as unknown as ServiceOrderWithRelations[];
}

export async function getServiceOrder(id: string): Promise<ServiceOrder | null> {
  const { data, error } = await supabase.from('service_orders').select(`
    *, service_case:service_cases(case_number, numbering_mode, status),
    client:clients(id, name, code, contact_name, contact_phone),
    building:buildings(id, name, code, address),
    elevator:elevators(id, code, manufacturer, model),
    technicians:service_order_technicians(technician:profiles!service_order_technicians_technician_id_fkey(id, full_name, email), is_lead, assigned_at)
  `).eq('id', id).single();
  if (error) throw error;

  // Load related profiles separately (no embed from service_orders to profiles)
  const profileIds = new Set<string>();
  if (data.created_by) profileIds.add(data.created_by);
  if ((data as any).reviewed_by) profileIds.add((data as any).reviewed_by);
  if ((data as any).completed_by) profileIds.add((data as any).completed_by);

  let profilesMap: Record<string, any> = {};
  if (profileIds.size > 0) {
    const { data: profiles } = await supabase.from('profiles').select('id, full_name, email').in('id', Array.from(profileIds));
    if (profiles) profilesMap = Object.fromEntries(profiles.map((p: any) => [p.id, p]));
  }

  return {
    ...data,
    created_user: profilesMap[data.created_by] || null,
    approved_user: profilesMap[(data as any).reviewed_by] || null,
  } as any;
}

export async function createServiceOrder(params: {
  client_id: string; building_id: string; subject: string; work_requested: string;
  elevator_id?: string; order_date?: string; scheduled_date?: string; scheduled_time?: string;
  priority?: string; order_type?: ServiceOrderType; internal_notes?: string; client_notes?: string;
  service_case_id?: string; claim_id?: string; budget_id?: string;
}): Promise<{ order_id: string; service_case_id: string; case_number: number; numbering_mode: string; status: string }> {
  const { data, error } = await supabase.rpc('create_service_order', {
    p_client_id: params.client_id, p_building_id: params.building_id,
    p_subject: params.subject, p_work_requested: params.work_requested,
    p_elevator_id: params.elevator_id || null, p_order_date: params.order_date || new Date().toISOString().split('T')[0],
    p_scheduled_date: params.scheduled_date || null, p_scheduled_time: params.scheduled_time || null,
    p_priority: params.priority || 'normal', p_order_type: params.order_type || 'other',
    p_internal_notes: params.internal_notes || null, p_client_notes: params.client_notes || null,
    p_service_case_id: params.service_case_id || null, p_claim_id: params.claim_id || null,
    p_budget_id: params.budget_id || null,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function markReady(orderId: string): Promise<void> {
  const { data, error } = await supabase.rpc('mark_service_order_ready', { p_order_id: orderId });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function assignTechnicians(orderId: string, technicianIds: string[], leadId?: string): Promise<void> {
  const { data, error } = await supabase.rpc('assign_service_order_technicians', {
    p_order_id: orderId, p_technician_ids: technicianIds, p_is_lead: leadId || null,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function assignTechnician(orderId: string, technicianId: string): Promise<void> {
  const { data, error } = await supabase.rpc('assign_service_order_technicians', {
    p_order_id: orderId, p_technician_ids: [technicianId], p_is_lead: technicianId,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function startOrder(orderId: string): Promise<void> {
  const { data, error } = await supabase.rpc('start_service_order_with_visit', { p_order_id: orderId });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function completeOrder(orderId: string, summary?: string): Promise<void> {
  const { data, error } = await supabase.rpc('complete_service_order_with_visit', { p_order_id: orderId, p_summary: summary || null });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function cancelOrder(orderId: string, reason: string): Promise<void> {
  const { data, error } = await supabase.rpc('cancel_service_order_with_visit', { p_order_id: orderId, p_reason: reason });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function approveOrder(orderId: string, notes?: string): Promise<void> {
  const { data, error } = await supabase.rpc('approve_service_order_with_visit', { p_service_order_id: orderId, p_notes: notes || null });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function requestCorrections(orderId: string, notes: string): Promise<void> {
  const { data, error } = await supabase.rpc('request_order_corrections_with_visit', { p_service_order_id: orderId, p_notes: notes });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function addProgress(orderId: string, note: string, progressType: string = 'update'): Promise<void> {
  const { data, error } = await supabase.rpc('add_service_order_progress', {
    p_order_id: orderId, p_note: note, p_progress_type: progressType,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}


/** Own draft is private to the technician, and never becomes report content before publication. */
export async function getMyOrderProgressDraft(orderId: string): Promise<ServiceOrderProgressDraft | null> {
  const { data, error } = await supabase.from('service_order_progress_drafts')
    .select('note, progress_type, updated_at')
    .eq('service_order_id', orderId).maybeSingle();
  if (error) throw error;
  return (data || null) as ServiceOrderProgressDraft | null;
}

export async function saveOrderProgressDraft(orderId: string, note: string, progressType: string): Promise<void> {
  const { data, error } = await supabase.rpc('save_service_order_progress_draft', {
    p_order_id: orderId, p_note: note, p_progress_type: progressType,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function discardOrderProgressDraft(orderId: string): Promise<void> {
  const { data, error } = await supabase.rpc('discard_service_order_progress_draft', { p_order_id: orderId });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

/** Optimistic concurrency: reject a stale edit and keep its full previous value in audit. */
export async function editOrderProgress(
  progressId: string, originalNote: string, originalType: string, note: string, progressType: string,
): Promise<void> {
  const { data, error } = await supabase.rpc('edit_service_order_progress', {
    p_progress_id: progressId, p_expected_note: originalNote,
    p_expected_type: originalType, p_note: note, p_progress_type: progressType,
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

export async function getOrderEvents(orderId: string) {
  const { data, error } = await supabase.from('service_order_events').select('*, performer:profiles(full_name)').eq('service_order_id', orderId).order('created_at');
  if (error) throw error;
  return data || [];
}

export async function getOrderProgress(orderId: string) {
  const { data, error } = await supabase.from('service_order_progress').select('*, tech:profiles(full_name)').eq('service_order_id', orderId).order('created_at');
  if (error) throw error;
  return data || [];
}

export async function generateOrderPDF(orderId: string, pdfBase64: string, version: number): Promise<{ storage_path: string }> {
  // Convert base64 to blob
  const binaryString = atob(pdfBase64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
  const blob = new Blob([bytes], { type: 'application/pdf' });

  const { data: order } = await supabase.from('service_orders').select('service_case:service_cases(case_number)').eq('id', orderId).single();
  const caseNum = (order?.service_case as any)?.case_number || orderId;
  const storagePath = `service-orders/orden-${caseNum}-v${version}.pdf`;

  const { error: uploadError } = await supabase.storage
    .from('service-order-reports')
    .upload(storagePath, blob, { contentType: 'application/pdf', upsert: true });

  if (uploadError) throw uploadError;

  // Update order with PDF info
  const { error: updateError } = await supabase
    .from('service_orders')
    .update({
      final_pdf_path: storagePath,
      final_pdf_generated_at: new Date().toISOString(),
      final_pdf_generated_by: (await supabase.auth.getUser()).data.user?.id,
      final_pdf_version: version,
    })
    .eq('id', orderId);

  if (updateError) throw updateError;

  return { storage_path: storagePath };
}

export async function getOrderPDFUrl(storagePath: string): Promise<string | null> {
  const { data } = await supabase.storage
    .from('service-order-reports')
    .createSignedUrl(storagePath, 3600);
  return data?.signedUrl || null;
}

/** Publica la orden para que todos los técnicos activos puedan sumarse. */
export async function publishOpenServiceOrder(orderId: string): Promise<void> {
  const { data, error } = await supabase.rpc('publish_open_service_order', { p_order_id: orderId });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

/** Incorporación auditada y atómica, compatible con varios técnicos por orden. */
export async function joinOpenServiceOrder(orderId: string): Promise<void> {
  const { data, error } = await supabase.rpc('join_open_service_order', { p_order_id: orderId });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}

/** Administración puede compartir una orden activa conservando sus técnicos existentes. */
export async function shareActiveServiceOrder(orderId: string): Promise<void> {
  const { data, error } = await supabase.rpc('share_active_service_order', { p_order_id: orderId });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
}
