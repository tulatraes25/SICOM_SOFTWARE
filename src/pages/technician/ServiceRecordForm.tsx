import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getElevatorById } from '@/services/elevators.service';
import { getLocalDateInputValue } from '@/lib/dateUtils';
import { withRequestTimeout } from '@/lib/requestTimeout';
import {
  getServiceRecordById,
  saveServiceRecordDraft,
  submitServiceRecord,
} from '@/services/serviceRecords.service';
import { createAuditLog } from '@/services/audit.service';
import ServiceChecklist, { createDefaultChecklist, ensureLatestChecklistItems } from '@/components/service/ServiceChecklist';
import ServicePhotoUpload from '@/components/service/ServicePhotoUpload';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import { OPERATIONAL_STATUS_LABELS, CONSERVATION_STATUS_LABELS } from '@/types/elevators';
import type { ServiceType } from '@/types/database';
import { SERVICE_TYPE_LABELS } from '@/config/constants';
import type { Elevator } from '@/types/database';
import type { ServicePhoto } from '@/types/database';
import { Building2, Save, Send, Camera, ArrowLeft } from 'lucide-react';

export default function ServiceRecordForm() {
  const navigate = useNavigate();
  const { elevatorId, id: recordId } = useParams<{ elevatorId?: string; id?: string }>();
  const { user } = useAuth();
  const isEditing = !!recordId;
  
  const [elevator, setElevator] = useState<Elevator | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [checklist, setChecklist] = useState(createDefaultChecklist());
  const [photos, setPhotos] = useState<ServicePhoto[]>([]);
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [recordStatus, setRecordStatus] = useState<string>('draft');
  const loadVersion = useRef(0);
  const saveInFlight = useRef<number | null>(null);
  const draftAttemptId = useRef<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  
  const [formData, setFormData] = useState<{
    service_date: string;
    service_type: ServiceType;
    secondary_service_type: ServiceType | null;
    operational_status_at_service: string;
    conservation_status_at_service: string;
    description: string;
    observations: string;
    technical_report: string;
  }>({
    service_date: getLocalDateInputValue(),
    service_type: 'preventivo',
    secondary_service_type: null,
    operational_status_at_service: '',
    conservation_status_at_service: '',
    description: '',
    observations: '',
    technical_report: '',
  });

  const loadData = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setLoadError('');
    setError('');
    setElevator(null);
    saveInFlight.current = null;
    draftAttemptId.current = null;
    setSaving(false);
    try {
      if (recordId) {
        const record = await withRequestTimeout(
          getServiceRecordById(recordId),
          15000,
          'La carga del mantenimiento tardó demasiado. Volvé a intentar.',
        );
        if (!record) throw new Error('Registro no encontrado');
        const elevatorData = await withRequestTimeout(
          getElevatorById(record.elevator_id),
          15000,
          'La carga del ascensor tardó demasiado. Volvé a intentar.',
        );
        if (!elevatorData) throw new Error('Ascensor no encontrado');
        if (version !== loadVersion.current) return;
        setElevator(elevatorData);
        setFormData({
          service_date: record.service_date,
          service_type: record.service_type,
          secondary_service_type: record.secondary_service_type ?? null,
          operational_status_at_service: record.operational_status_at_service || '',
          conservation_status_at_service: record.conservation_status_at_service || '',
          description: record.description || '',
          observations: record.observations || '',
          technical_report: record.technical_report || '',
        });
        setSavedRecordId(record.id);
        setRecordStatus(record.status);

        const checklistItems = (record as any).checklist || [];
        if (checklistItems.length > 0) {
          const savedItems = checklistItems.map((item: any) => ({
            item_name: item.item_name,
            status: item.status,
            notes: item.notes || '',
          }));
          // Solo los borradores editables incorporan el control nuevo.
          // Los registros enviados o aprobados mantienen el checklist original.
          setChecklist(record.status === 'draft'
            ? ensureLatestChecklistItems(savedItems)
            : savedItems);
        } else {
          setChecklist(createDefaultChecklist());
        }
        setPhotos((record as any).photos || []);
      } else if (elevatorId) {
        const data = await withRequestTimeout(
          getElevatorById(elevatorId),
          15000,
          'La carga del ascensor tardó demasiado. Volvé a intentar.',
        );
        if (!data) throw new Error('Ascensor no encontrado');
        if (version !== loadVersion.current) return;
        setElevator(data);
        setSavedRecordId(null);
        setRecordStatus('draft');
        setPhotos([]);
        setChecklist(createDefaultChecklist());
        setFormData({
          service_date: getLocalDateInputValue(),
          service_type: 'preventivo',
          secondary_service_type: null,
          operational_status_at_service: data.operational_status,
          conservation_status_at_service: data.conservation_status,
          description: '',
          observations: '',
          technical_report: '',
        });
      } else {
        throw new Error('No se indicó el ascensor o mantenimiento');
      }
    } catch (err: any) {
      if (version === loadVersion.current) {
        setLoadError(err?.message || 'No se pudo cargar el mantenimiento. Volvé a intentar.');
      }
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [elevatorId, recordId]);

  useEffect(() => {
    void loadData();
    return () => { loadVersion.current += 1; };
  }, [loadData]);

  useEffect(() => {
    // En un formulario largo, el error debe quedar visible también desde el celular.
    if (error) errorRef.current?.focus();
  }, [error]);

  const saveDraft = async (version: number): Promise<string | null> => {
    if (!elevator || !user) {
      if (version === loadVersion.current) {
        setError('No se pudo preparar el guardado. Volvé a cargar el mantenimiento.');
      }
      return null;
    }
    if (version === loadVersion.current) setError('');
    
    try {
      // Retain the UUID if the server committed but its HTTP response was lost.
      // A retry saves that same draft instead of inserting another maintenance.
      const currentRecordId = savedRecordId || draftAttemptId.current || crypto.randomUUID();
      if (!savedRecordId) draftAttemptId.current = currentRecordId;
      const record = await saveServiceRecordDraft(currentRecordId, elevator.id, formData, checklist);
      if (version === loadVersion.current) {
        setSavedRecordId(record.id);
        setRecordStatus(record.status);
      }

      // Audit transport failure must not report a committed save as unsuccessful.
      void createAuditLog({
        action: savedRecordId ? 'update' : 'create',
        entity_type: 'service_record',
        entity_id: record.id,
        new_data: formData,
      }).catch(() => {});

      return record.id;
    } catch (err: any) {
      if (version === loadVersion.current) setError(err?.message || 'Error al guardar');
      return null;
    }
  };

  const handleSaveDraft = async () => {
    if (saveInFlight.current !== null || loading || loadError) return;
    const version = loadVersion.current;
    saveInFlight.current = version;
    setSaving(true);
    try {
      const id = await saveDraft(version);
      if (id && version === loadVersion.current) navigate('/tecnico');
    } finally {
      if (saveInFlight.current === version) saveInFlight.current = null;
      if (version === loadVersion.current) setSaving(false);
    }
  };

  const handleSaveForPhotos = async () => {
    if (saveInFlight.current !== null || loading || loadError) return;
    const version = loadVersion.current;
    saveInFlight.current = version;
    setSaving(true);
    try {
      const id = await saveDraft(version);
      if (id && version === loadVersion.current && !recordId) {
        navigate(`/tecnico/mantenimientos/${id}/editar`, { replace: true });
      }
    } finally {
      if (saveInFlight.current === version) saveInFlight.current = null;
      if (version === loadVersion.current) setSaving(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (saveInFlight.current !== null || loading || loadError) return;
    if (!savedRecordId) {
      setError('Primero debe guardar el registro');
      return;
    }
    if (!confirm('¿Enviar este registro a revisión del supervisor?')) return;

    const version = loadVersion.current;
    saveInFlight.current = version;
    setSaving(true);
    setError('');

    try {
      const id = await saveDraft(version);
      if (!id) return;
      await submitServiceRecord(id);
      void createAuditLog({
        action: 'submit',
        entity_type: 'service_record',
        entity_id: id,
      }).catch(() => {});
      if (version === loadVersion.current) navigate('/tecnico');
    } catch (err: any) {
      if (version === loadVersion.current) setError(err?.message || 'Error al enviar a revisión');
    } finally {
      if (saveInFlight.current === version) saveInFlight.current = null;
      if (version === loadVersion.current) setSaving(false);
    }
  };

  return (
    <DashboardLayout role="technician" title={isEditing ? 'Editar Mantenimiento' : 'Cargar Mantenimiento'}>
      <div className="space-y-4 2xl:space-y-6 max-w-3xl mx-auto">
        <Button
          variant="ghost"
          className="hidden lg:inline-flex"
          disabled={saving}
          onClick={() => navigate(recordId ? `/tecnico/mantenimientos/${recordId}` : '/tecnico/ascensores')}
        >
          <ArrowLeft size={18} className="mr-2" />
          {isEditing ? 'Volver al mantenimiento' : 'Volver a buscar ascensores'}
        </Button>
        {loading ? (
          <p role="status" className="py-8 text-center text-gray-600">Cargando mantenimiento...</p>
        ) : loadError ? (
          <div role="alert" className="space-y-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-danger">
            <p>{loadError}</p>
            <Button variant="outline" onClick={() => void loadData()}>Reintentar</Button>
          </div>
        ) : (
        <>
        {/* Elevator info */}
        {elevator && (
          <Card>
            <CardContent>
              <div className="flex items-center gap-3">
                <Building2 size={24} className="text-primary" />
                <div>
                  <h2 className="font-mono font-bold text-xl">{elevator.code}</h2>
                  <p className="text-sm text-gray-600">
                    {elevator.building?.name} - {elevator.building?.address}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {error && (
          <div ref={errorRef} role="alert" tabIndex={-1} className="p-3 bg-danger/10 border border-danger/30 rounded-lg text-danger text-sm">
            {error}
          </div>
        )}

        <fieldset disabled={saving} className="min-w-0 space-y-4 2xl:space-y-6">
        <legend className="sr-only">Datos del mantenimiento</legend>
        {/* Form */}
        <Card>
          <CardContent>
            <h3 className="font-semibold text-gray-900 mb-4">Datos del Servicio</h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Input
                label="Fecha del servicio"
                type="date"
                value={formData.service_date}
                onChange={(e) => setFormData({ ...formData, service_date: e.target.value })}
              />
              
              <Select
                label="Tipo de servicio"
                value={formData.service_type}
                onChange={(e) => {
                  const selected = e.target.value as ServiceType;
                  // Swap if the second type becomes primary, keeping both selections.
                  setFormData(previous => ({
                    ...previous,
                    service_type: selected,
                    secondary_service_type: previous.secondary_service_type === selected
                      ? previous.service_type : previous.secondary_service_type,
                  }));
                }}
                options={Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
              />
              <Select
                label="Segundo tipo (opcional)"
                value={formData.secondary_service_type ?? ''}
                onChange={(e) => {
                  const selected = e.target.value as ServiceType | '';
                  setFormData(previous => ({ ...previous, secondary_service_type: selected || null }));
                }}
                options={[
                  { value: '', label: 'Sin segundo tipo' },
                  ...Object.entries(SERVICE_TYPE_LABELS)
                    .filter(([value]) => value !== formData.service_type)
                    .map(([value, label]) => ({ value, label })),
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
              <Select
                label="Estado operativo resultante"
                value={formData.operational_status_at_service}
                onChange={(e) => setFormData({ ...formData, operational_status_at_service: e.target.value })}
                options={Object.entries(OPERATIONAL_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
              />
              
              <Select
                label="Estado de conservación resultante"
                value={formData.conservation_status_at_service}
                onChange={(e) => setFormData({ ...formData, conservation_status_at_service: e.target.value })}
                options={Object.entries(CONSERVATION_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
              />
            </div>
          </CardContent>
        </Card>

        {/* Checklist */}
        <Card>
          <CardContent>
            <ServiceChecklist items={checklist} onChange={setChecklist} />
          </CardContent>
        </Card>

        {/* Description */}
        <Card>
          <CardContent>
            <h3 className="font-semibold text-gray-900 mb-4">Descripción del Trabajo</h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Descripción general</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describa los trabajos realizados..."
                  className="w-full border border-gray-300 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  rows={3}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones</label>
                <textarea
                  value={formData.observations}
                  onChange={(e) => setFormData({ ...formData, observations: e.target.value })}
                  placeholder="Observaciones adicionales..."
                  className="w-full border border-gray-300 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  rows={2}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mini informe técnico</label>
                <textarea
                  value={formData.technical_report}
                  onChange={(e) => setFormData({ ...formData, technical_report: e.target.value })}
                  placeholder="Resumen técnico del mantenimiento..."
                  className="w-full border border-gray-300 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  rows={4}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Photos - siempre visible */}
        <Card>
          <CardContent>
            <div className="flex items-center gap-2 mb-4">
              <Camera size={18} className="text-primary" />
              <h3 className="font-semibold text-gray-900">Fotografías del Mantenimiento</h3>
            </div>
            
            {savedRecordId ? (
              <ServicePhotoUpload
                serviceRecordId={savedRecordId}
                serviceStatus={recordStatus}
                photos={photos}
                onPhotosChange={setPhotos}
              />
            ) : (
              <div className="text-center py-4">
                <p className="text-gray-500 text-sm mb-3">
                  Para agregar fotos, primero debe guardar el borrador.
                </p>
                <Button 
                  onClick={handleSaveForPhotos} 
                  loading={saving}
                  size="sm"
                >
                  <Camera size={14} className="mr-1" /> Guardar y agregar fotos
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row justify-end gap-3 pb-6">
          <Button
            variant="outline"
            onClick={() => navigate('/tecnico')}
          >
            Cancelar
          </Button>
          <Button
            variant="secondary"
            onClick={handleSaveDraft}
            loading={saving}
          >
            <Save size={16} className="mr-2" />
            Guardar Borrador
          </Button>
          {savedRecordId && (
            <Button
              onClick={handleSubmitForReview}
              loading={saving}
            >
              <Send size={16} className="mr-2" />
              Enviar a Revisión
            </Button>
          )}
        </div>
        </fieldset>
        </>
        )}
      </div>
    </DashboardLayout>
  );
}
