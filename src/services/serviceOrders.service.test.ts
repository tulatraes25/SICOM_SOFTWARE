import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockRpc, mockFrom } = vi.hoisted(() => {
  const mockRpc = vi.fn().mockResolvedValue({ data: null, error: null });
  const mockFrom = vi.fn();
  return { mockRpc, mockFrom };
});

vi.mock('@/config/supabase', () => ({
  supabase: {
    auth: { getUser: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn() },
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://example.com' } }),
      })),
    },
  },
}));

import { listMyServiceOrders, assignTechnicians, shareActiveServiceOrder } from './serviceOrders.service';

function createChain() {
  return {
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('serviceOrders.service — consulta de trabajos disponibles y asignados', () => {
  it('consulta las órdenes activas visibles por RLS, sin limitar a una asignación individual', async () => {
    const chain = createChain();
    chain.limit = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValueOnce(chain);
    const result = await listMyServiceOrders('tech-1');
    expect(result).toEqual([]);
    expect(mockFrom).toHaveBeenCalledWith('service_orders');
    expect(chain.in).toHaveBeenCalledWith('status', ['ready','assigned','in_progress','visited','changes_requested','completed']);
    expect(chain.limit).toHaveBeenCalledWith(500);
  });

  it('incluye el primer técnico y la marca de cola abierta', async () => {
    const chain = createChain();
    chain.limit = vi.fn().mockResolvedValue({
      data: [
        { id: 'o1', open_to_all: true, technicians: [{ technician: { id: 'tech-1' }, is_lead: true }] },
        { id: 'o2', open_to_all: true, technicians: [] },
      ],
      error: null,
    });
    mockFrom.mockReturnValueOnce(chain);
    const result = await listMyServiceOrders('tech-1');
    expect(result).toHaveLength(2);
    expect(result[0]?.technicians?.[0]?.is_lead).toBe(true);
    expect(result[1]?.open_to_all).toBe(true);
  });

  it('propaga errores de consulta de órdenes', async () => {
    const chain = createChain();
    const failure = { message: 'orders error' };
    chain.limit = vi.fn().mockResolvedValue({ data: null, error: failure });
    mockFrom.mockReturnValueOnce(chain);
    await expect(listMyServiceOrders('tech-1')).rejects.toEqual(failure);
  });
});

describe('serviceOrders.service — assignTechnicians (single)', () => {
  it('envía p_order_id', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await assignTechnicians('order-1', ['t1'], 't1');
    expect(mockRpc).toHaveBeenCalledWith('assign_service_order_technicians', expect.objectContaining({ p_order_id: 'order-1' }));
  });

  it('envía p_technician_ids como array de 1', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await assignTechnicians('order-1', ['t1'], 't1');
    expect(mockRpc).toHaveBeenCalledWith('assign_service_order_technicians', expect.objectContaining({ p_technician_ids: ['t1'] }));
  });

  it('envía p_is_lead igual al técnico', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await assignTechnicians('order-1', ['t1'], 't1');
    expect(mockRpc).toHaveBeenCalledWith('assign_service_order_technicians', expect.objectContaining({ p_is_lead: 't1' }));
  });

  it('envía null cuando no hay leadId', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await assignTechnicians('order-1', ['t1']);
    expect(mockRpc).toHaveBeenCalledWith('assign_service_order_technicians', expect.objectContaining({ p_is_lead: null }));
  });

  it('propaga error de Supabase', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'rpc failed' } });
    await expect(assignTechnicians('order-1', ['t1'])).rejects.toEqual({ message: 'rpc failed' });
  });

  it('propaga data.error', async () => {
    mockRpc.mockResolvedValue({ data: { error: 'business error' }, error: null });
    await expect(assignTechnicians('order-1', ['t1'])).rejects.toThrow('business error');
  });
});

describe('serviceOrders.service — compartir orden activa sin perder asignaciones', () => {
  it('solicita acceso compartido al RPC seguro', async () => {
    mockRpc.mockResolvedValue({ data: { success: true }, error: null });
    await shareActiveServiceOrder('order-a');
    expect(mockRpc).toHaveBeenCalledWith('share_active_service_order', { p_order_id: 'order-a' });
  });
  it('expone un error de permisos en lugar de ocultarlo', async () => {
    mockRpc.mockResolvedValue({ data: { error: 'Sin permiso' }, error: null });
    await expect(shareActiveServiceOrder('order-a')).rejects.toThrow('Sin permiso');
  });
});
