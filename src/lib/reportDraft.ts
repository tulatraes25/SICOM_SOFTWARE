import { MONTHLY_TASKS, isPreventive } from '../../supabase/functions/generate-report/preventive';
import type { ServiceRecord } from '@/types/database';

export { isPreventive };

export function savedReport(record: ServiceRecord | null) {
  return record?.final_report_text?.trim() ? record.final_report_text : record?.ai_report_draft || '';
}

export function confirmReportGeneration(record: ServiceRecord, currentText: string) {
  const replacement = currentText.trim() ? 'Se reemplazará el texto actual del informe.\n\n' : '';
  if (!isPreventive(record)) return !replacement || window.confirm(replacement + '¿Continuar?');
  return window.confirm(replacement + MONTHLY_TASKS +
    '\n\n¿Confirmás que estos controles corresponden a la visita? Si alguno no se realizó o el resultado fue distinto, cancelá y redactá el informe manualmente.');
}
