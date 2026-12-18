import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { UserRole } from '@/types/roles';
import UserSignaturePage from './UserSignaturePage';

const mocks = vi.hoisted(() => ({
  role: 'technician' as UserRole,
  getMySignatures: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    profile: { full_name: 'Usuario de prueba', email: 'qa@example.test', role: mocks.role },
    logout: vi.fn(),
  }),
}));
vi.mock('@/hooks/useTechnicianClaimAlerts', () => ({
  useTechnicianClaimAlerts: () => ({ loading: false, newCount: 0 }),
}));
vi.mock('@/hooks/useTechnicianOrderAlerts', () => ({
  useTechnicianOrderAlerts: () => ({ loading: false, newCount: 0 }),
}));
vi.mock('@/services/userSignatures.service', () => ({
  getMySignatures: mocks.getMySignatures,
  uploadSignature: vi.fn(),
  revokeSignature: vi.fn(),
  getSignatureUrl: vi.fn(),
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.role = 'technician';
  mocks.getMySignatures.mockResolvedValue([]);
});

function renderPage() {
  return render(<MemoryRouter initialEntries={['/perfil/firma']}><UserSignaturePage /></MemoryRouter>);
}

describe('Mi Firma — navegación por rol', () => {
  it('mantiene el menú del técnico mientras carga y permite volver a su inicio', async () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Mis Mantenimientos' })).toHaveAttribute('href', '/tecnico/mantenimientos');
    expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument();
    await screen.findByText('No tenés firmas cargadas');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByRole('link', { name: 'Mis Órdenes' })).toHaveAttribute('href', '/tecnico/ordenes');
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/tecnico');
  });

  it.each([
    ['admin', '/admin', 'Usuarios'],
    ['supervisor', '/supervisor', 'Revisión de Servicios'],
  ] as const)('conserva la navegación de %s al abrir la misma página', async (role, home, menuLabel) => {
    mocks.role = role;
    renderPage();
    await screen.findByText('No tenés firmas cargadas');
    expect(screen.getByRole('link', { name: menuLabel })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', home);
    expect(screen.queryByRole('link', { name: 'Mis Mantenimientos' })).not.toBeInTheDocument();
  });
});
