import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import TechVisitsPage from './TechVisitsPage';

const { mockQueryResult, mockEq, mockOrder, mockUser } = vi.hoisted(() => ({
  mockQueryResult: vi.fn(),
  mockEq: vi.fn(),
  mockOrder: vi.fn(),
  mockUser: { current: { id: 'technician-demo' } as { id: string } | null },
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser.current }) }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/config/supabase', () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: (...args: unknown[]) => { mockEq(...args); return query; },
        order: (...args: unknown[]) => { mockOrder(...args); return query; },
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => mockQueryResult().then(resolve, reject),
      };
      return query;
    },
  },
}));

const entry = {
  id: 'visit-demo', entry_number: 7, visit_date: '2026-12-18', status: 'draft',
  elevator: { code: 'ASC-DEMO', building: { name: 'Edificio de prueba' } },
};

function CurrentPath() {
  return <output aria-label="Ruta actual">{useLocation().pathname}</output>;
}

function renderPage() {
  return render(<MemoryRouter initialEntries={['/tecnico/visitas']}><TechVisitsPage /><CurrentPath /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUser.current = { id: 'technician-demo' };
  mockQueryResult.mockResolvedValue({ data: [], error: null });
});
afterEach(cleanup);

describe('TechVisitsPage', () => {
  it('permite abrir la visita desde su tarjeta, con edificio, fecha y estado', async () => {
    mockQueryResult.mockResolvedValue({ data: [entry], error: null });
    renderPage();

    const links = await screen.findAllByRole('link', { name: 'Ver visita N.º 7' });
    expect(screen.getByText('Visita N.º 7')).toBeInTheDocument();
    expect(screen.getAllByText('Edificio de prueba')).toHaveLength(2);
    expect(screen.getByText('Fecha: 18/12/2026')).toBeInTheDocument();
    expect(screen.getAllByText('Borrador')).toHaveLength(2);
    expect(mockEq).toHaveBeenCalledWith('technician_id', 'technician-demo');
    expect(mockOrder).toHaveBeenNthCalledWith(1, 'visit_date', { ascending: false });
    expect(mockOrder).toHaveBeenNthCalledWith(2, 'entry_number', { ascending: false });

    fireEvent.click(links[0]);
    expect(screen.getByLabelText('Ruta actual')).toHaveTextContent('/tecnico/visitas/visit-demo');
  });

  it('distingue el error devuelto por Supabase de una lista vacía y permite reintentar', async () => {
    mockQueryResult.mockResolvedValueOnce({ data: null, error: { message: 'Connection failed' } });
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar las visitas');
    expect(screen.queryByText('No tenés visitas registradas')).not.toBeInTheDocument();
    mockQueryResult.mockResolvedValue({ data: [entry], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    await screen.findByText('Visita N.º 7');
    expect(mockQueryResult).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('muestra también los errores de red rechazados por la consulta', async () => {
    mockQueryResult.mockRejectedValue(new Error('Sin conexión a internet'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión a internet');
    expect(screen.queryByText('No tenés visitas registradas')).not.toBeInTheDocument();
  });

  it('muestra el estado vacío sólo después de una consulta exitosa', async () => {
    renderPage();
    expect(await screen.findByText('No tenés visitas registradas')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('no consulta visitas sin un usuario autenticado', async () => {
    mockUser.current = null;
    renderPage();
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Cargando visitas' })).not.toBeInTheDocument());
    expect(mockQueryResult).not.toHaveBeenCalled();
  });
});
