import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, Check, Search } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import Button from '@/components/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import { getLocalDateInputValue } from '@/lib/dateUtils';
import { CLAIM_CATEGORY_LABELS, CLAIM_CHANNEL_LABELS, CLAIM_PRIORITY_LABELS } from '@/types/database';
import {
  listClaimLocations, registerTechnicianClaim, type ClaimLocation, type TechnicianClaimInput,
} from '@/services/claims.service';

const field = 'mt-1 block w-full min-w-0 min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base font-normal text-gray-900';
const grid = 'grid min-w-0 gap-4 sm:grid-cols-2';
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function initialDraft(key: string): TechnicianClaimInput {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (draft?.requestId) return draft;
  } catch { /* Private browsing may disable storage. */ }
  const now = new Date();
  return {
    requestId: crypto.randomUUID(), building: '', elevator: '', subject: '', description: '',
    date: getLocalDateInputValue(now), time: now.toTimeString().slice(0, 5),
    channel: 'whatsapp', category: 'other', priority: 'normal', name: '', phone: '',
  };
}

export default function TechClaimCreatePage() {
  const { user, isAdmin } = useAuth();
  if (isAdmin) return <Navigate replace to="/admin/reclamos/nuevo" />;
  return user ? <ClaimForm key={user.id} storageKey={'sicom:claim:v1:' + user.id} /> : null;
}

function ClaimForm({ storageKey }: { storageKey: string }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => initialDraft(storageKey));
  const [locations, setLocations] = useState<ClaimLocation[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    listClaimLocations().then(data => { if (active) setLocations(data); })
      .catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retry]);

  function update(patch: Partial<TechnicianClaimInput>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    setError('');
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep in memory. */ }
  }

  function clearDraft() {
    try { sessionStorage.removeItem(storageKey); } catch { /* Storage unavailable. */ }
  }

  const building = locations.find(b => b.id === draft.building);
  const search = normalize(query.trim());
  const matches = locations.filter(b => normalize([b.name, b.address, b.locality, b.client.name,
    ...b.elevators.map(e => e.code)].join(' ')).includes(search));
  const invalidLift = !!draft.elevator && !building?.elevators.some(e => e.id === draft.elevator);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    if (!building || invalidLift) return setError('Revisá el edificio y el ascensor.');
    if (!draft.subject.trim() || !draft.description.trim()) return setError('Completá el asunto y la descripción.');
    sending.current = true;
    setSaving(true);
    setError('');
    try {
      const id = await registerTechnicianClaim(draft);
      clearDraft();
      navigate('/tecnico/reclamos/' + id, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar. Volvé a intentar.');
      sending.current = false;
      setSaving(false);
    }
  }

  return (
    <DashboardLayout role="technician" title="Nuevo reclamo">
      <div className="mx-auto max-w-2xl space-y-3">
        <Link to="/tecnico/reclamos" className="inline-flex min-h-11 items-center gap-2 text-primary">
          <ArrowLeft size={18} /> Mis reclamos
        </Link>
        <form onSubmit={submit} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
          <fieldset disabled={saving} className="min-w-0 space-y-4 text-sm font-medium text-gray-700">
            <legend className="mb-3 text-lg font-bold text-primary">Reclamo de guardia</legend>
            {loading ? <p role="status">Cargando edificios…</p> : loadFailed ? (
              <div role="alert">No se pudieron cargar los edificios.
                <Button type="button" variant="outline" className="ml-2" onClick={() => setRetry(n => n + 1)}>Reintentar</Button>
              </div>
            ) : building ? (
              <div className="min-w-0 space-y-3">
                <div className="rounded-lg bg-gray-50 p-3 break-words">
                  <p className="font-bold text-primary">{building.name}</p>
                  <p>{building.address} · {building.locality}</p>
                  <p>{building.client.name}</p>
                  <button type="button" className="min-h-11 text-primary underline" onClick={() => update({ building: '', elevator: '' })}>Cambiar edificio</button>
                </div>
                {building.claims.length > 0 && <div className="rounded-lg bg-amber-50 p-3">
                  <p>Si el reclamo ya está cargado, abrilo para continuar.</p>
                  {building.claims.map(c => <Link className="flex min-h-11 items-center text-primary underline [overflow-wrap:anywhere]" key={c.id} to={'/tecnico/reclamos/' + c.id}>{c.subject}</Link>)}
                </div>}
                <label className="block">Ascensor
                  <select className={field} value={draft.elevator} onChange={e => update({ elevator: e.target.value })}>
                    <option value="">General del edificio</option>
                    {invalidLift && <option value={draft.elevator} disabled>Equipo no disponible. Elegí otro.</option>}
                    {building.elevators.map(e => <option key={e.id} value={e.id}>{e.code}</option>)}
                  </select>
                </label>
              </div>
            ) : (
              <div>
                <label className="block"><Search size={16} className="mr-1 inline" /> Buscar edificio o ascensor
                  <input type="search" className={field} placeholder="Nombre, dirección, cliente o código" value={query} onChange={e => setQuery(e.target.value)} />
                </label>
                <div className="mt-2 max-h-56 divide-y overflow-y-auto rounded-lg border border-gray-200">
                  {matches.map(b => <button type="button" key={b.id} onClick={() => update({ building: b.id, elevator: '' })}
                    className="block min-h-11 w-full px-3 py-2 text-left hover:bg-gray-50 focus:bg-gray-100">
                    <Building2 size={16} className="mr-1 inline" /> {b.name}
                    <span className="block text-xs font-normal text-gray-600">{b.address} · {b.locality} · {b.client.name}</span>
                  </button>)}
                  {!matches.length && <p className="p-3">No hay edificios para esa búsqueda.</p>}
                </div>
              </div>
            )}
            <label className="block">Asunto *
              <input className={field} required maxLength={160} placeholder="Ej. Puerta trabada en planta baja" value={draft.subject} onChange={e => update({ subject: e.target.value })} />
            </label>
            <label className="block">Descripción *
              <textarea className={field} rows={4} required maxLength={4000} placeholder="¿Qué problema informaron?" value={draft.description} onChange={e => update({ description: e.target.value })} />
            </label>
            <div className={grid}>
              <label className="min-w-0">Fecha del aviso<input className={field} type="date" required value={draft.date} onChange={e => update({ date: e.target.value })} /></label>
              <label className="min-w-0">Hora del aviso<input className={field} type="time" required value={draft.time} onChange={e => update({ time: e.target.value })} /></label>
            </div>
            <div className={grid}>
              <label className="min-w-0">Canal
                <select className={field} value={draft.channel} onChange={e => update({ channel: e.target.value as TechnicianClaimInput['channel'] })}>
                  {Object.entries(CLAIM_CHANNEL_LABELS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="min-w-0">Prioridad
                <select className={field} value={draft.priority} onChange={e => update({ priority: e.target.value as TechnicianClaimInput['priority'] })}>
                  {Object.entries(CLAIM_PRIORITY_LABELS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            </div>
            <label className="block">Categoría
              <select className={field} value={draft.category} onChange={e => update({ category: e.target.value as TechnicianClaimInput['category'] })}>
                {Object.entries(CLAIM_CATEGORY_LABELS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <div className={grid}>
              <label>Reclamante (opcional)<input className={field} maxLength={120} value={draft.name} onChange={e => update({ name: e.target.value })} /></label>
              <label>Teléfono (opcional)<input className={field} type="tel" maxLength={50} value={draft.phone} onChange={e => update({ phone: e.target.value })} /></label>
            </div>
            <p className="font-normal">El reclamo quedará a tu nombre y en atención. Después podés adjuntar fotos y registrar la resolución.</p>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-danger">{error}</p>}
            <Button type="submit" loading={saving} disabled={!building || invalidLift} className="min-h-11 w-full">
              <Check size={18} className="mr-2 shrink-0" /> Guardar e iniciar atención
            </Button>
            <button type="button" className="min-h-11 w-full text-gray-600 underline" onClick={() => {
              if (window.confirm('¿Descartar los datos sin guardar?')) { clearDraft(); navigate('/tecnico/reclamos', { replace: true }); }
            }}>Descartar borrador</button>
          </fieldset>
        </form>
      </div>
    </DashboardLayout>
  );
}
