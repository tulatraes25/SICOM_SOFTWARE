import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ResponsiveDialog from '@/components/ui/ResponsiveDialog';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { formatDateOnlyEsAR, getLocalDateInputValue, formatTimestampDateEsAR } from '@/lib/dateUtils';
import {
  getMonthlyVisitDashboard,
  getMonthlyVisitEvents,
  saveMonthlyVisit,
  type MonthlyBuilding,
  type MonthlyBuildingVisit,
  type MonthlyTechnician,
  type MonthlyVisitEvent,
} from '@/services/monthlyBuildingVisits.service';
import { CheckCircle, Clock, RefreshCw, CalendarDays, Pencil, History, Save, X } from 'lucide-react';

type SlotNumber = 1 | 2;
type VisitForm = { completed: boolean; visit_date: string; technician_id: string; notes: string };
type EditorTarget = { building: MonthlyBuilding; number: SlotNumber; existing?: MonthlyBuildingVisit };
type VisitHistory = { key: string; items: MonthlyVisitEvent[]; loading: boolean; error: string };
const fieldClass = 'block mt-1 min-h-11 min-w-0 w-full max-w-full rounded-lg border border-gray-300 p-2 text-base';
const actionClass = 'min-h-11 min-w-11 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium inline-flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50';

function defaultPeriod() { return getLocalDateInputValue().slice(0, 7); }
function monthParts(value: string) {
  const [y, m] = value.split('-').map(Number);
  return { year: y, month: m };
}
function slotKey(buildingId: string, number: SlotNumber) { return `${buildingId}:${number}`; }
function readableName(id: string | null | undefined, people: MonthlyTechnician[]) {
  if (!id) return 'Sin asignar';
  return people.find(person => person.id === id)?.full_name || 'Usuario no disponible';
}

export default function MonthlyBuildingVisitsPage() {
  const { user, profile } = useAuth();
  const [period, setPeriod] = useState(defaultPeriod);
  const [buildings, setBuildings] = useState<MonthlyBuilding[]>([]);
  const [technicians, setTechnicians] = useState<MonthlyTechnician[]>([]);
  const [staff, setStaff] = useState<MonthlyTechnician[]>([]);
  const [visits, setVisits] = useState<MonthlyBuildingVisit[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'visited'>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');
  const [editorError, setEditorError] = useState('');
  const [loadedPeriod, setLoadedPeriod] = useState('');
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null);
  const requestId = useRef(0);
  const historyRequestId = useRef(0);
  const savingRef = useRef(false);
  const historyRef = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [form, setForm] = useState<VisitForm>({ completed: false, visit_date: '', technician_id: '', notes: '' });
  const [history, setHistory] = useState<VisitHistory | null>(null);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    const { year, month } = monthParts(period);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !Number.isInteger(year)) {
      setLoading(false);
      setPageError('Seleccioná un mes válido para consultar la planilla.');
      return;
    }
    setLoading(true);
    setPageError('');
    try {
      const data = await getMonthlyVisitDashboard(year, month);
      if (id !== requestId.current) return;
      setBuildings(data.buildings);
      setTechnicians(data.technicians);
      setStaff(data.staff);
      setVisits(data.visits);
      setLoadedPeriod(period);
    } catch (reason) {
      if (id !== requestId.current) return;
      setPageError(reason instanceof Error ? reason.message : 'No se pudo cargar la planilla.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    setEditor(null);
    setEditorError('');
    setHistory(null);
    setNotice(null);
    void reload();
    return () => { requestId.current++; historyRequestId.current++; };
  }, [reload]);

  const openHistoryKey = history?.key;
  useEffect(() => {
    if (openHistoryKey) historyRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [openHistoryKey]);

  const visitMap = useMemo(() => new Map(visits.map(visit => [slotKey(visit.building_id, visit.visit_number), visit])), [visits]);
  const shownBuildings = useMemo(() => buildings.filter(building => {
    const text = `${building.name} ${building.address} ${building.locality}`.toLocaleLowerCase('es');
    if (!text.includes(query.trim().toLocaleLowerCase('es'))) return false;
    const first = visitMap.get(slotKey(building.id, 1));
    const second = visitMap.get(slotKey(building.id, 2));
    if (filter === 'visited') return !!first?.completed || !!second?.completed;
    if (filter === 'pending') return !first?.completed && !second?.completed;
    return true;
  }), [buildings, query, filter, visitMap]);

  const visitedCount = buildings.filter(b => visitMap.get(slotKey(b.id, 1))?.completed || visitMap.get(slotKey(b.id, 2))?.completed).length;
  const totalVisits = visits.filter(v => v.completed).length;
  const dataReady = !loading && !pageError && loadedPeriod === period;
  const noticeVisibleInList = notice && shownBuildings.some(b => ([1, 2] as SlotNumber[]).some(n => slotKey(b.id, n) === notice.key));

  function startEdit(building: MonthlyBuilding, number: SlotNumber) {
    const existing = visitMap.get(slotKey(building.id, number));
    setEditor({ building, number, existing });
    setForm({
      completed: existing?.completed || false,
      visit_date: existing?.visit_date || '',
      technician_id: existing?.technician_id || '',
      notes: existing?.notes || '',
    });
    historyRequestId.current++;
    setHistory(null);
    setEditorError('');
    setNotice(null);
  }

  function dismissEditor() {
    if (savingRef.current) return;
    setEditor(null);
    setEditorError('');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!editor || savingRef.current) return;
    if (!user) { setEditorError('No se pudo verificar tu sesión. Volvé a ingresar antes de guardar.'); return; }
    const { year, month } = monthParts(period);
    if (form.completed) {
      if (!form.visit_date || !form.technician_id) {
        setEditorError('Para confirmar la visita, indicá la fecha y el técnico que la realizó.');
        return;
      }
      if (!form.visit_date.startsWith(period + '-') || form.visit_date > getLocalDateInputValue()) {
        setEditorError('La fecha debe pertenecer al mes seleccionado y no puede ser futura.');
        return;
      }
    }
    savingRef.current = true;
    setSaving(true);
    setEditorError('');
    try {
      const saved = await saveMonthlyVisit({
        existing: editor.existing,
        building_id: editor.building.id,
        year, month,
        number: editor.number,
        completed: form.completed,
        visit_date: form.visit_date,
        technician_id: form.technician_id,
        notes: form.notes,
        actor_id: user.id,
      });
      // Keep the current scroll position and the rest of the list intact.
      // Only the server-confirmed slot is replaced; no optimistic write.
      const key = slotKey(editor.building.id, editor.number);
      setVisits(previous => [...previous.filter(visit => slotKey(visit.building_id, visit.visit_number) !== key), saved]);
      setNotice({ key, text: `Visita ${editor.number} de ${editor.building.name} guardada correctamente.` });
      setEditor(null);
    } catch (reason) {
      setEditorError(reason instanceof Error ? reason.message : 'No se pudo guardar la visita.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function showHistory(visit: MonthlyBuildingVisit) {
    const key = slotKey(visit.building_id, visit.visit_number);
    const id = ++historyRequestId.current;
    if (history?.key === key && !history.error) { setHistory(null); return; }
    setHistory({ key, items: [], loading: true, error: '' });
    try {
      const items = await getMonthlyVisitEvents(visit.id);
      if (id === historyRequestId.current) setHistory({ key, items, loading: false, error: '' });
    } catch (reason) {
      if (id === historyRequestId.current) setHistory({ key, items: [], loading: false, error: reason instanceof Error ? reason.message : 'No se pudo consultar el historial.' });
    }
  }

  return (
    <DashboardLayout role={profile?.role === 'admin' ? 'admin' : 'technician'} title="Control mensual de edificios">
      <div className="max-w-5xl min-w-0 mx-auto space-y-4">
        <div className="bg-white rounded-xl border p-4 space-y-3">
          <h2 className="font-bold text-lg flex items-center gap-2"><CalendarDays size={20} /> Control de visitas por edificio</h2>
          <p className="text-sm text-gray-600">Planilla compartida para técnicos. Hasta dos visitas por edificio y mes. No sustituye el parte técnico ni acredita su aprobación.</p>
          <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
            <label className="text-sm font-medium">Mes
              <input aria-label="Mes de la planilla" type="month" value={period} onChange={event => setPeriod(event.target.value)} className={fieldClass} />
            </label>
            <label className="text-sm font-medium min-w-0 flex-1">Buscar edificio
              <input aria-label="Buscar edificio" type="search" placeholder="Nombre, dirección o localidad" value={query} onChange={event => setQuery(event.target.value)} className={fieldClass} />
            </label>
            <label className="text-sm font-medium">Mostrar
              <select aria-label="Filtrar por avance" value={filter} onChange={event => setFilter(event.target.value as typeof filter)} className={fieldClass}>
                <option value="all">Todos</option>
                <option value="pending">Sin visitas</option>
                <option value="visited">Con alguna visita</option>
              </select>
            </label>
            <button type="button" disabled={loading} onClick={() => void reload()} className={actionClass}><RefreshCw size={16} /> Actualizar</button>
          </div>
          {dataReady && <p className="text-sm text-gray-700">{visitedCount} de {buildings.length} edificios con alguna visita registrada · {totalVisits} visitas marcadas en el mes.</p>}
        </div>

        {pageError && <div role="alert" className="p-3 border border-red-300 bg-red-50 text-red-800 rounded-lg break-words">{pageError}</div>}
        {notice && !noticeVisibleInList && <div role="status" className="p-3 border border-green-200 bg-green-50 text-green-800 rounded-lg">{notice.text}</div>}

        {editor && (
          <ResponsiveDialog label="Editar visita mensual" busy={saving} onDismiss={dismissEditor}>
            <form noValidate onSubmit={submit} aria-label="Editar visita mensual" aria-busy={saving} className="flex min-h-0 flex-col">
              <div className="flex shrink-0 items-start justify-between gap-2 border-b border-gray-200 p-4">
                <div className="min-w-0">
                  <h3 className="font-bold text-lg break-words">{editor.building.name} · Visita {editor.number}</h3>
                  <p className="text-sm text-gray-600">Período: {period}</p>
                </div>
                <button type="button" aria-label="Cerrar edición" onClick={dismissEditor} disabled={saving} className="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-lg border border-gray-300 disabled:opacity-50"><X size={20} /></button>
              </div>
              <fieldset disabled={saving} className="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4 space-y-3">
                <label className="flex min-h-11 items-center gap-3 rounded-lg border border-gray-300 px-3 py-2 text-base font-medium cursor-pointer">
                  <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={form.completed} onChange={event => setForm(previous => ({ ...previous, completed: event.target.checked }))} />
                  Visita realizada
                </label>
                {form.completed && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className="text-sm font-medium min-w-0">Fecha de la visita
                      <input type="date" aria-label="Fecha de la visita" required value={form.visit_date} min={period + '-01'} max={[getLocalDateInputValue(new Date(monthParts(period).year, monthParts(period).month, 0)), getLocalDateInputValue()].sort()[0]} onChange={event => setForm(previous => ({ ...previous, visit_date: event.target.value }))} className={fieldClass} />
                    </label>
                    <label className="text-sm font-medium min-w-0">Técnico que la realizó
                      <select aria-label="Técnico que realizó la visita" required value={form.technician_id} onChange={event => setForm(previous => ({ ...previous, technician_id: event.target.value }))} className={fieldClass}>
                        <option value="">Seleccionar técnico</option>
                        {technicians.filter(t => (t.active && t.is_active !== false) || t.id === form.technician_id).map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                      </select>
                    </label>
                  </div>
                )}
                <label className="text-sm font-medium block">Observaciones o motivo de rectificación (opcional)
                  <textarea aria-label="Observaciones de la visita" value={form.notes} maxLength={500} onChange={event => setForm(previous => ({ ...previous, notes: event.target.value }))} className={fieldClass} rows={3} />
                </label>
                <p className="text-xs text-gray-600">Las correcciones quedan registradas con el usuario que hizo el cambio. Desmarcar una visita no elimina su historial.</p>
              </fieldset>
              <div className="shrink-0 border-t border-gray-200 p-4 space-y-2">
                {editorError && <div role="alert" className="p-2 text-sm border border-red-300 bg-red-50 text-red-800 rounded-lg break-words">{editorError}</div>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={saving} onClick={dismissEditor} className={`${actionClass} flex-1`}>Cancelar</button>
                  <button type="submit" disabled={saving} className="min-h-11 flex-1 bg-primary text-white px-4 py-2 rounded-lg font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2"><Save size={16} />{saving ? 'Guardando...' : 'Guardar visita'}</button>
                </div>
              </div>
            </form>
          </ResponsiveDialog>
        )}

        {loading ? <p role="status" className="text-gray-600 p-3">Cargando edificios...</p> : !dataReady ? null : shownBuildings.length === 0 ? (
          <p className="bg-white border rounded-lg p-5 text-gray-500">No hay edificios para estos filtros.</p>
        ) : shownBuildings.map(building => (
          <div key={building.id} className="bg-white border rounded-xl p-4 space-y-3">
            <div>
              <h3 className="font-semibold text-lg break-words">{building.name}</h3>
              <p className="text-sm text-gray-600">{building.address} · {building.locality}</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {([1, 2] as SlotNumber[]).map(number => {
                const record = visitMap.get(slotKey(building.id, number));
                const checked = !!record?.completed;
                const historyKey = slotKey(building.id, number);
                return (
                  <section key={number} className="min-w-0 rounded-lg border p-3 space-y-2 break-words" aria-label={`Visita ${number} de ${building.name}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">Visita {number}{number === 2 ? ' (si corresponde)' : ''}</p>
                      {checked ? <CheckCircle size={20} className="text-green-700" aria-label="Registrada" /> : <Clock size={20} className="text-gray-400" aria-label="Pendiente" />}
                    </div>
                    {checked ? (
                      <p className="text-sm">Realizada el <strong>{formatDateOnlyEsAR(record!.visit_date!)}</strong> por <strong>{readableName(record!.technician_id, technicians)}</strong></p>
                    ) : <p className="text-sm text-gray-500">Sin visita registrada</p>}
                    {record && <p className="text-xs text-gray-500">Última edición: {formatTimestampDateEsAR(record.updated_at)} · {readableName(record.updated_by, staff)}</p>}
                    <div className="flex gap-2 flex-wrap">
                      <button type="button" onClick={() => startEdit(building, number)} className={actionClass} aria-haspopup="dialog"><Pencil size={14} /> Editar</button>
                      {record && <button type="button" onClick={() => void showHistory(record)} aria-expanded={history?.key === historyKey} className={actionClass}><History size={14} /> Historial</button>}
                    </div>
                    {notice?.key === historyKey && <p role="status" className="text-sm text-green-800 bg-green-50 rounded-lg p-2">{notice.text}</p>}
                    {history?.key === historyKey && (
                      <div ref={historyRef} className="border-t pt-2 space-y-2">
                        <p className="font-semibold text-sm">Últimas modificaciones</p>
                        {history.loading && <p role="status" className="text-sm text-gray-500">Cargando historial...</p>}
                        {history.error && <div role="alert" className="text-sm text-red-800">{history.error}<button type="button" className={actionClass} onClick={() => void showHistory(record!)}>Reintentar</button></div>}
                        {!history.loading && !history.error && history.items.length === 0 && <p className="text-sm text-gray-500">Sin eventos.</p>}
                        {history.items.map(item => <p key={item.id} className="text-xs text-gray-700">
                          {formatTimestampDateEsAR(item.created_at)} · {item.operation === 'created' ? 'Registro creado' : 'Registro editado'} por {readableName(item.actor_id, staff)} · {item.after_state.completed ? 'Visita marcada' : 'Sin marcar'}
                        </p>)}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </DashboardLayout>
  );
}
