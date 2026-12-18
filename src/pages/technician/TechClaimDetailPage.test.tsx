import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TechClaimDetailPage from './TechClaimDetailPage';

const { mockGetClaim, mockResolveClaim, mockStartWork, mockTakeOpenClaim } = vi.hoisted(() => ({
  mockGetClaim: vi.fn(),
  mockResolveClaim: vi.fn(),
  mockStartWork: vi.fn(),
  mockTakeOpenClaim: vi.fn(),
}));

vi.mock('react-router-dom', async () => ({
  ...await vi.importActual('react-router-dom'),
  useParams: () => ({ id: 'claim-demo' }),
}));
vi.mock('@/services/claims.service', () => ({
  getClaim: (...args: unknown[]) => mockGetClaim(...args),
  resolveClaim: (...args: unknown[]) => mockResolveClaim(...args),
  startWork: (...args: unknown[]) => mockStartWork(...args),
  takeOpenClaim: (...args: unknown[]) => mockTakeOpenClaim(...args),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'technician-demo' } }) }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/components/work/WorkEvidencePanel', () => ({ default: () => <div>Fotografías del reclamo</div> }));

function makeClaim(overrides: Record<string, unknown> = {}) {
  return {
    id: 'claim-demo', status: 'in_progress', assigned_to: 'technician-demo',
    subject: 'Revisión de puerta', description: 'Verificar el cierre de la puerta.',
    priority: 'normal', claim_date: '2026-12-18', channel: 'phone', category: 'door_problem',
    building: { name: 'Edificio de prueba' }, elevator: { code: 'ASC-DEMO' },
    service_case: { case_number: 8, numbering_mode: 'production' },
    ...overrides,
  };
}

async function openResolveModal() {
  render(<MemoryRouter><TechClaimDetailPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Resolver' }));
  return screen.getByRole('dialog', { name: 'Resolver Reclamo' });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetClaim.mockResolvedValue(makeClaim());
  mockResolveClaim.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('TechClaimDetailPage — resolución', () => {
  it('conserva el texto y el modal si falla la resolución y muestra el error dentro del diálogo', async () => {
    mockResolveClaim.mockRejectedValue(new Error('No se pudo guardar la resolución'));
    const dialog = await openResolveModal();
    fireEvent.change(within(dialog).getByLabelText('Resumen de resolución'), { target: { value: 'Se ajustó el cierre de la puerta.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Resolver' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No se pudo guardar la resolución');
    expect(screen.getByRole('dialog', { name: 'Resolver Reclamo' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Resumen de resolución')).toHaveValue('Se ajustó el cierre de la puerta.');
    expect(within(dialog).getByRole('button', { name: 'Resolver' })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeEnabled();
    expect(mockGetClaim).toHaveBeenCalledOnce();
  });

  it('permite reintentar el mismo texto y sólo cierra cuando la resolución se guardó', async () => {
    mockResolveClaim.mockRejectedValueOnce(new Error('Sin conexión'));
    const dialog = await openResolveModal();
    const text = 'Se ajustó el cierre de la puerta.';
    fireEvent.change(within(dialog).getByLabelText('Resumen de resolución'), { target: { value: text } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Resolver' }));
    await within(dialog).findByRole('alert');

    mockGetClaim.mockResolvedValue(makeClaim({ status: 'resolved', resolution_summary: text }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Resolver' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mockResolveClaim).toHaveBeenNthCalledWith(1, 'claim-demo', text);
    expect(mockResolveClaim).toHaveBeenNthCalledWith(2, 'claim-demo', text);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('bloquea cambios y cancelación durante el envío y evita enviar dos veces', async () => {
    let finish!: () => void;
    mockResolveClaim.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const dialog = await openResolveModal();
    const field = within(dialog).getByLabelText('Resumen de resolución');
    fireEvent.change(field, { target: { value: 'Verificación completada.' } });
    const submit = within(dialog).getByRole('button', { name: 'Resolver' });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(mockResolveClaim).toHaveBeenCalledOnce();
    expect(field).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(submit).toBeDisabled();
    await act(async () => { finish(); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('no envía una resolución vacía', async () => {
    const dialog = await openResolveModal();
    fireEvent.change(within(dialog).getByLabelText('Resumen de resolución'), { target: { value: '   ' } });
    expect(within(dialog).getByRole('button', { name: 'Resolver' })).toBeDisabled();
    expect(mockResolveClaim).not.toHaveBeenCalled();
  });

  it('mantiene restringida la resolución al técnico asignado', async () => {
    mockGetClaim.mockResolvedValue(makeClaim({ assigned_to: 'another-technician' }));
    render(<MemoryRouter><TechClaimDetailPage /></MemoryRouter>);
    await screen.findByText('Revisión de puerta');
    expect(screen.queryByRole('button', { name: 'Resolver' })).not.toBeInTheDocument();
    expect(mockResolveClaim).not.toHaveBeenCalled();
  });
});
