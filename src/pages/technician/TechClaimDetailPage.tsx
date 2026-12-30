import { formatDateOnlyEsAR } from '@/lib/dateUtils';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { getClaim, startWork, resolveClaim, takeOpenClaim } from '@/services/claims.service';
import { CLAIM_STATUS_LABELS, CLAIM_PRIORITY_LABELS, CLAIM_CATEGORY_LABELS, CLAIM_CHANNEL_LABELS } from '@/types/database';
import type { Claim } from '@/types/database';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import WorkEvidencePanel from '@/components/work/WorkEvidencePanel';

const STATUS_BADGE: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'info'> = { assigned: 'warning', in_progress: 'warning', visited: 'info', resolved: 'success' };
const PRIORITY_BADGE: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'info'> = { low: 'default', normal: 'info', high: 'warning', urgent: 'danger' };

export default function TechClaimDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [claim, setClaim] = useState<Claim | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [showResolveModal, setShowResolveModal] = useState(false);
  const [resolution, setResolution] = useState('');
  const actionRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    try {
      const c = await getClaim(id);
      setClaim(c);
    } catch (err: any) { setError(err?.message || 'Error'); } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { if (id) void loadData(); }, [id, loadData]);

  const handleAction = async (action: () => Promise<void>): Promise<boolean> => {
    if (actionRef.current) return false;
    actionRef.current = true;
    setActionLoading(true); setError('');
    try { await action(); await loadData(); return true; }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio. Volvé a intentar.'); return false; }
    finally { actionRef.current = false; setActionLoading(false); }
  };

  const handleTake = () => handleAction(() => takeOpenClaim(id!));
  const handleStartWork = () => { if (!confirm('¿Iniciar atención?')) return; handleAction(() => startWork(id!)); };
  const handleResolve = async () => {
    if (!id || !resolution.trim()) return;
    if (await handleAction(() => resolveClaim(id, resolution))) {
      setShowResolveModal(false);
      setResolution('');
    }
  };

  if (loading) return <DashboardLayout role="technician" title="Reclamo"><div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-secondary border-t-transparent rounded-full animate-spin" /></div></DashboardLayout>;
  if (error && !claim) return <DashboardLayout role="technician" title="Reclamo"><div className="max-w-2xl mx-auto"><button onClick={() => navigate('/tecnico/reclamos')} className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"><ArrowLeft size={18} /> Volver</button><Card><CardContent><div className="text-center py-8"><AlertCircle size={48} className="mx-auto text-danger mb-4" /><p className="text-gray-600">{error}</p></div></CardContent></Card></div></DashboardLayout>;
  if (!claim) return null;

  const caseNum = (claim.service_case as any)?.case_number;
  const caseMode = (claim.service_case as any)?.numbering_mode;

  return (
    <DashboardLayout role="technician" title={caseNum ? `Reclamo ${caseMode === 'test' ? 'PRUEBA ' : ''}N.º ${caseNum}` : 'Reclamo disponible'}>
      <div className="space-y-4 2xl:space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <button onClick={() => navigate('/tecnico/reclamos')} className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-2"><ArrowLeft size={18} /> Volver</button>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-bold text-gray-900">{caseNum ? `${caseMode === 'test' ? 'PRUEBA ' : ''}N.º ${caseNum}` : 'Reclamo disponible'}</h2>
              <Badge variant={STATUS_BADGE[claim.status] || 'default'}>{CLAIM_STATUS_LABELS[claim.status]}</Badge>
              <Badge variant={PRIORITY_BADGE[claim.priority]}>{CLAIM_PRIORITY_LABELS[claim.priority]}</Badge>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {claim.assigned_to === user?.id && ['assigned','in_progress','visited','resolved'].includes(claim.status) && <a href={`#work-evidence-claim-${claim.id}`} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 py-2 font-semibold text-white">📷 Agregar fotos</a>}
            {claim.status === 'open' && !claim.assigned_to && <Button onClick={handleTake} disabled={actionLoading}>Tomar reclamo</Button>}
            {claim.status === 'assigned' && claim.assigned_to === user?.id && <Button onClick={handleStartWork} disabled={actionLoading}>Iniciar atención</Button>}
            {['in_progress', 'visited'].includes(claim.status) && claim.assigned_to === user?.id && <Button disabled={actionLoading} onClick={() => { setError(''); setShowResolveModal(true); }}>Resolver</Button>}
          </div>
        </div>
        {error && !showResolveModal && <div role="alert" className="p-3 bg-danger/10 border border-danger/30 rounded text-danger text-sm flex items-center gap-2"><AlertCircle size={16} /> {error}</div>}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 2xl:gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card><CardHeader><h3 className="font-semibold">Detalle del Reclamo</h3></CardHeader><CardContent className="space-y-3 text-sm [overflow-wrap:anywhere]">
              <div className="grid grid-cols-2 gap-4">
                <div><span className="text-gray-500">Asunto: </span><span className="font-medium">{claim.subject}</span></div>
                <div><span className="text-gray-500">Fecha: </span>{formatDateOnlyEsAR(claim.claim_date)}{claim.claim_time && ' · ' + claim.claim_time.slice(0, 5)}</div>
                <div><span className="text-gray-500">Canal: </span>{CLAIM_CHANNEL_LABELS[claim.channel]}</div>
                <div><span className="text-gray-500">Categoría: </span>{CLAIM_CATEGORY_LABELS[claim.category]}</div>
              </div>
              <div><span className="text-gray-500">Descripción:</span><p className="mt-1">{claim.description}</p></div>
              {claim.resolution_summary && <div className="p-3 bg-success/5 border border-success/20 rounded"><span className="text-gray-500">Resolución:</span><p className="mt-1">{claim.resolution_summary}</p></div>}
            </CardContent></Card>
            <WorkEvidencePanel entityType="claim" entityId={claim.id} canUpload={claim.assigned_to === user?.id && ['assigned','in_progress','visited','resolved'].includes(claim.status)} uploadUnavailableMessage={['closed','cancelled'].includes(claim.status) ? 'Este reclamo ya fue cerrado: las fotos quedan como historial.' : claim.assigned_to !== user?.id ? 'Tomá este reclamo para adjuntar fotografías de tu intervención.' : 'La carga de fotos no está disponible en este estado.'} />
          </div>
          <div className="space-y-4 2xl:space-y-6">
            <Card><CardHeader><h3 className="font-semibold">Información</h3></CardHeader><CardContent className="space-y-2 text-sm [overflow-wrap:anywhere]">
              <div><span className="text-gray-500">Cliente: </span>{(claim.client as any)?.name || '-'}</div>
              <div><span className="text-gray-500">Edificio: </span>{(claim.building as any)?.name || '-'}</div>
              <div><span className="text-gray-500">Ascensor: </span>{(claim.elevator as any)?.code || '-'}</div>
              {claim.claimant_name && <div><span className="text-gray-500">Reclamante: </span>{claim.claimant_name}</div>}
              {claim.claimant_phone && <div><span className="text-gray-500">Teléfono: </span>{claim.claimant_phone}</div>}
            </CardContent></Card>
          </div>
        </div>
      </div>

      {showResolveModal && <div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4"><div role="dialog" aria-modal="true" aria-labelledby="resolve-claim-title" className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6">
        <h3 id="resolve-claim-title" className="text-lg font-semibold mb-4">Resolver Reclamo</h3>
        <label htmlFor="claim-resolution" className="mb-1 block text-sm font-medium text-gray-700">Resumen de resolución</label>
        <textarea id="claim-resolution" className="w-full border rounded px-3 py-2 text-sm resize-none disabled:opacity-50" rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} disabled={actionLoading} aria-describedby={error ? 'resolve-claim-error' : undefined} placeholder="Resumen de resolución..." />
        {error && <div id="resolve-claim-error" role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</div>}
        <div className="flex flex-wrap justify-end gap-2 mt-4"><Button variant="outline" className="min-h-11" disabled={actionLoading} onClick={() => setShowResolveModal(false)}>Cancelar</Button><Button className="min-h-11" onClick={() => void handleResolve()} disabled={!resolution.trim() || actionLoading} loading={actionLoading}>Resolver</Button></div>
      </div></div>}
    </DashboardLayout>
  );
}
