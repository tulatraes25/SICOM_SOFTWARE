import { formatServiceTypes } from '@/lib/serviceTypes';
import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { listMyServiceRecords } from '@/services/serviceRecords.service';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent } from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import { SERVICE_STATUS_LABELS } from '@/config/constants';
import { Search, FileText, Clock, CheckCircle, Plus, CalendarDays, ArrowRight, RefreshCcw } from 'lucide-react';
import { formatDateOnlyEsAR } from '@/lib/dateUtils';
import type { ServiceRecord } from '@/types/database';

type RecordFilter = 'all' | 'draft' | 'in_review' | 'approved';

const STATUS_BADGE_VARIANT: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'info'> = {
  draft: 'default',
  submitted: 'info',
  in_review: 'warning',
  approved: 'success',
  rejected: 'danger',
};

const FILTER_HEADINGS: Record<RecordFilter, string> = {
  all: 'Mis Mantenimientos Recientes',
  draft: 'Todos mis borradores',
  in_review: 'Mantenimientos enviados a revisión',
  approved: 'Mantenimientos aprobados',
};

function matchesFilter(record: ServiceRecord, filter: RecordFilter): boolean {
  if (filter === 'draft') return record.status === 'draft';
  if (filter === 'in_review') return record.status === 'submitted' || record.status === 'in_review';
  if (filter === 'approved') return record.status === 'approved';
  return true;
}

function getElevator(record: ServiceRecord): { code?: string; building?: { name?: string } } | null {
  return record.elevator as { code?: string; building?: { name?: string } } | null;
}

export default function TechDashboard() {
  const { user } = useAuth();
  const [records, setRecords] = useState<ServiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeFilter, setActiveFilter] = useState<RecordFilter>('all');

  const loadRecords = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const data = await listMyServiceRecords(user.id);
      setRecords(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'No pudimos obtener tus mantenimientos.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadRecords(); }, [loadRecords]);

  const drafts = records.filter(record => record.status === 'draft');
  const submitted = records.filter(record => record.status === 'submitted' || record.status === 'in_review');
  const completed = records.filter(record => record.status === 'approved');
  const filteredRecords = activeFilter === 'all'
    ? records.slice(0, 10)
    : records.filter(record => matchesFilter(record, activeFilter));

  const stats = [
    { label: 'Borradores', value: drafts.length, icon: FileText, color: 'text-gray-600', filter: 'draft' as const },
    { label: 'En Revisión', value: submitted.length, icon: Clock, color: 'text-warning', filter: 'in_review' as const },
    { label: 'Aprobados', value: completed.length, icon: CheckCircle, color: 'text-success', filter: 'approved' as const },
  ];

  return (
    <DashboardLayout role="technician" title="Panel del Técnico">
      <div className="space-y-4 2xl:space-y-6">
        <div className="space-y-2">
          <Link to="/tecnico/ascensores" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-primary">
            <Search size={16} className="mr-2 shrink-0" />
            Buscar ascensor por edificio
          </Link>
          <p className="text-sm text-gray-600">Buscá el edificio o el código del ascensor para cargar un mantenimiento.</p>
          <Link to="/tecnico/control-mensual" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary px-4 py-2 font-semibold text-primary hover:bg-primary/5">
            <CalendarDays size={18} /> Control mensual de edificios
          </Link>
          <div>
            <Link to="/tecnico/reclamos/nuevo" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 font-semibold text-white">
              <Plus size={18} /> Nuevo reclamo
            </Link>
          </div>
        </div>

        {loadError && (
          <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            No pudimos actualizar tus mantenimientos: {loadError}
            <button type="button" onClick={() => void loadRecords()} className="ml-3 inline-flex items-center gap-1 font-semibold underline">
              <RefreshCcw size={14} /> Reintentar
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 2xl:gap-4" aria-label="Filtros de mantenimientos">
          {stats.map(stat => {
            const Icon = stat.icon;
            return (
              <button
                key={stat.label}
                type="button"
                aria-label={`Filtrar por ${stat.label}: ${stat.value}`}
                aria-pressed={activeFilter === stat.filter}
                onClick={() => setActiveFilter(stat.filter)}
                className={`w-full rounded-xl text-left transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${activeFilter === stat.filter ? 'ring-2 ring-primary' : 'hover:ring-2 hover:ring-primary/30'}`}
              >
                <Card>
                  <CardContent>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-gray-600">{stat.label}</p>
                        <p className="text-2xl 2xl:text-3xl font-bold text-gray-900">{stat.value}</p>
                        <p className="mt-1 text-xs text-primary">Ver mantenimientos</p>
                      </div>
                      <div className={`p-3 rounded-lg bg-gray-100 ${stat.color}`}>
                        <Icon size={24} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </button>
            );
          })}
        </div>

        {!loading && !loadError && activeFilter === 'all' && drafts.length > 0 && (
          <Card>
            <CardContent>
              <h3 className="mb-1 font-semibold text-gray-900">Mis borradores pendientes ({drafts.length})</h3>
              <p className="mb-3 text-sm text-gray-600">Estos mantenimientos están guardados y todavía no se enviaron a revisión. Podés retomarlos desde el celular.</p>
              <div className="space-y-2">
                {drafts.map(record => {
                  const elevator = getElevator(record);
                  return (
                    <Link
                      key={record.id}
                      to={`/tecnico/mantenimientos/${record.id}`}
                      aria-label={`Continuar borrador ${elevator?.code || 'de mantenimiento'}`}
                      className="flex min-h-14 items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 transition-colors hover:bg-primary/10"
                    >
                      <div>
                        <p className="font-semibold text-gray-900">{elevator?.building?.name || 'Edificio sin nombre'}</p>
                        <p className="text-sm text-gray-700">{elevator?.code || 'Ascensor'} · {formatDateOnlyEsAR(record.service_date)}</p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary">
                        Continuar <ArrowRight size={17} />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-gray-900">{FILTER_HEADINGS[activeFilter]}</h3>
              {activeFilter !== 'all' && (
                <button type="button" onClick={() => setActiveFilter('all')} className="text-sm font-semibold text-primary underline">
                  Ver recientes
                </button>
              )}
            </div>

            {loading ? (
              <div className="py-4 text-center" role="status">
                <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                <p className="mt-2 text-sm text-gray-500">Cargando mantenimientos...</p>
              </div>
            ) : loadError ? (
              <p className="py-6 text-center text-gray-600">No se pudo cargar el listado. Usá «Reintentar».</p>
            ) : filteredRecords.length === 0 ? (
              <div className="py-8 text-center">
                <FileText size={48} className="mx-auto mb-4 text-gray-300" />
                <p className="text-gray-500">{activeFilter === 'all' ? 'No hay mantenimientos registrados' : 'No tenés mantenimientos en este estado.'}</p>
                {activeFilter === 'all' && (
                  <Link to="/tecnico/ascensores" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-primary">
                    <Plus size={16} className="mr-2 shrink-0" />
                    Cargar Primer Mantenimiento
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRecords.map(record => {
                  const elevator = getElevator(record);
                  return (
                    <Link
                      key={record.id}
                      to={`/tecnico/mantenimientos/${record.id}`}
                      className="block rounded-lg bg-gray-50 p-3 transition-colors hover:bg-gray-100"
                      aria-label={`${record.status === 'draft' ? 'Abrir borrador' : 'Ver mantenimiento'} ${elevator?.code || record.id}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          {elevator?.building?.name && <p className="font-medium text-gray-900">{elevator.building.name}</p>}
                          <p className="font-mono font-medium">{elevator?.code || '-'}</p>
                          <p className="text-sm text-gray-600">{formatDateOnlyEsAR(record.service_date)} - {formatServiceTypes(record)}</p>
                          {record.status === 'draft' && <p className="mt-1 text-sm font-semibold text-primary">Continuar borrador</p>}
                        </div>
                        <Badge variant={STATUS_BADGE_VARIANT[record.status] || 'default'}>
                          {SERVICE_STATUS_LABELS[record.status] || record.status}
                        </Badge>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
