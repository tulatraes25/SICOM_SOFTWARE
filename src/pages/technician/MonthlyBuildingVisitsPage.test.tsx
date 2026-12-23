import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import MonthlyBuildingVisitsPage from './MonthlyBuildingVisitsPage';

const mocks = vi.hoisted(() => ({
  load: vi.fn(), save: vi.fn(), history: vi.fn(),
}));
vi.mock('@/services/monthlyBuildingVisits.service', () => ({
  getMonthlyVisitDashboard: (...args: unknown[]) => mocks.load(...args),
  saveMonthlyVisit: (...args: unknown[]) => mocks.save(...args),
  getMonthlyVisitEvents: (...args: unknown[]) => mocks.history(...args),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'tech-1' } }) }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

const demo = {
  buildings: [
    { id: 'b1', name: 'Natania', address: 'Francia 845', locality: 'Comodoro Rivadavia' },
    { id: 'b2', name: 'Las Torres', address: 'Mitre 1', locality: 'Comodoro Rivadavia' },
  ],
  staff: [
    { id: 'tech-1', full_name: 'Técnico Uno', role: 'technician', active: true, is_active: true },
    { id: 'admin-1', full_name: 'Administrador', role: 'admin', active: true, is_active: true },
  ],
  technicians: [
    { id: 'tech-1', full_name: 'Técnico Uno', role: 'technician', active: true, is_active: true },
  ],
  visits: [],
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.load.mockResolvedValue(demo);
  mocks.save.mockImplementation(async input => ({
    id: 'saved-slot', building_id: input.building_id, visit_year: input.year,
    visit_month: input.month, visit_number: input.number, completed: input.completed,
    visit_date: input.completed ? input.visit_date : null, technician_id: input.completed ? input.technician_id : null,
    notes: input.notes, created_by: input.actor_id, updated_by: input.actor_id,
    updated_at: '2025-10-08T15:00:00Z', row_version: 1,
  }));
  mocks.history.mockResolvedValue([]);
});
afterEach(cleanup);

describe('Control mensual compartido por edificio', () => {
  it('muestra dos casillas por edificio y permite buscar por nombre', async () => {
    render(<MonthlyBuildingVisitsPage />);
    expect(await screen.findByText('Natania')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Editar' })).toHaveLength(4);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar edificio' }), { target: { value: 'natania' } });
    expect(screen.getAllByRole('button', { name: 'Editar' })).toHaveLength(2);
    expect(screen.queryByText('Las Torres')).not.toBeInTheDocument();
  });

  it('registra fecha y técnico sin marcar automáticamente una segunda visita', async () => {
    render(<MonthlyBuildingVisitsPage />);
    await screen.findByText('Natania');
    fireEvent.change(screen.getByLabelText('Mes de la planilla'), { target: { value: '2025-10' } });
    await waitFor(() => expect(mocks.load).toHaveBeenCalledWith(2025, 10));
    await screen.findByText('Natania');
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]!);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Visita realizada' }));
    fireEvent.change(screen.getByLabelText('Fecha de la visita'), { target: { value: '2025-10-05' } });
    fireEvent.change(screen.getByLabelText('Técnico que realizó la visita'), { target: { value: 'tech-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar visita' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({
      building_id: 'b1', year: 2025, month: 10, number: 1, completed: true,
      visit_date: '2025-10-05', technician_id: 'tech-1', actor_id: 'tech-1',
    })));
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/guardada correctamente/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.load).toHaveBeenCalledTimes(2);
  });

  it('muestra una segunda visita registrada y quién la editó', async () => {
    mocks.load.mockResolvedValue({
      ...demo,
      visits: [{
        id: 'slot-2', building_id: 'b1', visit_year: 2025, visit_month: 10,
        visit_number: 2, completed: true, visit_date: '2025-10-08',
        technician_id: 'tech-1', updated_by: 'admin-1', created_by: 'admin-1',
        notes: '', updated_at: '2025-10-08T15:00:00Z', row_version: 1,
      }],
    });
    render(<MonthlyBuildingVisitsPage />);
    await screen.findByText('Natania');
    expect(screen.getByText(/Realizada el/)).toHaveTextContent('8/10/2025');
    expect(screen.getByText(/Última edición:/)).toHaveTextContent('Administrador');
    expect(screen.getAllByText('Sin visita registrada')).toHaveLength(3);
  });


  it('permite recuperar una carga fallida y reintentar un guardado sin perder los datos', async () => {
    mocks.load.mockRejectedValueOnce(new Error('Sin conexión al cargar'));
    render(<MonthlyBuildingVisitsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión al cargar');
    expect(screen.queryByText('No hay edificios para estos filtros.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    await screen.findByText('Natania');
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]!);
    fireEvent.change(screen.getByLabelText('Observaciones de la visita'), { target: { value: 'Conservar observación' } });
    mocks.save.mockRejectedValueOnce(new Error('Sin conexión al guardar'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar visita' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión al guardar');
    expect(screen.getByLabelText('Observaciones de la visita')).toHaveValue('Conservar observación');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar visita' }));
    expect(await screen.findByText(/guardada correctamente/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ notes: 'Conservar observación' }));
  });

  it('presenta el conflicto de edición simultánea y no afirma que guardó', async () => {
    mocks.save.mockRejectedValue(new Error('Otro usuario modificó esta visita. Actualizá la planilla antes de guardar.'));
    render(<MonthlyBuildingVisitsPage />);
    await screen.findByText('Natania');
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar visita' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Otro usuario modificó/);
    expect(screen.getByRole('dialog', { name: 'Editar visita mensual' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Editar visita mensual' })).toBeInTheDocument();
  });
});
