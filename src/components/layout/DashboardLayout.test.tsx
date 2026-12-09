import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import DashboardLayout from './DashboardLayout';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    profile: { full_name: 'Técnico QA', email: 'qa@example.test', role: 'technician' },
    logout: vi.fn(),
  }),
}));
vi.mock('@/hooks/useTechnicianClaimAlerts', () => ({
  useTechnicianClaimAlerts: () => ({ loading: false, newCount: 0 }),
}));
vi.mock('@/hooks/useTechnicianOrderAlerts', () => ({
  useTechnicianOrderAlerts: () => ({ loading: false, newCount: 0 }),
}));

afterEach(cleanup);

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/tecnico']}>
      <DashboardLayout role="technician" title="Panel de prueba">
        <Link to="/tecnico/ascensores">Navegar al buscador</Link>
      </DashboardLayout>
    </MemoryRouter>,
  );
}

describe('DashboardLayout — menú en móviles', () => {
  it('empieza cerrado y ofrece un botón de acceso permanente', () => {
    renderLayout();
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeInTheDocument();
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    expect(screen.queryByRole('button', { name: 'Cerrar menú' })).toBeInTheDocument();
  });

  it('se abre y se puede cerrar después de pulsar atrás o cambiar de pantalla', () => {
    renderLayout();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('translate-x-0');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar menú' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    fireEvent.click(screen.getByRole('link', { name: 'Navegar al buscador' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('translate-x-0');
  });
});
