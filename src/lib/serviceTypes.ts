import { SERVICE_TYPE_LABELS } from '@/config/constants';

export function formatServiceTypes(record: {
  service_type?: string | null;
  secondary_service_type?: string | null;
}, aliases: Record<string, string> = {}): string {
  // Read-only portal responses keep their original text field for compatibility.
  const types = [...(record.service_type || '').split(' + '), record.secondary_service_type];
  return [...new Set(types)].filter((value): value is string => !!value)
    .map(value => SERVICE_TYPE_LABELS[value] || aliases[value] || value)
    .join(' + ') || '—';
}
