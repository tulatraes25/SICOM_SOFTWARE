import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TechServiceOrderDetailPage from './TechServiceOrderDetailPage';

const { mockGetServiceOrder, mockStartOrder, mockCompleteOrder, mockAddProgress, mockGetOrderProgress, mockGetOrderEvents, mockGetDraft, mockSaveDraft, mockDiscardDraft, mockEditProgress, mockNavigate, mockGetUser, mockSupabaseFrom } = vi.hoisted(() => ({
  mockGetServiceOrder: vi.fn(),
  mockStartOrder: vi.fn(),
  mockCompleteOrder: vi.fn(),
  mockAddProgress: vi.fn(),
  mockGetOrderProgress: vi.fn(),
  mockGetOrderEvents: vi.fn(),
  mockGetDraft: vi.fn(),
  mockSaveDraft: vi.fn(),
  mockDiscardDraft: vi.fn(),
  mockEditProgress: vi.fn(),
  mockNavigate: vi.fn(),
  mockGetUser: vi.fn(),
  mockSupabaseFrom: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({ id: 'order-1' }) };
});

vi.mock('@/services/serviceOrders.service', () => ({
  getServiceOrder: (...a: unknown[]) => mockGetServiceOrder(...a),
  startOrder: (...a: unknown[]) => mockStartOrder(...a),
  completeOrder: (...a: unknown[]) => mockCompleteOrder(...a),
  addProgress: (...a: unknown[]) => mockAddProgress(...a),
  getOrderProgress: (...a: unknown[]) => mockGetOrderProgress(...a),
  getOrderEvents: (...a: unknown[]) => mockGetOrderEvents(...a),
  getMyOrderProgressDraft: (...a: unknown[]) => mockGetDraft(...a),
  saveOrderProgressDraft: (...a: unknown[]) => mockSaveDraft(...a),
  discardOrderProgressDraft: (...a: unknown[]) => mockDiscardDraft(...a),
  editOrderProgress: (...a: unknown[]) => mockEditProgress(...a),
}));

vi.mock('@/config/supabase', () => ({
  supabase: {
    auth: { getUser: (...a: unknown[]) => mockGetUser(...a), signInWithPassword: vi.fn(), signOut: vi.fn() },
    from: (...args: unknown[]) => mockSupabaseFrom(...args),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    storage: { from: vi.fn(() => ({ upload: vi.fn().mockResolvedValue({ error: null }), createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://example.com' } }) })) },
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 'tech-1' },
    profile: { id: 'tech-1', full_name: 'Técnico 1', role: 'technician', email: 't@t.com', active: true, created_at: '', updated_at: '' },
    logout: () => Promise.resolve(), login: () => Promise.resolve({ error: null }),
    getRedirectPath: () => '/', hasRole: () => true, isAdmin: false, isTechnician: true,
    isSupervisor: false, isResponsible: false, isAuthenticated: true, loading: false, error: null,
  })),
}));

vi.mock('@/components/layout/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="dashboard-layout">{children}</div>,
}));

function makeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-1',
    status: 'assigned',
    subject: 'Asunto test',
    priority: 'normal',
    order_type: 'other',
    client_id: 'c1',
    building_id: 'b1',
    elevator_id: 'e1',
    work_requested: 'Trabajo solicitado',
    completion_summary: null,
    reviewer_notes: null,
    service_case: { case_number: 100, numbering_mode: 'production' },
    client: { name: 'Cliente 1' },
    building: { name: 'Edificio 1' },
    elevator: { code: 'ASC-001' },
    technicians: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  mockGetUser.mockResolvedValue({ data: { user: { id: 'tech-1' } } });
  mockGetOrderProgress.mockResolvedValue([]);
  mockGetOrderEvents.mockResolvedValue([]);
  mockStartOrder.mockResolvedValue(undefined);
  mockCompleteOrder.mockResolvedValue(undefined);
  mockAddProgress.mockResolvedValue(undefined);
  mockGetDraft.mockResolvedValue(null);
  mockSaveDraft.mockResolvedValue(undefined);
  mockDiscardDraft.mockResolvedValue(undefined);
  mockEditProgress.mockResolvedValue(undefined);
  mockSupabaseFrom.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: [], error: null }),
  });
});

afterEach(() => { vi.restoreAllMocks(); cleanup(); });

async function renderWithOrder(orderOverrides: Record<string, unknown> = {}, techOverrides: Array<Record<string, unknown>> = []) {
  const techs = techOverrides.length > 0 ? techOverrides : [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }];
  const order = makeOrder({ technicians: techs, ...orderOverrides });
  mockGetServiceOrder.mockResolvedValue(order);
  render(<MemoryRouter><TechServiceOrderDetailPage /></MemoryRouter>);
  await waitFor(() => { expect(screen.queryByText(/cargando/i)).not.toBeInTheDocument(); });
  return order;
}

describe('TechServiceOrderDetailPage — Lead badge', () => {
  it('no aparece "Sos el técnico principal"', async () => {
    await renderWithOrder({}, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    expect(screen.queryByText(/sos el técnico principal/i)).not.toBeInTheDocument();
  });
});

describe('TechServiceOrderDetailPage — Acciones por estado', () => {
  it('técnico asignado puede completar', async () => {
    await renderWithOrder({ status: 'in_progress' }, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    expect(screen.getByRole('button', { name: /completar/i })).toBeInTheDocument();
  });

  it('usuario no asignado no puede completar', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'other-user' } } });
    await renderWithOrder({ status: 'in_progress' }, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    expect(screen.queryByRole('button', { name: /completar/i })).not.toBeInTheDocument();
  });

  it('assigned permite comenzar', async () => {
    await renderWithOrder({ status: 'assigned' }, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    expect(screen.getByRole('button', { name: /comenzar trabajo/i })).toBeInTheDocument();
  });

  it('changes_requested permite retomar', async () => {
    await renderWithOrder({ status: 'changes_requested' }, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    expect(screen.getByRole('button', { name: /retomar/i })).toBeInTheDocument();
  });

  it('in_progress permite registrar avance', async () => {
    await renderWithOrder({ status: 'in_progress' }, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    expect(screen.getByRole('button', { name: /registrar avance/i })).toBeInTheDocument();
  });

  it('completed no permite nuevas acciones', async () => {
    await renderWithOrder({ status: 'completed' }, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    expect(screen.queryByRole('button', { name: /comenzar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /registrar avance/i })).not.toBeInTheDocument();
  });
});

describe('TechServiceOrderDetailPage — Validación completar', () => {
  it('conserva el resumen y muestra el error dentro del diálogo al fallar', async () => {
    mockCompleteOrder.mockRejectedValueOnce(new Error('No se pudo guardar la finalización'));
    await renderWithOrder({ status: 'in_progress' });
    fireEvent.click(screen.getByRole('button', { name: 'Completar' }));
    const dialog = screen.getByRole('dialog', { name: 'Completar orden de servicio' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Resumen del trabajo realizado' }), { target: { value: 'Se verificaron las conexiones del equipo.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar finalización' }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('No se pudo guardar la finalización'));
    expect(within(dialog).getByRole('textbox')).toHaveValue('Se verificaron las conexiones del equipo.');
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  });

  it('mantiene los controles bloqueados mientras confirma y no duplica el envío', async () => {
    let complete!: () => void;
    mockCompleteOrder.mockReturnValue(new Promise<void>(resolve => { complete = resolve; }));
    await renderWithOrder({ status: 'in_progress' });
    fireEvent.click(screen.getByRole('button', { name: 'Completar' }));
    const dialog = screen.getByRole('dialog', { name: 'Completar orden de servicio' });
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Finalización de prueba.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar finalización' }));
    expect(within(dialog).getByRole('textbox')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar finalización' }));
    expect(mockCompleteOrder).toHaveBeenCalledTimes(1);
    await act(async () => complete());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('completar exige mínimo 5 caracteres', async () => {
    await renderWithOrder({ status: 'in_progress' }, [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }]);
    const btn = screen.getByRole('button', { name: /completar/i });
    await act(async () => { fireEvent.click(btn); });
    const textarea = await waitFor(() => {
      const ta = document.querySelector('textarea');
      expect(ta).toBeInTheDocument();
      return ta as HTMLTextAreaElement;
    });
    fireEvent.change(textarea, { target: { value: 'abc' } });
    const confirmBtn = screen.getByRole('button', { name: /confirmar finalización/i });
    expect(confirmBtn).toBeDisabled();
  });
});

describe('TechServiceOrderDetailPage — changes_requested', () => {
  it('observaciones del revisor se muestran en changes_requested', async () => {
    await renderWithOrder(
      { status: 'changes_requested', reviewer_notes: 'Corregir instalación' },
      [{ technician: { id: 'tech-1', full_name: 'Técnico 1' }, is_lead: true }],
    );
    expect(screen.getByText('Corregir instalación')).toBeInTheDocument();
  });
});

describe('TechServiceOrderDetailPage — borradores y correcciones', () => {
  it('guarda un borrador sin enviarlo y lo recupera al reabrir', async () => {
    await renderWithOrder({ status: 'in_progress' });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Avance' }));
    await waitFor(() => expect(mockGetDraft).toHaveBeenCalledWith('order-1'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Descripción de avance' }), { target: { value: 'Revisamos las conexiones.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(mockSaveDraft).toHaveBeenCalledWith('order-1', 'Revisamos las conexiones.', 'update'));
    expect(mockAddProgress).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Borrador guardado.');
  });

  it('permite retomar el borrador privado y enviarlo al historial', async () => {
    mockGetDraft.mockResolvedValue({ note: 'Texto recuperado del servidor', progress_type: 'diagnostic', updated_at: '2026-12-11T10:00:00Z' });
    await renderWithOrder({ status: 'in_progress' });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Avance' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Descripción de avance' })).toHaveValue('Texto recuperado del servidor'));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar avance' }));
    await waitFor(() => expect(mockAddProgress).toHaveBeenCalledWith('order-1', 'Texto recuperado del servidor', 'diagnostic'));
    expect(screen.queryByRole('dialog', { name: /registrar avance y borrador/i })).not.toBeInTheDocument();
  });

  it('permite editar sólo los propios avances antes de completar y conserva el original', async () => {
    mockGetOrderProgress.mockResolvedValue([
      { id: 'progress-own', technician_id: 'tech-1', note: 'Primera anotación', progress_type: 'update', created_at: '2026-12-11T12:00:00Z' },
      { id: 'progress-other', technician_id: 'tech-other', note: 'Nota de otro compañero', progress_type: 'diagnostic', created_at: '2026-12-11T12:10:00Z' },
    ]);
    await renderWithOrder({ status: 'in_progress' });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Editar avance' })).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Editar avance' }));
    expect(screen.getByRole('textbox', { name: 'Descripción corregida' })).toHaveValue('Primera anotación');
    fireEvent.change(screen.getByRole('textbox', { name: 'Descripción corregida' }), { target: { value: 'Primera anotación corregida' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar corrección' }));
    await waitFor(() => expect(mockEditProgress).toHaveBeenCalledWith('progress-own', 'Primera anotación', 'update', 'Primera anotación corregida', 'update'));
  });

  it('no ofrece correcciones una vez completada la orden', async () => {
    mockGetOrderProgress.mockResolvedValue([{ id: 'own', technician_id: 'tech-1', note: 'Trabajo completo', progress_type: 'update', created_at: '2026-12-11T12:00:00Z' }]);
    await renderWithOrder({ status: 'completed' });
    expect(screen.queryByRole('button', { name: 'Editar avance' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar Avance' })).not.toBeInTheDocument();
  });
});
