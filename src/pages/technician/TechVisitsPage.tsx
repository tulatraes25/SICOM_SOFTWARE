import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { useAuth } from '@/hooks/useAuth';
import type { ElevatorVisitEntry } from '@/types/database';
import { supabase } from '@/config/supabase';
import { AlertCircle, Eye, Clock, RefreshCw } from 'lucide-react';

const STATUS_BADGE: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'info'> = {
  draft: 'default', in_progress: 'info', submitted: 'info', changes_requested: 'warning', approved: 'success', cancelled: 'danger', rectified: 'warning',
};
const STATUS_LABELS: Record<string, string> = {
  draft: 'Borrador', in_progress: 'En curso', submitted: 'Pendiente de revisión', changes_requested: 'Correcciones solicitadas', approved: 'Aprobado', cancelled: 'Anulado', rectified: 'Rectificado',
};

export default function TechVisitsPage() {
  const { user } = useAuth();
  const userId = user?.id;
  const [entries, setEntries] = useState<ElevatorVisitEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEntries = useCallback(async () => {
    if (!userId) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: queryError } = await supabase.from('elevator_visit_entries')
        .select('*, elevator:elevators(code, building:buildings(name)), technician:profiles!elevator_visit_entries_technician_id_fkey(full_name)')
        .eq('technician_id', userId)
        .order('visit_date', { ascending: false })
        .order('entry_number', { ascending: false });
      if (queryError) throw queryError;
      setEntries(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las visitas. Volvé a intentar.');
    } finally { setLoading(false); }
  }, [userId]);

  useEffect(() => { void loadEntries(); }, [loadEntries]);

  const assigned = entries.filter(e => ['submitted', 'draft'].includes(e.status));
  const approved = entries.filter(e => e.status === 'approved');

  return (
    <DashboardLayout role="technician" title="Mis Visitas">
      <div className="space-y-4 2xl:space-y-6">
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center">
            <p className="text-xl 2xl:text-2xl font-bold text-blue-700">{assigned.length}</p>
            <p className="text-xs text-blue-600">Pendientes</p>
          </div>
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-center">
            <p className="text-xl 2xl:text-2xl font-bold text-green-700">{approved.length}</p>
            <p className="text-xs text-green-600">Aprobadas</p>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-center">
            <p className="text-xl 2xl:text-2xl font-bold text-gray-700">{entries.length}</p>
            <p className="text-xs text-gray-600">Total</p>
          </div>
        </div>

        {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          <span className="flex min-w-0 items-center gap-2"><AlertCircle size={18} className="shrink-0" />{error}</span>
          <Button variant="outline" size="sm" className="min-h-11" disabled={loading} onClick={() => void loadEntries()}><RefreshCw size={16} className="mr-2" />Reintentar</Button>
        </div>}

        {loading ? <div role="status" aria-label="Cargando visitas" className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-secondary border-t-transparent rounded-full animate-spin" /></div>
        : entries.length === 0 && !error ? <div className="text-center py-12"><Clock size={48} className="mx-auto text-gray-300 mb-4" /><p className="text-gray-500">No tenés visitas registradas</p></div>
        : entries.length > 0 && <>
          <div className="space-y-3 md:hidden">
            {entries.map((entry) => <Card key={entry.id}><CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="font-mono font-semibold">Visita N.º {entry.entry_number}</span>
                <Badge variant={STATUS_BADGE[entry.status]}>{STATUS_LABELS[entry.status]}</Badge>
              </div>
              <div className="min-w-0">
                <h2 className="break-words font-semibold text-gray-900">{entry.elevator?.building?.name || 'Sin edificio'}</h2>
                <p className="break-words text-sm text-gray-600">Ascensor {entry.elevator?.code || '-'}</p>
                <p className="text-sm text-gray-600">Fecha: {entry.visit_date?.slice(0, 10).split('-').reverse().join('/') || '-'}</p>
              </div>
              <Link to={`/tecnico/visitas/${entry.id}`} aria-label={`Ver visita N.º ${entry.entry_number}`} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2">
                <Eye size={18} />Ver visita
              </Link>
            </CardContent></Card>)}
          </div>
          <Card className="hidden md:block"><CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full"><thead><tr className="border-b border-gray-200 bg-gray-50">
          <th className="text-left px-4 py-3 text-sm font-medium text-gray-600">N.º</th>
          <th className="text-left px-4 py-3 text-sm font-medium text-gray-600">Fecha</th>
          <th className="text-left px-4 py-3 text-sm font-medium text-gray-600">Ascensor</th>
          <th className="text-left px-4 py-3 text-sm font-medium text-gray-600">Edificio</th>
          <th className="text-left px-4 py-3 text-sm font-medium text-gray-600">Estado</th>
          <th className="text-left px-4 py-3 text-sm font-medium text-gray-600"></th>
        </tr></thead><tbody>
          {entries.map((e) => <tr key={e.id} className="border-b border-gray-100 hover:bg-gray-50">
            <td className="px-4 py-3 font-mono font-semibold">N.º {e.entry_number}</td>
            <td className="px-4 py-3 text-sm">{e.visit_date?.slice(0, 10).split('-').reverse().join('/') || '-'}</td>
            <td className="px-4 py-3 text-sm font-mono">{e.elevator?.code || '-'}</td>
            <td className="px-4 py-3 text-sm text-gray-600">{e.elevator?.building?.name || '-'}</td>
            <td className="px-4 py-3"><Badge variant={STATUS_BADGE[e.status]}>{STATUS_LABELS[e.status]}</Badge></td>
            <td className="px-4 py-3"><Link to={`/tecnico/visitas/${e.id}`} aria-label={`Ver visita N.º ${e.entry_number}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm text-primary hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-primary"><Eye size={16} />Ver visita</Link></td>
          </tr>)}
        </tbody></table></div></CardContent></Card></>}
      </div>
    </DashboardLayout>
  );
}
