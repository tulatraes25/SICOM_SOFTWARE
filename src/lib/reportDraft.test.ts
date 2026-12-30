import { describe, expect, it } from 'vitest';
import { isPreventive, preventiveReport } from '../../supabase/functions/generate-report/preventive';

const expected = 'Se efectuó la visita mensual correspondiente, durante la cual se controlaron los sistemas de seguridad, los componentes de cabina y la alarma de emergencia. También se verificó el correcto arranque, frenado y nivelación, la apertura y el cierre de puertas, y el estado de la señalización de cabina y palier.';
const visit = { service_date: '2026-12-28', service_type: 'preventivo' };

describe('Informe técnico individual de la visita mensual', () => {
  it.each(['hidraulico', 'traccion', 'electrico', 'otro', undefined])('usa la misma sección para %s', elevator_type => {
    const report = preventiveReport({ ...visit, elevator: { elevator_type }, description: expected }, []);
    expect(report.split('TAREAS REALIZADAS\n\n')[1].split('\n\nVERIFICACIONES EFECTUADAS')[0]).toBe(expected);
    expect(report.split(expected)).toHaveLength(2);
    expect(report).toContain('Fecha de servicio: 2026-12-28');
    expect(report).not.toMatch(/aceite|lubricación|satisfactoriamente|undefined|null/i);
    expect(report).toContain('Sin verificaciones registradas.');
  });

  it.each([['preventivo', 'correctivo'], ['correctivo', 'preventivo']])('conserva ambos trabajos, notas y fallas para %s + %s', (service_type, secondary_service_type) => {
    const service = { ...visit, service_type, secondary_service_type, observations: 'Revisar en enero',
      description: 'Se reemplazó pulsador', technical_report: 'Falta repuesto', operational_status_at_service: 'no_operativo' };
    expect(isPreventive(service)).toBe(true);
    const report = preventiveReport(service, [
      { item_name: 'Comando', status: 'failed', notes: 'Falla intermitente' },
      { item_name: 'Cabina', status: 'needs_attention' },
      { item_name: 'Motor', status: 'ok' },
      { item_name: 'Hidráulico', status: 'na' },
    ]);
    for (const value of [expected, 'Revisar en enero', 'Se reemplazó pulsador', 'Falta repuesto', 'No operativo',
      'Comando: Requiere intervención (Falla intermitente)', 'Cabina: Observado', 'Motor: Conforme', 'Hidráulico: No aplica']) {
      expect(report).toContain(value);
    }
    expect(report).toMatch(/Preventivo \+ Correctivo|Correctivo \+ Preventivo/);
    expect(report).not.toContain('No se registraron observaciones');
  });

  it('excluye los servicios que no son preventivos', () => {
    expect(isPreventive(visit)).toBe(true);
    for (const service_type of ['correctivo', 'emergencia', 'inspeccion', 'instalacion', 'otro']) {
      expect(isPreventive({ service_type, secondary_service_type: 'otro' })).toBe(false);
    }
  });
});
