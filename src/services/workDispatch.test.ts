import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/config/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mocks.rpc(...args) },
}));
import { takeOpenClaim } from './claims.service';
import { publishOpenServiceOrder, joinOpenServiceOrder } from './serviceOrders.service';

beforeEach(() => { vi.resetAllMocks(); mocks.rpc.mockResolvedValue({ data: { success: true }, error: null }); });

describe('Despacho compartido de reclamos', () => {
  it('envía la operación de tomar reclamo al servidor, no hace asignaciones directas inseguras', async () => {
    await takeOpenClaim('claim-1');
    expect(mocks.rpc).toHaveBeenCalledWith('take_open_claim', { p_claim_id: 'claim-1' });
  });
  it('no permite afirmar éxito si otro técnico ya lo tomó', async () => {
    mocks.rpc.mockResolvedValue({ data: { error: 'Otro técnico ya tomó el reclamo' }, error: null });
    await expect(takeOpenClaim('claim-1')).rejects.toThrow('Otro técnico ya tomó');
  });
});

describe('Órdenes abiertas y colaboración', () => {
  it('publica a todos mediante una operación autorizada en base', async () => {
    await publishOpenServiceOrder('order-1');
    expect(mocks.rpc).toHaveBeenCalledWith('publish_open_service_order', { p_order_id: 'order-1' });
  });
  it('cada técnico se incorpora sin reemplazar a otros integrantes desde el cliente', async () => {
    await joinOpenServiceOrder('order-1');
    expect(mocks.rpc).toHaveBeenCalledWith('join_open_service_order', { p_order_id: 'order-1' });
  });
  it('propaga la negativa por permisos o estado', async () => {
    mocks.rpc.mockResolvedValue({ data: { error: 'No disponible' }, error: null });
    await expect(joinOpenServiceOrder('order-2')).rejects.toThrow('No disponible');
  });
  it('no oculta errores de red al publicar', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Error de conexión' } });
    await expect(publishOpenServiceOrder('order-2')).rejects.toEqual({ message: 'Error de conexión' });
  });
});
