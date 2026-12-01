import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { searchElevatorsForTechnician } from '@/services/serviceRecords.service';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { OPERATIONAL_STATUS_LABELS, STATUS_COLORS } from '@/types/elevators';
import { Search, Plus, Building2, MapPin } from 'lucide-react';

export default function TechnicianElevatorSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setSearched(true);
    setError('');
    setResults([]);
    try {
      const data = await searchElevatorsForTechnician(query.trim());
      setResults(data);
    } catch (err: any) {
      console.error('Error:', err);
      setError(err?.message || 'Error al buscar ascensores');
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout role="technician" title="Buscar Ascensor">
      <div className="space-y-4 2xl:space-y-6">
        {/* Search */}
        <Card>
          <CardContent>
            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1 min-w-0">
                <label htmlFor="technician-elevator-search" className="block text-sm font-medium text-gray-700 mb-2">
                  Nombre del edificio o código del ascensor
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    id="technician-elevator-search"
                    type="text"
                    aria-describedby="technician-elevator-search-help"
                    placeholder="Ej.: Edificio Central o ASC-001"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                </div>
              </div>
              <Button type="submit" loading={loading} className="sm:mb-0.5">
                Buscar
              </Button>
            </form>
            <p id="technician-elevator-search-help" className="text-sm text-gray-500 mt-3">
              También podés buscar por dirección o localidad. Elegí el ascensor para cargar el mantenimiento.
            </p>
          </CardContent>
        </Card>

        {/* Error */}
        {error && (
          <div className="p-3 bg-danger/10 border border-danger/30 rounded-lg text-danger text-sm">
            {error}
          </div>
        )}

        {/* Results */}
        {loading ? (
          <div className="text-center py-8">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-gray-500">Buscando...</p>
          </div>
        ) : !error && searched && results.length === 0 ? (
          <Card>
            <CardContent>
              <div className="text-center py-8">
                <Building2 size={48} className="mx-auto text-gray-300 mb-4" />
                <p className="text-gray-500">No se encontraron ascensores</p>
              </div>
            </CardContent>
          </Card>
        ) : results.length > 0 ? (
          <div className="space-y-3">
            {results.map((elevator) => (
              <Card key={elevator.id}>
                <CardContent>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex-1">
                      <h3 className="font-bold text-lg text-gray-900 mb-1">
                        {elevator.building?.name || elevator.code}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 mb-2">
                        {elevator.building?.name && <span className="font-mono font-medium">{elevator.code}</span>}
                        <Badge className={STATUS_COLORS[elevator.operational_status] || ''}>
                          {OPERATIONAL_STATUS_LABELS[elevator.operational_status as keyof typeof OPERATIONAL_STATUS_LABELS] || elevator.operational_status}
                        </Badge>
                      </div>

                      {(elevator.building?.address || elevator.building?.locality) && (
                        <div className="flex items-start gap-2 text-sm text-gray-600">
                          <MapPin size={14} className="shrink-0 mt-0.5" />
                          <div>
                            {elevator.building.address && <p>{elevator.building.address}</p>}
                            {elevator.building.locality && <p className="text-gray-500">{elevator.building.locality}</p>}
                          </div>
                        </div>
                      )}
                    </div>
                    
                    <Button
                      onClick={() => navigate(`/tecnico/ascensores/${elevator.id}/mantenimiento/nuevo`)}
                    >
                      <Plus size={16} className="mr-2" />
                      Cargar Mantenimiento
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}
      </div>
    </DashboardLayout>
  );
}
