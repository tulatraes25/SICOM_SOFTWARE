import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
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

function LocationProbe() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

function renderLayout(path = '/tecnico') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DashboardLayout role="technician" title="Panel de prueba">
        <Link to="/tecnico/ascensores">Navegar al buscador</Link>
        <LocationProbe />
      </DashboardLayout>
    </MemoryRouter>,
  );
}

describe('DashboardLayout — menú en móviles', () => {
  it('empieza cerrado y ofrece un botón de acceso permanente', () => {
    renderLayout();
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    expect(screen.queryByRole('button', { name: 'Cerrar menú' })).toBeInTheDocument();
  });

  it('se abre y se puede cerrar después de pulsar atrás o cambiar de pantalla', () => {
    renderLayout();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('translate-x-0');
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar menú' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    fireEvent.click(screen.getByRole('link', { name: 'Navegar al buscador' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('translate-x-0');
  });

  it('permite cerrar el menú con Escape y volver a usar la pantalla', () => {
    renderLayout();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    fireEvent.click(screen.getByRole('link', { name: 'Navegar al buscador' }));
    expect(screen.getByLabelText('Ruta actual')).toHaveTextContent('/tecnico/ascensores');
  });

  it('cierra el menú al tocar el logo aunque ya esté en el inicio', () => {
    renderLayout();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    fireEvent.click(screen.getByRole('link', { name: 'S SICOM' }));
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    expect(screen.getByLabelText('Ruta actual').textContent).toBe('/tecnico');
  });

  it('navega desde el menú y ofrece una vuelta al inicio sin depender del navegador', () => {
    renderLayout();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    fireEvent.click(screen.getByRole('link', { name: 'Mis Órdenes' }));
    expect(screen.getByLabelText('Ruta actual')).toHaveTextContent('/tecnico/ordenes');
    expect(screen.getByTestId('sicom-sidebar')).toHaveClass('-translate-x-full');
    fireEvent.click(screen.getByRole('link', { name: 'Volver al inicio' }));
    expect(screen.getByLabelText('Ruta actual')).toHaveTextContent(/^\/tecnico$/);
    expect(screen.queryByRole('link', { name: 'Volver al inicio' })).not.toBeInTheDocument();
  });

  it.each([
    ['/tecnico/ascensores/elevator-1/mantenimiento/nuevo', 'Volver a buscar ascensores', '/tecnico/ascensores'],
    ['/tecnico/mantenimientos/record-1/editar', 'Volver al mantenimiento', '/tecnico/mantenimientos/record-1'],
    ['/tecnico/mantenimientos/record-1', 'Volver a mis mantenimientos', '/tecnico/mantenimientos'],
    ['/tecnico/reclamos/claim-1', 'Volver a mis reclamos', '/tecnico/reclamos'],
    ['/tecnico/ordenes/order-1', 'Volver a mis órdenes', '/tecnico/ordenes'],
    ['/tecnico/visitas/visit-1', 'Volver a mis visitas', '/tecnico/visitas'],
    ['/perfil/firma', 'Volver al inicio', '/tecnico'],
  ])('ofrece salida al abrir directamente %s sin historial previo', (path, label, expectedPath) => {
    renderLayout(path);
    fireEvent.click(screen.getByRole('link', { name: label }));
    expect(screen.getByLabelText('Ruta actual').textContent).toBe(expectedPath);
  });
});
