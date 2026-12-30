// A fixed section for the editable draft, independent of elevator technology and AI availability.
export const MONTHLY_TASKS = 'Se efectuó la visita mensual correspondiente, durante la cual se controlaron los sistemas de seguridad, los componentes de cabina y la alarma de emergencia. También se verificó el correcto arranque, frenado y nivelación, la apertura y el cierre de puertas, y el estado de la señalización de cabina y palier.';

type ServiceTypes = { service_type: string; secondary_service_type?: string | null };
type Visit = ServiceTypes & {
  service_date: string;
  observations?: string | null;
  description?: string | null;
  technical_report?: string | null;
  operational_status_at_service?: string | null;
  conservation_status_at_service?: string | null;
  technician?: { full_name?: string } | null;
  elevator?: {
    code?: string;
    manufacturer?: string;
    model?: string;
    elevator_type?: string;
    building?: { name?: string; address?: string; locality?: string; client?: { name?: string } | null } | null;
  } | null;
};
type Check = { item_name: string; status: string; notes?: string | null };

export function isPreventive(record: ServiceTypes): boolean {
  return record.service_type === 'preventivo' || record.secondary_service_type === 'preventivo';
}

const labels: Record<string, string> = {
  hidraulico: 'Hidráulico', traccion: 'Tracción', electrico: 'Eléctrico',
  inspeccion: 'Inspección', instalacion: 'Instalación',
  fuera_de_servicio_por_reparacion: 'Fuera de servicio por reparación',
  requiere_reparacion: 'Requiere reparación', pendiente_de_verificacion: 'Pendiente de verificación',
  ok: 'Conforme', needs_attention: 'Observado', failed: 'Requiere intervención', na: 'No aplica',
};

function label(value?: string | null) {
  if (!value) return 'No informado';
  return labels[value] || value[0].toUpperCase() + value.slice(1).replaceAll('_', ' ');
}

export function preventiveReport(record: Visit, checklist: Check[]): string {
  const elevator = record.elevator;
  const building = elevator?.building;
  const location = [building?.name, building?.address, building?.locality].filter(Boolean).join(', ');
  const types = [record.service_type, record.secondary_service_type].filter(Boolean).map(label);
  const checks = checklist.map(item =>
    `- ${item.item_name}: ${label(item.status)}${item.notes?.trim() ? ' (' + item.notes.trim() + ')' : ''}`
  );
  const notes = [...new Set([record.observations, record.description, record.technical_report]
    .map(text => text?.trim()).filter(text => text && text !== MONTHLY_TASKS))];
  const issues = checklist.some(item => item.status === 'failed' || item.status === 'needs_attention');

  return [
    'INFORME TÉCNICO DE MANTENIMIENTO',
    [
      'Código del ascensor: ' + (elevator?.code || 'No informado'),
      'Fabricante: ' + (elevator?.manufacturer || 'No informado'),
      ...(elevator?.model ? ['Modelo: ' + elevator.model] : []),
      'Tipo: ' + label(elevator?.elevator_type),
      'Ubicación: ' + (location || 'No informada'),
      'Cliente: ' + (building?.client?.name || 'No informado'),
      'Fecha de servicio: ' + record.service_date,
      'Técnico responsable: ' + (record.technician?.full_name || 'No informado'),
      'Tipo de servicio: ' + types.join(' + '),
    ].join('\n'),
    'TAREAS REALIZADAS',
    MONTHLY_TASKS,
    'VERIFICACIONES EFECTUADAS (checklist)',
    checks.join('\n') || 'Sin verificaciones registradas.',
    'OBSERVACIONES',
    notes.join('\n') || (issues ? 'Ver los ítems observados en el checklist.' : 'No se registraron observaciones durante el mantenimiento.'),
    'CONCLUSIÓN TÉCNICA',
    [
      'Estado operativo informado: ' + label(record.operational_status_at_service) + '.',
      'Estado de conservación informado: ' + label(record.conservation_status_at_service) + '.',
      ...(issues ? ['El checklist registra puntos que requieren atención.'] : []),
    ].join(' '),
  ].join('\n\n');
}
