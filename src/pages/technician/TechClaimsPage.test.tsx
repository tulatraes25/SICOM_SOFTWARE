import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import TechClaimsPage from './TechClaimsPage';

const { mockListClaims, mockStartWork, mockTakeOpenClaim, mockUser } = vi.hoisted(() => ({
  mockListClaims: vi.fn(),
  mockStartWork: vi.fn(),
  mockTakeOpenClaim: vi.fn(),
  mockUser: { current: { id: 'technician-demo' } as { id: string } | null },
}));

vi.mock('@/services/claims.service', () => ({
  listClaims: (...args: unknown[]) => mockListClaims(...args),
  startWork: (...args: unknown[]) => mockStartWork(...args),
  takeOpenClaim: (...args: unknown[]) => mockTakeOpenClaim(...args),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser.current }) }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

function makeClaim(overrides: Record<string, unknown> = {}) {
  return {
    id: 'claim-demo', status: 'assigned', assigned_to: 'technician-demo',
    subject: 'Revisión de puerta', priority: 'normal', received_at: '2026-12-18T13:00:00Z',
    building: { name: 'Edificio de prueba' }, elevator: { code: 'ASC-DEMO' },
    service_case: { case_number: 8, numbering_mode: 'production' },
    ...overrides,
  };
}

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

function renderPage() {
  return render(<MemoryRouter initialEntries={['/tecnico/reclamos']}><TechClaimsPage /><CurrentPath /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUser.current = { id: 'technician-demo' };
  mockListClaims.mockResolvedValue({ data: [], count: 0 });
  mockStartWork.mockResolvedValue(undefined);
  mockTakeOpenClaim.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('TechClaimsPage', () => {
  it('abre un reclamo desde el enlace identificado por su asunto', async () => {
    mockListClaims.mockResolvedValue({ data: [makeClaim()], count: 1 });
    renderPage();
    const link = await screen.findByRole('link', { name: 'Ver reclamo: Revisión de puerta' });
    expect(screen.getByText('Edificio de prueba')).toBeInTheDocument();
    fireEvent.click(link);
    expect(screen.getByLabelText('Ruta actual')).toHaveTextContent('/tecnico/reclamos/claim-demo');
  });

  it('distingue un error de carga de no tener reclamos y permite recuperarse', async () => {
    mockListClaims.mockRejectedValueOnce(new Error('No se pudo conectar'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar');
    expect(screen.queryByText('No tenés reclamos pendientes')).not.toBeInTheDocument();

    mockListClaims.mockResolvedValue({ data: [makeClaim()], count: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('link', { name: 'Ver reclamo: Revisión de puerta' });
    expect(mockListClaims).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('mantiene visible el reclamo y el error si no puede comenzar la atención', async () => {
    mockListClaims.mockResolvedValue({ data: [makeClaim()], count: 1 });
    mockStartWork.mockRejectedValue(new Error('No se pudo guardar la atención'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Comenzar atención' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar la atención');
    expect(screen.getByRole('alert')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Ver reclamo: Revisión de puerta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comenzar atención' })).toBeEnabled();
    expect(mockStartWork).toHaveBeenCalledOnce();
    expect(mockListClaims).toHaveBeenCalledOnce();
  });

  it('informa si otro técnico tomó el reclamo sin cambiar su estado local', async () => {
    mockListClaims.mockResolvedValue({ data: [makeClaim({ status: 'open', assigned_to: null })], count: 1 });
    mockTakeOpenClaim.mockRejectedValue(new Error('El reclamo ya fue asignado'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Tomar reclamo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('El reclamo ya fue asignado');
    expect(screen.getByRole('alert')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Tomar reclamo' })).toBeEnabled();
    expect(mockTakeOpenClaim).toHaveBeenCalledWith('claim-demo');
  });

  it('recarga los reclamos después de comenzar la atención', async () => {
    mockListClaims.mockResolvedValueOnce({ data: [makeClaim()], count: 1 });
    mockListClaims.mockResolvedValue({ data: [makeClaim({ status: 'in_progress' })], count: 1 });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Comenzar atención' }));
    expect(await screen.findByRole('link', { name: 'Continuar atención' })).toHaveAttribute('href', '/tecnico/reclamos/claim-demo');
    expect(mockListClaims).toHaveBeenCalledTimes(2);
  });

  it('no consulta reclamos sin un usuario autenticado', async () => {
    mockUser.current = null;
    renderPage();
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Cargando reclamos' })).not.toBeInTheDocument());
    expect(mockListClaims).not.toHaveBeenCalled();
  });
});
