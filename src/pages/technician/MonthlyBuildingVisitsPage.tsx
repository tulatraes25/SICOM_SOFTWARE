import { useCallback, useEffect, useMemo, useState } from 'react';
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
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [form, setForm] = useState<VisitForm>({ completed: false, visit_date: '', technician_id: '', notes: '' });
  const [history, setHistory] = useState<{ key: string; items: MonthlyVisitEvent[] } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const reload = useCallback(async () => {
    const { year, month } = monthParts(period);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return;
    setLoading(true);
    setError('');
    try {
      const data = await getMonthlyVisitDashboard(year, month);
      setBuildings(data.buildings);
      setTechnicians(data.technicians);
      setStaff(data.staff);
      setVisits(data.visits);
    } catch (reason) {
      setBuildings([]);
      setTechnicians([]);
      setStaff([]);
      setVisits([]);
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar la planilla.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    setEditor(null);
    setHistory(null);
    void reload();
  }, [reload]);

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

  function startEdit(building: MonthlyBuilding, number: SlotNumber) {
    const existing = visitMap.get(slotKey(building.id, number));
    setEditor({ building, number, existing });
    setForm({
      completed: existing?.completed || false,
      visit_date: existing?.visit_date || '',
      technician_id: existing?.technician_id || '',
      notes: existing?.notes || '',
    });
    setHistory(null);
    setError('');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!editor || !user || saving) return;
    const { year, month } = monthParts(period);
    if (form.completed) {
      if (!form.visit_date || !form.technician_id) {
        setError('Para confirmar la visita, indicá la fecha y el técnico que la realizó.');
        return;
      }
      if (!form.visit_date.startsWith(period + '-') || form.visit_date > getLocalDateInputValue()) {
        setError('La fecha debe pertenecer al mes seleccionado y no puede ser futura.');
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      await saveMonthlyVisit({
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
      setEditor(null);
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar la visita.');
    } finally {
      setSaving(false);
    }
  }

  async function showHistory(visit: MonthlyBuildingVisit) {
    const key = slotKey(visit.building_id, visit.visit_number);
    if (history?.key === key) { setHistory(null); return; }
    setHistoryLoading(true);
    setError('');
    try {
      const items = await getMonthlyVisitEvents(visit.id);
      setHistory({ key, items });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo consultar el historial.');
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <DashboardLayout role={profile?.role === 'admin' ? 'admin' : 'technician'} title="Control mensual de edificios">
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="bg-white rounded-xl border p-4 space-y-3">
          <h2 className="font-bold text-lg flex items-center gap-2"><CalendarDays size={20} /> Control de visitas por edificio</h2>
          <p className="text-sm text-gray-600">Planilla compartida para técnicos. Hasta dos visitas por edificio y mes. No sustituye el parte técnico ni acredita su aprobación.</p>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <label className="text-sm font-medium">Mes
              <input aria-label="Mes de la planilla" type="month" value={period} onChange={event => setPeriod(event.target.value)} className="block mt-1 rounded-lg border border-gray-300 p-2 w-full" />
            </label>
            <label className="text-sm font-medium flex-1">Buscar edificio
              <input aria-label="Buscar edificio" type="search" placeholder="Nombre, dirección o localidad" value={query} onChange={event => setQuery(event.target.value)} className="block mt-1 rounded-lg border border-gray-300 p-2 w-full" />
            </label>
            <label className="text-sm font-medium">Mostrar
              <select aria-label="Filtrar por avance" value={filter} onChange={event => setFilter(event.target.value as typeof filter)} className="block mt-1 rounded-lg border border-gray-300 p-2 w-full">
                <option value="all">Todos</option>
                <option value="pending">Sin visitas</option>
                <option value="visited">Con alguna visita</option>
              </select>
            </label>
            <button type="button" onClick={() => void reload()} className="rounded-lg border border-gray-300 px-3 py-2 font-medium flex items-center gap-2"><RefreshCw size={16} /> Actualizar</button>
          </div>
          <p className="text-sm text-gray-700">{visitedCount} de {buildings.length} edificios con alguna visita registrada · {totalVisits} visitas marcadas en el mes.</p>
        </div>

        {error && <div role="alert" className="p-3 border border-red-300 bg-red-50 text-red-800 rounded-lg">{error}</div>}

        {editor && (
          <form onSubmit={submit} className="bg-white border-2 border-primary rounded-xl p-4 space-y-3" aria-label="Editar visita mensual">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold">{editor.building.name} · Visita {editor.number}</h3>
              <button type="button" aria-label="Cerrar edición" onClick={() => setEditor(null)}><X size={20} /></button>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={form.completed} onChange={event => setForm(previous => ({ ...previous, completed: event.target.checked }))} />
              Visita realizada
            </label>
            {form.completed && (
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="text-sm font-medium">Fecha de la visita
                  <input type="date" aria-label="Fecha de la visita" required value={form.visit_date} min={period + '-01'} max={getLocalDateInputValue(new Date(monthParts(period).year, monthParts(period).month, 0))} onChange={event => setForm(previous => ({ ...previous, visit_date: event.target.value }))} className="block mt-1 w-full rounded-lg border p-2" />
                </label>
                <label className="text-sm font-medium">Técnico que la realizó
                  <select aria-label="Técnico que realizó la visita" required value={form.technician_id} onChange={event => setForm(previous => ({ ...previous, technician_id: event.target.value }))} className="block mt-1 w-full rounded-lg border p-2">
                    <option value="">Seleccionar técnico</option>
                    {technicians.filter(t => (t.active && t.is_active !== false) || t.id === form.technician_id).map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                  </select>
                </label>
              </div>
            )}
            <label className="text-sm font-medium block">Observaciones o motivo de rectificación (opcional)
              <textarea aria-label="Observaciones de la visita" value={form.notes} maxLength={500} onChange={event => setForm(previous => ({ ...previous, notes: event.target.value }))} className="block mt-1 w-full rounded-lg border p-2" rows={2} />
            </label>
            <p className="text-xs text-gray-600">Las correcciones quedan registradas con el usuario que hizo el cambio. Desmarcar una visita no elimina su historial.</p>
            <button type="submit" disabled={saving} className="bg-primary text-white px-4 py-2 rounded-lg font-semibold disabled:opacity-50 flex items-center gap-2"><Save size={16} />{saving ? 'Guardando...' : 'Guardar visita'}</button>
          </form>
        )}

        {loading ? <p role="status" className="text-gray-600 p-3">Cargando edificios...</p> : shownBuildings.length === 0 ? (
          <p className="bg-white border rounded-lg p-5 text-gray-500">No hay edificios para estos filtros.</p>
        ) : shownBuildings.map(building => (
          <div key={building.id} className="bg-white border rounded-xl p-4 space-y-3">
            <div>
              <h3 className="font-semibold text-lg">{building.name}</h3>
              <p className="text-sm text-gray-600">{building.address} · {building.locality}</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {([1, 2] as SlotNumber[]).map(number => {
                const record = visitMap.get(slotKey(building.id, number));
                const checked = !!record?.completed;
                const historyKey = slotKey(building.id, number);
                return (
                  <section key={number} className="rounded-lg border p-3 space-y-2" aria-label={`Visita ${number} de ${building.name}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">Visita {number}{number === 2 ? ' (si corresponde)' : ''}</p>
                      {checked ? <CheckCircle size={20} className="text-green-700" aria-label="Registrada" /> : <Clock size={20} className="text-gray-400" aria-label="Pendiente" />}
                    </div>
                    {checked ? (
                      <p className="text-sm">Realizada el <strong>{formatDateOnlyEsAR(record!.visit_date!)}</strong> por <strong>{readableName(record!.technician_id, technicians)}</strong></p>
                    ) : <p className="text-sm text-gray-500">Sin visita registrada</p>}
                    {record && <p className="text-xs text-gray-500">Última edición: {formatTimestampDateEsAR(record.updated_at)} · {readableName(record.updated_by, staff)}</p>}
                    <div className="flex gap-2 flex-wrap">
                      <button type="button" onClick={() => startEdit(building, number)} className="rounded-lg border px-3 py-1.5 text-sm font-medium flex items-center gap-1"><Pencil size={14} /> Editar</button>
                      {record && <button type="button" disabled={historyLoading} onClick={() => void showHistory(record)} className="rounded-lg border px-3 py-1.5 text-sm font-medium flex items-center gap-1"><History size={14} /> Historial</button>}
                    </div>
                    {history?.key === historyKey && (
                      <div className="border-t pt-2 space-y-2">
                        <p className="font-semibold text-sm">Últimas modificaciones</p>
                        {history.items.length === 0 && <p className="text-sm text-gray-500">Sin eventos.</p>}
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
