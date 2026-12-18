import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { getServiceOrder, startOrder, completeOrder, addProgress, getOrderProgress, getOrderEvents, joinOpenServiceOrder, getMyOrderProgressDraft, saveOrderProgressDraft, discardOrderProgressDraft, editOrderProgress } from '@/services/serviceOrders.service';
import type { ServiceOrderEvent, ServiceOrderProgress } from '@/services/serviceOrders.service';
import { SERVICE_ORDER_STATUS_LABELS, SERVICE_ORDER_TYPE_LABELS, CLAIM_PRIORITY_LABELS } from '@/types/database';
import type { ServiceOrder } from '@/types/database';
import { ArrowLeft, AlertCircle, Play, CheckCircle } from 'lucide-react';
import { supabase } from '@/config/supabase';
import WorkEvidencePanel from '@/components/work/WorkEvidencePanel';

const STATUS_BADGE: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'info'> = {
  assigned: 'warning', in_progress: 'warning', visited: 'info',
  completed: 'success', changes_requested: 'danger',
};

const EVENT_LABELS: Record<string, string> = {
  order_created: 'Orden creada', marked_ready: 'Preparada para asignación',
  technician_assigned: 'Técnico asignado', order_started: 'Trabajo iniciado',
  visit_registered: 'Visita registrada', progress_added: 'Avance registrado',
  order_completed: 'Trabajo completado', corrections_requested: 'Correcciones solicitadas',
  order_reopened: 'Trabajo retomado', order_approved: 'Orden aprobada',
  order_cancelled: 'Orden cancelada', team_access_enabled: 'Orden habilitada para el equipo',
  progress_edited: 'Avance corregido con historial',
};

export default function TechServiceOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [order, setOrder] = useState<ServiceOrder | null>(null);
  const [progress, setProgress] = useState<ServiceOrderProgress[]>([]);
  const [events, setEvents] = useState<ServiceOrderEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [progressNote, setProgressNote] = useState('');
  const [progressType, setProgressType] = useState('update');
  const [draftLoading, setDraftLoading] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [draftSavedMessage, setDraftSavedMessage] = useState('');
  const [editingProgress, setEditingProgress] = useState<ServiceOrderProgress | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editType, setEditType] = useState('update');
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [completionSummary, setCompletionSummary] = useState('');
  const [userId, setUserId] = useState('');
  const actionRef = useRef(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => { if (data.user) setUserId(data.user.id); });
  }, []);

  useEffect(() => { if (id) loadData(); }, [id]);

  const loadData = async () => {
    if (!id) return;
    try {
      const [o, prog, evts] = await Promise.all([getServiceOrder(id), getOrderProgress(id), getOrderEvents(id)]);
      setOrder(o); setProgress(prog as ServiceOrderProgress[]); setEvents(evts as ServiceOrderEvent[]);
    } catch (err: unknown) { setError(err instanceof Error ? err.message : 'Error'); } finally { setLoading(false); }
  };

  const handleAction = async (action: () => Promise<void>): Promise<boolean> => {
    if (actionRef.current) return false;
    actionRef.current = true;
    setActionLoading(true); setError('');
    try { await action(); await loadData(); return true; }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Error'); return false; }
    finally { actionRef.current = false; setActionLoading(false); }
  };

  const openProgressEditor = async () => {
    if (!id || draftLoading) return;
    setShowProgressModal(true);
    setDraftLoading(true);
    setDraftSavedMessage('');
    setError('');
    setProgressNote('');
    setProgressType('update');
    setHasDraft(false);
    try {
      const saved = await getMyOrderProgressDraft(id);
      setProgressNote(saved?.note || '');
      setProgressType(saved?.progress_type || 'update');
      setHasDraft(Boolean(saved));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo recuperar el borrador.');
      setShowProgressModal(false);
    } finally { setDraftLoading(false); }
  };

  const submitProgress = async () => {
    if (!id) return;
    if (await handleAction(() => addProgress(id, progressNote, progressType))) {
      setHasDraft(false);
      setDraftSavedMessage('');
      setProgressNote('');
      setShowProgressModal(false);
    }
  };

  const saveProgressDraft = async () => {
    if (!id) return;
    if (await handleAction(() => saveOrderProgressDraft(id, progressNote, progressType))) {
      setHasDraft(true);
      setDraftSavedMessage('Borrador guardado. Podés seguir editándolo antes de enviarlo.');
    }
  };

  const discardProgressDraft = async () => {
    if (!id || !window.confirm('¿Descartar este borrador?')) return;
    if (await handleAction(() => discardOrderProgressDraft(id))) {
      setProgressNote(''); setProgressType('update');
      setHasDraft(false); setDraftSavedMessage('');
      setShowProgressModal(false);
    }
  };

  const openEditProgress = (p: ServiceOrderProgress) => {
    setEditingProgress(p);
    setEditNote(p.note);
    setEditType(p.progress_type);
    setError('');
  };

  const submitEditedProgress = async () => {
    if (!editingProgress) return;
    if (await handleAction(() => editOrderProgress(
      editingProgress.id, editingProgress.note, editingProgress.progress_type, editNote, editType,
    ))) {
      setEditingProgress(null);
    }
  };

  if (loading) return <DashboardLayout role="technician" title="Orden"><div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-secondary border-t-transparent rounded-full animate-spin" /></div></DashboardLayout>;
  if (error && !order) return <DashboardLayout role="technician" title="Orden"><div className="max-w-2xl mx-auto"><button onClick={() => navigate('/tecnico/ordenes')} className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"><ArrowLeft size={18} /> Volver</button><Card><CardContent><div className="text-center py-8"><AlertCircle size={48} className="mx-auto text-danger mb-4" /><p className="text-gray-600">{error}</p></div></CardContent></Card></div></DashboardLayout>;
  if (!order) return null;

  const caseNum = order.service_case?.case_number;
  const caseMode = order.service_case?.numbering_mode;
  const numLabel = caseNum ? (caseMode === 'test' ? `PRUEBA N.º ${caseNum}` : `N.º ${caseNum}`) : 'Orden disponible';
  const isCompleted = order.status === 'completed';
  const isChangesRequested = order.status === 'changes_requested';

  const myAssignment = order.technicians?.find(t => t.technician?.id === userId);
  const isAssigned = !!myAssignment;
  const canJoin = !!order.open_to_all && !isAssigned && ['ready','assigned','in_progress','visited','changes_requested'].includes(order.status);

  const canStart = (order.status === 'assigned' || isChangesRequested) && isAssigned;
  const canComplete = ['in_progress', 'visited'].includes(order.status) && myAssignment?.is_lead === true;
  const canProgress = ['in_progress', 'visited', 'changes_requested'].includes(order.status) && isAssigned;

  return (
    <DashboardLayout role="technician" title={`Orden ${numLabel}`}>
      <div className="space-y-4 2xl:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <button onClick={() => navigate('/tecnico/ordenes')} className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-2"><ArrowLeft size={18} /> Volver a Mis Órdenes</button>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-bold text-gray-900">{numLabel}</h2>
              <Badge variant={STATUS_BADGE[order.status] || 'default'}>{SERVICE_ORDER_STATUS_LABELS[order.status]}</Badge>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAssigned && ['assigned','in_progress','visited','changes_requested','completed'].includes(order.status) && <a href={`#work-evidence-service_order-${order.id}`} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 py-2 font-semibold text-white">📷 Agregar fotos</a>}
            {canJoin && <Button onClick={() => handleAction(() => joinOpenServiceOrder(id!))} disabled={actionLoading}>Participar en esta orden</Button>}
            {canStart && <Button onClick={() => handleAction(() => startOrder(id!))} disabled={actionLoading}><Play size={16} className="mr-2" /> {isChangesRequested ? 'Retomar' : 'Comenzar'} trabajo</Button>}
            {canProgress && <Button onClick={() => void openProgressEditor()} disabled={draftLoading}>Registrar Avance</Button>}
            {canComplete && <Button onClick={() => { setError(''); setCompletionSummary(order.completion_summary || progress[progress.length - 1]?.note || ''); setShowCompleteModal(true); }}><CheckCircle size={16} className="mr-2" /> Completar</Button>}
            {isCompleted && <Button onClick={() => navigate('/tecnico/ordenes')}>Volver a Mis Órdenes</Button>}
          </div>
        </div>

        {isChangesRequested && (
          <div className="p-4 bg-red-50 border-2 border-red-300 rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <AlertCircle size={18} className="text-red-600" />
              <h3 className="font-bold text-red-700">Correcciones solicitadas</h3>
            </div>
            {order.reviewer_notes ? (
              <p className="text-red-600 text-sm">{order.reviewer_notes}</p>
            ) : (
              <p className="text-red-500 text-sm italic">No se informó una observación.</p>
            )}
            {order.reviewed_at && (
              <p className="text-red-400 text-xs mt-2">Solicitado el {new Date(order.reviewed_at).toLocaleString('es-AR')}</p>
            )}
          </div>
        )}

        {error && <div role="alert" className="p-3 bg-danger/10 border border-danger/30 rounded text-danger text-sm flex items-center gap-2"><AlertCircle size={16} /> {error}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 2xl:gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card><CardHeader><h3 className="font-semibold">Detalle</h3></CardHeader><CardContent className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div><span className="text-gray-500">Trabajo solicitado:</span><p className="mt-1">{order.work_requested || 'No informado'}</p></div>
                <div><span className="text-gray-500">Tipo: </span>{SERVICE_ORDER_TYPE_LABELS[order.order_type]}</div>
                <div><span className="text-gray-500">Prioridad: </span>{CLAIM_PRIORITY_LABELS[order.priority as keyof typeof CLAIM_PRIORITY_LABELS]}</div>
                {order.scheduled_date && <div><span className="text-gray-500">Programada: </span>{new Date(order.scheduled_date).toLocaleDateString('es-AR')}{order.scheduled_time ? ` ${order.scheduled_time}` : ''}</div>}
              </div>
            </CardContent></Card>

            <WorkEvidencePanel entityType="service_order" entityId={order.id} canUpload={isAssigned && ['assigned','in_progress','visited','changes_requested','completed'].includes(order.status)} uploadUnavailableMessage={!['assigned','in_progress','visited','changes_requested','completed'].includes(order.status) ? 'La orden está cerrada o todavía no está disponible para adjuntar fotos.' : !isAssigned ? order.open_to_all ? 'Para agregar fotos, primero pulsá «Participar en esta orden».' : 'Solo los técnicos participantes pueden adjuntar fotos. Solicitá a administración compartir esta orden si trabajan en equipo.' : 'La carga de fotos no está habilitada en este estado.'} />

            {progress.length > 0 && (
              <Card><CardHeader><h3 className="font-semibold">Avances</h3></CardHeader><CardContent>
                <div className="space-y-2">{progress.map((p) => (
                  <div key={p.id} className="p-3 border rounded text-sm">
                    <p className="font-medium">{p.note}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-gray-500">{p.tech?.full_name || 'Técnico'} — {new Date(p.created_at).toLocaleString('es-AR')}{p.edited_at ? ' · corregido el ' + new Date(p.edited_at).toLocaleString('es-AR') : ''}</p>
                      {canProgress && p.technician_id === userId && <Button size="sm" variant="outline" onClick={() => openEditProgress(p)}>Editar avance</Button>}
                    </div>
                  </div>
                ))}</div>
              </CardContent></Card>
            )}

            <Card><CardHeader><h3 className="font-semibold">Historial</h3></CardHeader><CardContent>
              {events.length === 0 ? <p className="text-gray-500 text-sm">Sin eventos</p> : (
                <div className="space-y-2">{events.map((e) => (
                  <div key={e.id} className="flex gap-2 text-sm">
                    <div className="w-2 h-2 rounded-full bg-secondary mt-1.5 shrink-0" />
                    <div>
                      <p className="text-gray-900">{EVENT_LABELS[e.event_type] || e.event_type}</p>
                      {e.performer?.full_name && <p className="text-gray-500 text-xs">{e.performer.full_name}</p>}
                      {typeof e.details?.notes === 'string' && e.details.notes && <p className="text-gray-500 text-xs italic">"{e.details.notes}"</p>}
                      <p className="text-gray-400 text-xs">{new Date(e.created_at).toLocaleString('es-AR')}</p>
                    </div>
                  </div>
                ))}</div>
              )}
            </CardContent></Card>
          </div>

          <div className="space-y-4 2xl:space-y-6">
            <Card><CardHeader><h3 className="font-semibold">Información</h3></CardHeader><CardContent className="space-y-2 text-sm">
              <div><span className="text-gray-500">Cliente: </span>{order.client?.name || '-'}</div>
              <div><span className="text-gray-500">Edificio: </span>{order.building?.name || '-'}</div>
              <div><span className="text-gray-500">Ascensor: </span>{order.elevator?.code || '-'}</div>
              {order.technicians && order.technicians.length > 0 ? (
                <div><span className="text-gray-500">Técnicos participantes: </span>{order.technicians.map(t => t.technician?.full_name || 'Técnico').join(', ')}</div>
              ) : (
                <div><span className="text-gray-500">Técnico asignado: </span><span className="text-gray-400 italic">Sin asignar</span></div>
              )}
            </CardContent></Card>
          </div>
        </div>
      </div>

      {showProgressModal && <div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><div role="dialog" aria-label="Registrar avance y borrador" aria-modal="true" className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6">
        <h3 className="text-lg font-semibold mb-2">Registrar Avance</h3>
        <p className="mb-4 text-sm text-gray-600">Podés guardar un borrador para corregirlo después. El avance no se incorpora al informe hasta que pulses «Enviar avance».</p>
        {error && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        {draftLoading ? <p role="status">Cargando borrador...</p> : <>
          <label className="block text-sm font-medium mb-2" htmlFor="progressType">Tipo de avance</label>
          <select id="progressType" className="w-full border rounded px-3 py-2 text-sm mb-3" value={progressType} onChange={(e) => { setProgressType(e.target.value); setDraftSavedMessage(''); }}>
            <option value="update">Actualización</option><option value="diagnostic">Diagnóstico</option><option value="material_needed">Material necesario</option><option value="waiting_client">Esperando al cliente</option><option value="waiting_parts">Esperando repuestos</option><option value="safety_stop">Detención por seguridad</option><option value="completion_note">Nota de finalización</option>
          </select>
          <label className="block text-sm font-medium mb-2" htmlFor="progressNote">Descripción de las tareas</label>
          <textarea id="progressNote" aria-label="Descripción de avance" className="w-full border rounded px-3 py-2 text-sm resize-y" rows={5} maxLength={2000} value={progressNote} onChange={(e) => { setProgressNote(e.target.value); setDraftSavedMessage(''); }} placeholder="Describí lo realizado..." />
          <p className="text-xs text-gray-500 mt-1">{progressNote.length}/2000 caracteres</p>
          {hasDraft && <p className="text-sm text-amber-700 mt-2">Tenés un borrador guardado que todavía no fue enviado.</p>}
          {draftSavedMessage && <p role="status" className="text-sm text-green-700 mt-2">{draftSavedMessage}</p>}
          <div className="flex flex-wrap justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setShowProgressModal(false)} disabled={actionLoading}>Volver</Button>
            {hasDraft && <Button variant="outline" onClick={() => void discardProgressDraft()} disabled={actionLoading}>Descartar borrador</Button>}
            <Button variant="outline" onClick={() => void saveProgressDraft()} disabled={!progressNote.trim() || actionLoading}>Guardar borrador</Button>
            <Button onClick={() => void submitProgress()} disabled={!progressNote.trim() || actionLoading}>Enviar avance</Button>
          </div>
        </>}
      </div></div>}

      {editingProgress && <div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><div role="dialog" aria-label="Editar avance enviado" aria-modal="true" className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6">
        <h3 className="text-lg font-semibold mb-2">Editar avance enviado</h3>
        <p className="mb-4 text-sm text-gray-600">Podés corregir tus propios avances antes de completar la orden. Se conserva un historial auditable del texto anterior y su corrección.</p>
        {error && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <label htmlFor="editProgressType" className="block text-sm font-medium mb-2">Tipo de avance</label>
        <select id="editProgressType" value={editType} onChange={e => setEditType(e.target.value)} className="w-full border rounded px-3 py-2 text-sm mb-3">
          <option value="update">Actualización</option><option value="diagnostic">Diagnóstico</option><option value="material_needed">Material necesario</option><option value="waiting_client">Esperando al cliente</option><option value="waiting_parts">Esperando repuestos</option><option value="safety_stop">Detención por seguridad</option><option value="completion_note">Nota de finalización</option>
        </select>
        <label htmlFor="editProgressNote" className="block text-sm font-medium mb-2">Descripción corregida</label>
        <textarea id="editProgressNote" aria-label="Descripción corregida" value={editNote} onChange={e => setEditNote(e.target.value)} maxLength={2000} rows={5} className="w-full border rounded px-3 py-2 text-sm resize-y" />
        <p className="text-xs text-gray-500 mt-1">{editNote.length}/2000 caracteres</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setEditingProgress(null)} disabled={actionLoading}>Cancelar</Button>
          <Button onClick={() => void submitEditedProgress()} disabled={!editNote.trim() || actionLoading}>Guardar corrección</Button>
        </div>
      </div></div>}

      {showCompleteModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><div role="dialog" aria-modal="true" aria-label="Completar orden de servicio" className="bg-white rounded-xl max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-6">
        <h3 className="text-lg font-semibold mb-2">Completar orden de servicio</h3>
        <p className="text-sm text-gray-500 mb-4">Describí las tareas realizadas y el resultado obtenido.</p>
        {error && <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
        <textarea
          aria-label="Resumen del trabajo realizado"
          className="w-full border rounded px-3 py-2 text-sm resize-none"
          rows={4}
          maxLength={2000}
          disabled={actionLoading}
          value={completionSummary}
          onChange={(e) => setCompletionSummary(e.target.value)}
          placeholder="Resumen del trabajo realizado..."
        />
        <p className="text-xs text-gray-400 mt-1">{completionSummary.length}/2000</p>
        <div className="flex flex-wrap justify-end gap-2 mt-4">
          <Button variant="outline" disabled={actionLoading} onClick={() => { setShowCompleteModal(false); setCompletionSummary(''); }}>Cancelar</Button>
          <Button
            onClick={() => void (async () => { if (await handleAction(() => completeOrder(id!, completionSummary))) { setShowCompleteModal(false); setCompletionSummary(''); } })()}
            disabled={completionSummary.trim().length < 5 || actionLoading}
          >
            Confirmar finalización
          </Button>
        </div>
      </div></div>}
    </DashboardLayout>
  );
}
