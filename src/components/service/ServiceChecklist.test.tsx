import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ServiceChecklist, { createDefaultChecklist, ensureTractionCablesItem, ensureLatestChecklistItems, TRACTION_CABLES_ITEM, CONTROL_ITEM, HYDRAULIC_ITEM } from './ServiceChecklist';

vi.mock('lucide-react', () => ({
  CheckCircle: (props: Record<string, unknown>) => <svg data-testid="icon-check" {...props} />,
  AlertTriangle: (props: Record<string, unknown>) => <svg data-testid="icon-alert" {...props} />,
  XCircle: (props: Record<string, unknown>) => <svg data-testid="icon-x" {...props} />,
  Minus: (props: Record<string, unknown>) => <svg data-testid="icon-minus" {...props} />,
}));

interface ChecklistItem {
  item_name: string;
  status: 'ok' | 'needs_attention' | 'failed' | 'na';
  notes: string;
}

const defaultItems: ChecklistItem[] = [
  { item_name: 'Estado de puertas', status: 'ok', notes: '' },
  { item_name: 'Botonera de cabina', status: 'ok', notes: '' },
  { item_name: 'Botoneras de piso', status: 'ok', notes: '' },
  { item_name: 'Nivelación', status: 'ok', notes: '' },
  { item_name: 'Iluminación de cabina', status: 'ok', notes: '' },
  { item_name: 'Sala de máquinas', status: 'ok', notes: '' },
  { item_name: 'Sistema de freno', status: 'ok', notes: '' },
  { item_name: 'Ruidos o vibraciones', status: 'ok', notes: '' },
  { item_name: 'Limpieza general', status: 'ok', notes: '' },
  { item_name: 'Seguridad general', status: 'ok', notes: '' },
];

function makeItems(overrides?: Partial<ChecklistItem>[]): ChecklistItem[] {
  return defaultItems.map((item, i) => ({
    ...item,
    ...(overrides?.[i] ?? {}),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe('ServiceChecklist — Render', () => {
  it('renderiza los 10 ítems', () => {
    render(<ServiceChecklist items={makeItems()} onChange={vi.fn()} />);
    expect(screen.getAllByText(/Estado de puertas|Botonera de cabina|Botoneras de piso|Nivelación|Iluminación de cabina|Sala de máquinas|Sistema de freno|Ruidos o vibraciones|Limpieza general|Seguridad general/)).toHaveLength(10);
  });

  it('estado OK por defecto', () => {
    render(<ServiceChecklist items={makeItems()} onChange={vi.fn()} />);
    const allIcons = screen.getAllByTestId('icon-check');
    expect(allIcons.length).toBeGreaterThanOrEqual(10);
  });
});

describe('ServiceChecklist — Cambio de estado', () => {
  it('identifica el control y su estado seleccionado para teclado y lector de pantalla', () => {
    const onChange = vi.fn();
    const { rerender } = render(<ServiceChecklist items={makeItems()} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'OK: Estado de puertas' })).toHaveAttribute('aria-pressed', 'true');
    const observed = screen.getByRole('button', { name: 'Observado: Estado de puertas' });
    expect(observed).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(observed);
    const changed = onChange.mock.calls[0]![0] as ChecklistItem[];
    rerender(<ServiceChecklist items={changed} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Observado: Estado de puertas' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'OK: Estado de puertas' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('cambio a Observado actualiza el ítem', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={makeItems()} onChange={onChange} />);
    const observadoBtns = screen.getAllByTitle('Observado');
    fireEvent.click(observadoBtns[0]!);
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ item_name: 'Estado de puertas', status: 'needs_attention' }),
      ]),
    );
  });

  it('cambio a Requiere intervención', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={makeItems()} onChange={onChange} />);
    const btns = screen.getAllByTitle('Requiere intervención');
    fireEvent.click(btns[0]!);
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ item_name: 'Estado de puertas', status: 'failed' }),
      ]),
    );
  });

  it('cambio a No aplica', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={makeItems()} onChange={onChange} />);
    const btns = screen.getAllByTitle('No aplica');
    fireEvent.click(btns[0]!);
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ item_name: 'Estado de puertas', status: 'na' }),
      ]),
    );
  });

  it('cambio actualiza únicamente el ítem seleccionado', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={makeItems()} onChange={onChange} />);
    const observadoBtns = screen.getAllByTitle('Observado');
    fireEvent.click(observadoBtns[2]!);
    const calledItems = onChange.mock.calls[0]![0] as ChecklistItem[];
    expect(calledItems[0]!.status).toBe('ok');
    expect(calledItems[1]!.status).toBe('ok');
    expect(calledItems[2]!.status).toBe('needs_attention');
  });
});

describe('ServiceChecklist — Notas', () => {
  it('nota se guarda en el ítem correcto', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={makeItems()} onChange={onChange} />);
    const expandBtns = screen.getAllByText('➕');
    fireEvent.click(expandBtns[0]!);
    const textarea = screen.getByPlaceholderText('Observaciones opcionales...');
    fireEvent.change(textarea, { target: { value: 'Puertas con desgaste' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ item_name: 'Estado de puertas', notes: 'Puertas con desgaste' }),
      ]),
    );
  });

  it('expandir y cerrar notas', () => {
    render(<ServiceChecklist items={makeItems()} onChange={vi.fn()} />);
    expect(screen.queryByPlaceholderText('Observaciones opcionales...')).not.toBeInTheDocument();
    const expandBtns = screen.getAllByText('➕');
    fireEvent.click(expandBtns[0]!);
    expect(screen.getByPlaceholderText('Observaciones opcionales...')).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('➕')[0]!);
    expect(screen.queryByPlaceholderText('Observaciones opcionales...')).not.toBeInTheDocument();
  });
});

describe('ServiceChecklist — readOnly', () => {
  it('mantiene accesibles las observaciones guardadas sin habilitar su edición', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={makeItems([{ notes: 'Revisión previa del mecanismo' }])} onChange={onChange} readOnly />);
    const notesButton = screen.getByRole('button', { name: 'Ver observaciones de Estado de puertas' });
    expect(notesButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(notesButton);
    const notes = screen.getByRole('textbox', { name: 'Observaciones de Estado de puertas' });
    expect(notes).toHaveValue('Revisión previa del mecanismo');
    expect(notes).toHaveAttribute('readonly');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar observaciones de Estado de puertas' }));
    expect(screen.queryByRole('textbox', { name: 'Observaciones de Estado de puertas' })).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('readOnly no permite cambiar estado', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={makeItems()} onChange={onChange} readOnly />);
    expect(screen.queryByTitle('OK')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Observado')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Requiere intervención')).not.toBeInTheDocument();
    expect(screen.queryByTitle('No aplica')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('readOnly muestra etiqueta traducida', () => {
    render(<ServiceChecklist items={makeItems([{ status: 'needs_attention' }])} onChange={vi.fn()} readOnly />);
    expect(screen.getByText('Observado')).toBeInTheDocument();
  });
});

describe('createDefaultChecklist', () => {
  it('devuelve objetos independientes', () => {
    const a = createDefaultChecklist();
    const b = createDefaultChecklist();
    expect(a).not.toBe(b);
    expect(a[0]).not.toBe(b[0]);
  });

  it('no muta el arreglo original', () => {
    const a = createDefaultChecklist();
    a[0]!.notes = 'modificado';
    a[0]!.status = 'failed';
    const b = createDefaultChecklist();
    expect(b[0]!.notes).toBe('');
    expect(b[0]!.status).toBe('ok');
  });
});


describe('ServiceChecklist — Máquina de tracción y cables', () => {
  it('incluye el control nuevo en el checklist para mantenimientos nuevos', () => {
    const items = createDefaultChecklist();
    expect(items).toHaveLength(13);
    expect(items.map(i => i.item_name)).toContain(TRACTION_CABLES_ITEM);
    const item = items.find(i => i.item_name === TRACTION_CABLES_ITEM);
    // Nunca marcar OK sin inspección.
    expect(item).toEqual({ item_name: TRACTION_CABLES_ITEM, status: 'na', notes: '' });
    expect(items.filter(i => ![TRACTION_CABLES_ITEM, CONTROL_ITEM, HYDRAULIC_ITEM].includes(i.item_name)).every(i => i.status === 'ok')).toBe(true);
    expect(items.find(i => i.item_name === CONTROL_ITEM)?.status).toBe('na');
    expect(items.find(i => i.item_name === HYDRAULIC_ITEM)?.status).toBe('na');
  });

  it('el técnico puede marcar la máquina y los cables como Observado', () => {
    const onChange = vi.fn();
    render(<ServiceChecklist items={createDefaultChecklist()} onChange={onChange} />);
    expect(screen.getByText(TRACTION_CABLES_ITEM)).toBeInTheDocument();
    expect(screen.getByText(/Seleccionar No aplica si el ascensor no utiliza/)).toBeInTheDocument();
    const idx = createDefaultChecklist().findIndex(i => i.item_name === TRACTION_CABLES_ITEM);
    fireEvent.click(screen.getAllByTitle('Observado')[idx]!);
    expect(onChange).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ item_name: TRACTION_CABLES_ITEM, status: 'needs_attention' }),
    ]));
  });

  it('agrega ítem a borrador antiguo sin alterar respuestas previas', () => {
    const oldItems: Array<{ item_name: string; status: 'ok' | 'needs_attention' | 'failed' | 'na'; notes: string }> = [
      { item_name: 'Estado de puertas', status: 'failed', notes: 'Reparación pendiente' },
      { item_name: 'Otro control personalizado', status: 'ok', notes: 'Revisado' },
    ];
    const merged = ensureTractionCablesItem(oldItems);
    expect(merged).toHaveLength(3);
    expect(merged.slice(0, 2)).toEqual(oldItems);
    expect(merged[2]).toEqual({ item_name: TRACTION_CABLES_ITEM, status: 'na', notes: '' });
    expect(oldItems).toHaveLength(2);
  });

  it('no duplica el ítem ni modifica su evaluación previa', () => {
    const items = createDefaultChecklist();
    const assessed = items.map(i => i.item_name === TRACTION_CABLES_ITEM ? { ...i, status: 'failed' as const, notes: 'Desgaste de cables' } : i);
    const merged = ensureTractionCablesItem(assessed);
    expect(merged).toBe(assessed);
    expect(merged.filter(i => i.item_name === TRACTION_CABLES_ITEM)).toHaveLength(1);
    expect(merged.find(i => i.item_name === TRACTION_CABLES_ITEM)?.notes).toBe('Desgaste de cables');
  });

  it('la vista solo lectura presenta el resultado sin ofrecer edición', () => {
    const items = [{ item_name: TRACTION_CABLES_ITEM, status: 'failed' as const, notes: 'Cables desgastados' }];
    render(<ServiceChecklist items={items} onChange={vi.fn()} readOnly />);
    expect(screen.getByText(TRACTION_CABLES_ITEM)).toBeInTheDocument();
    expect(screen.getByText('Requiere intervención')).toBeInTheDocument();
    expect(screen.queryByTitle('OK')).not.toBeInTheDocument();
  });
});


describe('Controles de control e hidráulica', () => {
  it('incluye ambos controles sin certificarlos automáticamente', () => {
    const items = createDefaultChecklist();
    expect(items.find(i => i.item_name === CONTROL_ITEM)?.status).toBe('na');
    expect(items.find(i => i.item_name === HYDRAULIC_ITEM)?.status).toBe('na');
  });
  it('incorpora controles en borradores sin alterar las evaluaciones previas ni duplicar', () => {
    const old = [{ item_name: 'Estado de puertas', status: 'failed' as const, notes: 'Revisar' }];
    const updated = ensureLatestChecklistItems(old);
    expect(updated).toHaveLength(4);
    expect(updated[0]).toEqual(old[0]);
    expect(updated).toEqual(expect.arrayContaining([
      { item_name: CONTROL_ITEM, status: 'na', notes: '' },
      { item_name: HYDRAULIC_ITEM, status: 'na', notes: '' },
    ]));
    expect(ensureLatestChecklistItems(updated)).toBe(updated);
  });
});
