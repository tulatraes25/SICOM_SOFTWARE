import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFrom, mockRpc } = vi.hoisted(() => {
  const mockFrom = vi.fn();
  const mockRpc = vi.fn();
  return { mockFrom, mockRpc };
});

vi.mock('@/config/supabase', () => ({
  supabase: {
    auth: { getUser: vi.fn() },
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        remove: vi.fn().mockResolvedValue({ error: null }),
        createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://example.com/photo.jpg' } }),
      })),
    },
  },
}));

import {
  listMyServiceRecords,
  listServiceRecordsByElevator,
  getServiceRecordById,
  createServiceRecord,
  updateServiceRecord,
  saveServiceRecordDraft,
  submitServiceRecord,
  deleteDraftServiceRecord,
  createChecklistItems,
  deleteChecklistByServiceRecord,
  getPhotosByServiceRecord,
  searchElevatorsForTechnician,
} from './serviceRecords.service';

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
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRpc.mockResolvedValue({ data: null, error: null });
});

describe('serviceRecords.service — listMyServiceRecords', () => {
  it('filtra por technician_id', async () => {
    const chain = createChain();
    chain.order.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await listMyServiceRecords('tech-1');
    expect(chain.eq).toHaveBeenCalledWith('technician_id', 'tech-1');
  });

  it('ordena por created_at descendente', async () => {
    const chain = createChain();
    chain.order.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await listMyServiceRecords('tech-1');
    expect(chain.order).toHaveBeenCalledWith('created_at', { ascending: false });
  });
});

describe('serviceRecords.service — listServiceRecordsByElevator', () => {
  it('filtra por elevator_id', async () => {
    const chain = createChain();
    chain.order.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await listServiceRecordsByElevator('elev-1');
    expect(chain.eq).toHaveBeenCalledWith('elevator_id', 'elev-1');
  });
});

describe('serviceRecords.service — getServiceRecordById', () => {
  it('carga elevator, building, client, checklist, photos', async () => {
    const chain = createChain();
    chain.single.mockResolvedValue({ data: { id: 'sr-1' }, error: null });
    mockFrom.mockReturnValue(chain);

    await getServiceRecordById('sr-1');
    expect(chain.select).toHaveBeenCalledWith(expect.stringContaining('elevator'));
    expect(chain.select).toHaveBeenCalledWith(expect.stringContaining('checklist'));
    expect(chain.select).toHaveBeenCalledWith(expect.stringContaining('photos'));
    expect(chain.eq).toHaveBeenCalledWith('id', 'sr-1');
  });
});

describe('serviceRecords.service — createServiceRecord', () => {
  it('fuerza status=draft', async () => {
    const chain = createChain();
    chain.single.mockResolvedValue({ data: { id: 'sr-1', status: 'draft' }, error: null });
    mockFrom.mockReturnValue(chain);

    const record = { technician_id: 'tech-1', elevator_id: 'elev-1', service_date: '2026-08-03', service_type: 'preventivo' };
    await createServiceRecord(record as never);
    expect(chain.insert).toHaveBeenCalledWith({ ...record, status: 'draft' });
  });
});

describe('serviceRecords.service — updateServiceRecord', () => {
  it('filtra por id', async () => {
    const chain = createChain();
    chain.single.mockResolvedValue({ data: { id: 'sr-1' }, error: null });
    mockFrom.mockReturnValue(chain);

    await updateServiceRecord('sr-1', { description: 'updated' });
    expect(chain.eq).toHaveBeenCalledWith('id', 'sr-1');
  });

  it('actualiza updated_at', async () => {
    const chain = createChain();
    chain.single.mockResolvedValue({ data: { id: 'sr-1' }, error: null });
    mockFrom.mockReturnValue(chain);

    const before = Date.now();
    await updateServiceRecord('sr-1', { description: 'updated' });
    const call = chain.update.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.updated_at).toBeDefined();
    expect(new Date(call.updated_at as string).getTime()).toBeGreaterThanOrEqual(before);
  });
});

describe('serviceRecords.service — submitServiceRecord', () => {
  it('cambia a submitted', async () => {
    const chain = createChain();
    chain.single.mockResolvedValue({ data: { id: 'sr-1', status: 'submitted' }, error: null });
    mockFrom.mockReturnValue(chain);

    await submitServiceRecord('sr-1');
    expect(chain.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'submitted' }));
  });

  it('filtra por id', async () => {
    const chain = createChain();
    chain.single.mockResolvedValue({ data: { id: 'sr-1' }, error: null });
    mockFrom.mockReturnValue(chain);

    await submitServiceRecord('sr-1');
    expect(chain.eq).toHaveBeenCalledWith('id', 'sr-1');
  });
});

describe('serviceRecords.service — saveServiceRecordDraft', () => {
  const values = {
    service_date: '2026-12-18', service_type: 'preventivo' as const,
    operational_status_at_service: 'operativo', conservation_status_at_service: 'conforme',
    description: 'Revisión de prueba', observations: 'Observación', technical_report: 'Informe',
  };
  const checklist = [{ item_name: 'Estado de puertas', status: 'ok' as const, notes: 'Control de prueba' }];

  it('guarda todos los datos en un único RPC sin llamadas parciales de tablas', async () => {
    const saved = { id: 'record-demo', status: 'draft', ...values };
    mockRpc.mockResolvedValue({ data: saved, error: null });
    expect(await saveServiceRecordDraft('record-demo', 'elevator-demo', values, checklist)).toEqual(saved);
    expect(mockRpc).toHaveBeenCalledExactlyOnceWith('save_service_record_draft', {
      p_record_id: 'record-demo', p_elevator_id: 'elevator-demo', p_values: values, p_checklist: checklist,
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('sólo envía los campos permitidos aunque el objeto recibido contenga datos privilegiados', async () => {
    mockRpc.mockResolvedValue({ data: { id: 'record-demo' }, error: null });
    await saveServiceRecordDraft('record-demo', 'elevator-demo', { ...values, status: 'approved', technician_id: 'another-user' } as typeof values,
      [{ ...checklist[0], service_record_id: 'other-record', id: 'control-id' } as typeof checklist[0]]);
    expect(mockRpc.mock.calls[0][1].p_values).toEqual(values);
    expect(mockRpc.mock.calls[0][1].p_checklist).toEqual(checklist);
  });

  it('no confirma un parte combinado cuando el servidor devuelve únicamente el principal', async () => {
    mockRpc.mockResolvedValue({ data: { id: 'record-demo', ...values }, error: null });
    await expect(saveServiceRecordDraft('record-demo', 'elevator-demo', { ...values, secondary_service_type: 'otro' }, checklist))
      .rejects.toThrow('segundo tipo');
  });

  it('propaga los errores del RPC para que el formulario conserve el trabajo y no envíe', async () => {
    const error = { code: '42501', message: 'No tenés permisos para este mantenimiento' };
    mockRpc.mockResolvedValue({ data: null, error });
    await expect(saveServiceRecordDraft('record-demo', 'elevator-demo', values, checklist)).rejects.toEqual(error);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('no confirma un guardado si la respuesta no identifica el registro', async () => {
    await expect(saveServiceRecordDraft('record-demo', 'elevator-demo', values, checklist)).rejects.toThrow('No se pudo confirmar el guardado');
  });
});

describe('serviceRecords.service — deleteDraftServiceRecord', () => {
  it('exige status=draft', async () => {
    const chain = createChain();
    chain.eq
      .mockReturnValueOnce(chain)
      .mockResolvedValueOnce({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    await deleteDraftServiceRecord('sr-1');
    expect(chain.eq).toHaveBeenCalledWith('id', 'sr-1');
    expect(chain.eq).toHaveBeenCalledWith('status', 'draft');
  });
});

describe('serviceRecords.service — createChecklistItems', () => {
  it('inserta todos los ítems', async () => {
    const chain = createChain();
    chain.insert.mockResolvedValue({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    const items = [
      { service_record_id: 'sr-1', item_name: 'Item 1', status: 'ok', notes: '' },
      { service_record_id: 'sr-1', item_name: 'Item 2', status: 'ok', notes: '' },
    ];
    await createChecklistItems(items as never);
    expect(chain.insert).toHaveBeenCalledWith(items);
  });
});

describe('serviceRecords.service — deleteChecklistByServiceRecord', () => {
  it('filtra por service_record_id', async () => {
    const chain = createChain();
    chain.eq.mockResolvedValue({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    await deleteChecklistByServiceRecord('sr-1');
    expect(chain.eq).toHaveBeenCalledWith('service_record_id', 'sr-1');
  });
});

describe('serviceRecords.service — getPhotosByServiceRecord', () => {
  it('ordena por created_at', async () => {
    const chain = createChain();
    chain.order.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await getPhotosByServiceRecord('sr-1');
    expect(chain.order).toHaveBeenCalledWith('created_at');
  });
});

describe('serviceRecords.service — searchElevatorsForTechnician', () => {
  it('no consulta si no hay texto de búsqueda', async () => {
    expect(await searchElevatorsForTechnician('   ')).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('incluye nombre de edificio, dirección y localidad junto a los datos del equipo', async () => {
    const chain = createChain();
    const elevator = { id: 'e1', code: 'ASC-22/01', building: { name: 'Natania' } };
    chain.limit.mockResolvedValue({ data: [elevator], error: null });
    mockFrom.mockReturnValue(chain);

    expect(await searchElevatorsForTechnician('  Natania  ')).toEqual([elevator]);
    expect(chain.select).toHaveBeenCalledWith(expect.stringContaining('building_search:buildings()'));
    expect(chain.or).toHaveBeenCalledWith(
      'name.ilike."%Natania%",address.ilike."%Natania%",locality.ilike."%Natania%"',
      { referencedTable: 'building_search' },
    );
    expect(chain.or).toHaveBeenCalledWith(expect.stringContaining('building_search.not.is.null'));
    expect(chain.or).toHaveBeenCalledWith(expect.stringContaining('model.ilike."%Natania%"'));
    expect(chain.eq).toHaveBeenCalledWith('active', true);
  });

  it('exige active=true', async () => {
    const chain = createChain();
    chain.limit.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await searchElevatorsForTechnician('ASC');
    expect(chain.eq).toHaveBeenCalledWith('active', true);
  });

  it('limita a 20', async () => {
    const chain = createChain();
    chain.limit.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await searchElevatorsForTechnician('ASC');
    expect(chain.limit).toHaveBeenCalledWith(20);
  });
});

describe('serviceRecords.service — errores', () => {
  it('errores Supabase se propagan', async () => {
    const chain = createChain();
    chain.order.mockResolvedValue({ data: null, error: { message: 'db error' } });
    mockFrom.mockReturnValue(chain);

    await expect(listMyServiceRecords('tech-1')).rejects.toEqual({ message: 'db error' });
  });

  it('una respuesta sin data devuelve arreglo vacío donde corresponda', async () => {
    const chain = createChain();
    chain.order.mockResolvedValue({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await listMyServiceRecords('tech-1');
    expect(result).toEqual([]);
  });
});
