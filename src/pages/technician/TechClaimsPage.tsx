import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import DashboardLayout from '@/components/layout/DashboardLayout';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { listClaims, startWork, takeOpenClaim } from '@/services/claims.service';
import { CLAIM_PRIORITY_LABELS } from '@/types/database';
import type { Claim } from '@/types/database';
import { AlertCircle, Eye, Plus, Play, Clock, CheckCircle, RefreshCw } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

const PRIORITY_STYLE: Record<string, { bg: string; border: string; text: string; badge: 'danger' | 'warning' | 'info' | 'default' }> = {
  urgent: { bg: 'bg-red-50', border: 'border-red-300', text: 'text-red-700', badge: 'danger' },
  high: { bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', badge: 'warning' },
  normal: { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', badge: 'info' },
  low: { bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-500', badge: 'default' },
};

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Recién asignado';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h ${mins % 60} min`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Ayer' : `Hace ${days} días`;
}

function isDelayed(claim: Claim): string | null {
  if (claim.status !== 'assigned' && claim.status !== 'in_progress') return null;
  const diff = Date.now() - new Date(claim.received_at).getTime();
  const mins = Math.floor(diff / 60000);
  if (claim.priority === 'urgent' && mins > 30 && claim.status === 'assigned') return 'Requiere atención';
  if (claim.priority === 'high' && mins > 120 && claim.status === 'assigned') return 'Demorado';
  if (claim.priority === 'urgent' && mins > 60 && claim.status === 'in_progress') return 'Verificar urgencia';
  return null;
}

export default function TechClaimsPage() {
  const { user } = useAuth();
  const userId = user?.id;
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const actionErrorRef = useRef<HTMLDivElement>(null);

  const loadClaims = useCallback(async () => {
    if (!userId) {
      setClaims([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try { const result = await listClaims({ limit: 500 }); setClaims(result.data); }
    catch (err) { setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar los reclamos. Volvé a intentar.'); }
    finally { setLoading(false); }
  }, [userId]);

  useEffect(() => { void loadClaims(); }, [loadClaims]);
  useEffect(() => { if (actionError) actionErrorRef.current?.focus(); }, [actionError]);

  const handleStartWork = async (claimId: string) => {
    if (actionLoading) return;
    setActionLoading(claimId);
    setActionError('');
    try { await startWork(claimId); await loadClaims(); }
    catch (err) { setActionError(err instanceof Error ? err.message : 'No se pudo comenzar la atención. Volvé a intentar.'); }
    finally { setActionLoading(null); }
  };

  const available = claims.filter(c => c.status === 'open' && !c.assigned_to);
  const assigned = claims.filter(c => c.status === 'assigned' && c.assigned_to === userId);
  const inProgress = claims.filter(c => c.status === 'in_progress' && c.assigned_to === userId);
  const visited = claims.filter(c => c.status === 'visited' && c.assigned_to === userId);
  const resolved = claims.filter(c => c.status === 'resolved' && c.assigned_to === userId);
  const urgentHigh = claims.filter(c => c.priority === 'urgent' || c.priority === 'high');
  const pending = available.length + assigned.length + inProgress.length + visited.length;

  const handleTake = async (claimId: string) => {
    if (actionLoading) return;
    setActionLoading(claimId);
    setActionError('');
    try { await takeOpenClaim(claimId); await loadClaims(); }
    catch (err: unknown) { setActionError(err instanceof Error ? err.message : 'No se pudo tomar el reclamo. Actualizá el listado.'); }
    finally { setActionLoading(null); }
  };

  const renderCard = (claim: Claim) => {
    const p = PRIORITY_STYLE[claim.priority] || PRIORITY_STYLE.normal;
    const delay = isDelayed(claim);
    const caseNum = (claim.service_case as any)?.case_number;
    const caseMode = (claim.service_case as any)?.numbering_mode;
    const numLabel = caseNum ? (caseMode === 'test' ? `PRUEBA N.º ${caseNum}` : `N.º ${caseNum}`) : 'Reclamo disponible';

    return (
      <div key={claim.id} className={`min-w-0 rounded-lg border-2 ${p.border} ${p.bg} p-4`}>
        <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
          <div className="min-w-0">
            {claim.status === 'assigned' && <span className="text-xs font-bold text-blue-600 bg-blue-100 px-2 py-0.5 rounded mr-2">NUEVO</span>}
            <span className="font-mono font-bold text-gray-900">{numLabel}</span>
          </div>
          <Badge variant={p.badge}>{CLAIM_PRIORITY_LABELS[claim.priority]}</Badge>
        </div>
        <p className="break-words text-sm font-medium text-gray-900 mb-1">{claim.building?.name || 'Sin edificio'}</p>
        <p className="break-words text-xs text-gray-500 mb-1">{claim.elevator?.code ? `Ascensor ${claim.elevator.code}` : ''}</p>
        <p className="break-words text-sm text-gray-700 mb-2">{claim.subject}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 mb-3">
          <span className="flex items-center gap-1"><Clock size={12} /> {timeAgo(claim.received_at)}</span>
          {delay && <span className={`font-medium ${p.text}`}>{delay}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {claim.status === 'open' && !claim.assigned_to && (
            <Button size="sm" className="min-h-11" disabled={!!actionLoading} loading={actionLoading === claim.id} onClick={() => void handleTake(claim.id)}>
              <Play size={14} className="mr-1" /> Tomar reclamo
            </Button>
          )}
          {claim.status === 'assigned' && (
            <Button size="sm" className="min-h-11" onClick={() => void handleStartWork(claim.id)} disabled={!!actionLoading} loading={actionLoading === claim.id}>
              <Play size={14} className="mr-1" /> Comenzar atención
            </Button>
          )}
          {claim.status === 'in_progress' && (
            <Link to={`/tecnico/reclamos/${claim.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2">
              <Play size={14} className="mr-1" /> Continuar atención
            </Link>
          )}
          {claim.status === 'visited' && (
            <Link to={`/tecnico/reclamos/${claim.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2">
              <CheckCircle size={14} className="mr-1" /> Completar resolución
            </Link>
          )}
          {claim.status === 'resolved' && claim.assigned_to === userId && <Link to={`/tecnico/reclamos/${claim.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"><Eye size={14} className="mr-1" /> Agregar fotos / Ver</Link>}
          <Link to={`/tecnico/reclamos/${claim.id}`} aria-label={`Ver reclamo: ${claim.subject}`} className="inline-flex min-h-11 items-center rounded-lg border-2 border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2">
            <Eye size={14} className="mr-1" /> Ver detalle
          </Link>
        </div>
      </div>
    );
  };

  return (
    <DashboardLayout role="technician" title="Reclamos y disponibles">
      <div className="space-y-4 2xl:space-y-6">
        <Link to="/tecnico/reclamos/nuevo" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 font-semibold text-white sm:w-auto">
          <Plus size={18} /> Nuevo reclamo
        </Link>
        {/* Summary cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center">
            <p className="text-xl 2xl:text-2xl font-bold text-blue-700">{assigned.length + available.length}</p>
            <p className="text-xs text-blue-600">Nuevos / disponibles</p>
          </div>
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-center">
            <p className="text-xl 2xl:text-2xl font-bold text-yellow-700">{inProgress.length}</p>
            <p className="text-xs text-yellow-600">En atención</p>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-center">
            <p className="text-xl 2xl:text-2xl font-bold text-red-700">{urgentHigh.length}</p>
            <p className="text-xs text-red-600">Urgentes / Alta</p>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-center">
            <p className="text-xl 2xl:text-2xl font-bold text-gray-700">{pending}</p>
            <p className="text-xs text-gray-600">Pendientes</p>
          </div>
        </div>

        {loadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          <span className="flex min-w-0 items-center gap-2"><AlertCircle size={18} className="shrink-0" />{loadError}</span>
          <Button variant="outline" size="sm" className="min-h-11" disabled={loading} onClick={() => void loadClaims()}><RefreshCw size={16} className="mr-2" />Reintentar</Button>
        </div>}
        {actionError && <div ref={actionErrorRef} role="alert" tabIndex={-1} className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{actionError}</div>}

        {loading ? (
          <div role="status" aria-label="Cargando reclamos" className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-secondary border-t-transparent rounded-full animate-spin" /></div>
        ) : pending === 0 && resolved.length === 0 && !loadError ? (
          <div className="text-center py-12">
            <CheckCircle size={48} className="mx-auto text-success mb-4" />
            <p className="text-lg font-medium text-gray-900">No tenés reclamos pendientes</p>
            <p className="text-sm text-gray-500">Los reclamos sin asignar aparecerán aquí para todos los técnicos.</p>
          </div>
        ) : (
          <div className="space-y-4 2xl:space-y-6">
            {available.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-blue-700 uppercase tracking-wide mb-3">Disponibles para tomar ({available.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{available.map(c => renderCard(c))}</div>
              </div>
            )}
            {assigned.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-blue-700 uppercase tracking-wide mb-3">Nuevos Reclamos ({assigned.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {assigned.map(c => renderCard(c))}
                </div>
              </div>
            )}
            {inProgress.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-yellow-700 uppercase tracking-wide mb-3">En Atención ({inProgress.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {inProgress.map(c => renderCard(c))}
                </div>
              </div>
            )}
            {visited.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-purple-700 uppercase tracking-wide mb-3">Pendientes de Resolver ({visited.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {visited.map(c => renderCard(c))}
                </div>
              </div>
            )}
            {resolved.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-green-700 uppercase tracking-wide mb-3">Resueltos, pendientes de cierre — fotos disponibles ({resolved.length})</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {resolved.map(c => renderCard(c))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
