import { useState } from 'react';
import { CheckCircle, AlertTriangle, XCircle, Minus } from 'lucide-react';

interface ChecklistItem {
  item_name: string;
  status: 'ok' | 'needs_attention' | 'failed' | 'na';
  notes: string;
}

interface ServiceChecklistProps {
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
  readOnly?: boolean;
}

export const TRACTION_CABLES_ITEM = 'Estado de máquina de tracción y cables';
export const CONTROL_ITEM = 'Estado de control';
export const HYDRAULIC_ITEM = 'Estado del sistema hidráulico';

const DEFAULT_CHECKLIST_ITEMS = [
  'Estado de puertas',
  'Botonera de cabina',
  'Botoneras de piso',
  'Nivelación',
  'Iluminación de cabina',
  'Sala de máquinas',
  CONTROL_ITEM,
  TRACTION_CABLES_ITEM,
  HYDRAULIC_ITEM,
  'Sistema de freno',
  'Ruidos o vibraciones',
  'Limpieza general',
  'Seguridad general',
];

const STATUS_OPTIONS = [
  { value: 'ok', label: 'OK', icon: CheckCircle, color: 'text-success bg-success/10' },
  { value: 'needs_attention', label: 'Observado', icon: AlertTriangle, color: 'text-warning bg-warning/10' },
  { value: 'failed', label: 'Requiere intervención', icon: XCircle, color: 'text-danger bg-danger/10' },
  { value: 'na', label: 'No aplica', icon: Minus, color: 'text-gray-500 bg-gray-100' },
] as const;

export default function ServiceChecklist({ items, onChange, readOnly = false }: ServiceChecklistProps) {
  const [expandedItem, setExpandedItem] = useState<number | null>(null);

  const handleStatusChange = (index: number, status: ChecklistItem['status']) => {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], status };
    onChange(newItems);
  };

  const handleNotesChange = (index: number, notes: string) => {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], notes };
    onChange(newItems);
  };

  const getStatusIcon = (status: ChecklistItem['status']) => {
    const option = STATUS_OPTIONS.find(o => o.value === status);
    if (!option) return null;
    const Icon = option.icon;
    return <Icon size={18} />;
  };

  const getStatusColor = (status: ChecklistItem['status']) => {
    const option = STATUS_OPTIONS.find(o => o.value === status);
    return option?.color || '';
  };

  return (
    <div className="space-y-2">
      <h4 className="font-medium text-gray-700 mb-3">Checklist de Mantenimiento</h4>
      
      {items.map((item, index) => (
        <div
          key={item.item_name}
          className="border border-gray-200 rounded-lg overflow-hidden"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-gray-50">
            <div className="min-w-0">
              <span className="font-medium text-gray-700 text-sm">{item.item_name}</span>
              {[TRACTION_CABLES_ITEM, CONTROL_ITEM, HYDRAULIC_ITEM].includes(item.item_name) && !readOnly && (
                <p className="text-xs text-gray-500 mt-1">
                  {item.item_name === TRACTION_CABLES_ITEM ? 'Revisar el estado del conjunto. Seleccionar No aplica si el ascensor no utiliza máquina de tracción y cables.' : item.item_name === HYDRAULIC_ITEM ? 'Revisar el sistema hidráulico. Usar No aplica si el equipo no es hidráulico.' : 'Evaluar el control; el resultado no se certifica automáticamente.'}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              {!readOnly && (
                <div className="flex shrink-0 gap-1" role="group" aria-label={`Estado de ${item.item_name}`}>
                  {STATUS_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={`${option.label}: ${item.item_name}`}
                        aria-pressed={item.status === option.value}
                        onClick={() => handleStatusChange(index, option.value as ChecklistItem['status'])}
                        className={`min-h-11 min-w-11 inline-flex items-center justify-center p-2 rounded transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                          item.status === option.value
                            ? option.color
                            : 'text-gray-400 hover:bg-gray-100'
                        }`}
                        title={option.label}
                      >
                        <Icon size={20} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )}
              {readOnly && (
                <span className={`flex items-center gap-1 px-2 py-1 rounded text-sm ${getStatusColor(item.status)}`}>
                  {getStatusIcon(item.status)}
                  {STATUS_OPTIONS.find(o => o.value === item.status)?.label}
                </span>
              )}
              <button
                type="button"
                aria-label={`${expandedItem === index ? 'Cerrar' : 'Ver'} observaciones de ${item.item_name}`}
                aria-expanded={expandedItem === index}
                onClick={() => setExpandedItem(expandedItem === index ? null : index)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span aria-hidden="true">{item.notes ? '📝' : '➕'}</span>
              </button>
            </div>
          </div>
          
          {expandedItem === index && (
            <div className="p-3 border-t border-gray-100">
              <textarea
                aria-label={`Observaciones de ${item.item_name}`}
                value={item.notes}
                onChange={(e) => handleNotesChange(index, e.target.value)}
                placeholder="Observaciones opcionales..."
                className="w-full text-sm border border-gray-200 rounded-lg p-2 resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                rows={2}
                readOnly={readOnly}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function createDefaultChecklist(): ChecklistItem[] {
  return DEFAULT_CHECKLIST_ITEMS.map(item_name => ({
    item_name,
    // No certificar una inspección de cables que el técnico aún no realizó.
    // Para ascensores hidráulicos, el técnico puede conservar "No aplica".
    status: [TRACTION_CABLES_ITEM, CONTROL_ITEM, HYDRAULIC_ITEM].includes(item_name)
      ? 'na' as const : 'ok' as const,
    notes: '',
  }));
}

/**
 * Agrega el nuevo control a borradores anteriores sin cambiar ni eliminar
 * resultados, notas u otros ítems históricos. Solo se usa al editar borradores.
 */
export function ensureTractionCablesItem(items: ChecklistItem[]): ChecklistItem[] {
  if (items.some(item => item.item_name === TRACTION_CABLES_ITEM)) {
    return items;
  }
  return [...items, { item_name: TRACTION_CABLES_ITEM, status: 'na', notes: '' }];
}

/** Incorpora controles nuevos a borradores sin alterar evaluaciones anteriores. */
export function ensureLatestChecklistItems(items: ChecklistItem[]): ChecklistItem[] {
  const withTraction = ensureTractionCablesItem(items);
  return [CONTROL_ITEM, HYDRAULIC_ITEM].reduce<ChecklistItem[]>((current, item_name) => {
    if (current.some(item => item.item_name === item_name)) return current;
    return [...current, { item_name, status: 'na', notes: '' }];
  }, withTraction);
}
