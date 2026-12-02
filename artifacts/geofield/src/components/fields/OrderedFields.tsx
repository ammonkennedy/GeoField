import { Children, isValidElement, type ReactNode } from 'react';
import { ArrowUp, ArrowDown, X } from 'lucide-react';
import { Button } from '../ui/button';
import { normalizeOrder, moveParameter } from '@/lib/sample-parameter-order';

export interface FieldOrderProps {
  extraFields?: ReactNode;
  hiddenParameters?: string[];
  onRemoveParameter?: (key: string) => void;
  order?: string[];
  onOrderChange?: (order: string[]) => void;
}

export function OrderControls({ label, index, count, onMove }: { label: string; index: number; count: number; onMove: (direction: -1 | 1) => void }) {
  return <div className="flex h-10 shrink-0 items-center gap-0.5">
    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move ${label} earlier`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp className="h-4 w-4" /></Button>
    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move ${label} later`} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown className="h-4 w-4" /></Button>
  </div>;
}

export function OrderedFields({ children, extraFields, order, onOrderChange, hiddenParameters = [], onRemoveParameter, className }: FieldOrderProps & { children: ReactNode; className: string }) {
  const fields = [...Children.toArray(children), ...Children.toArray(extraFields)].filter(isValidElement);
  const keys = fields.map(field => String(field.key));
  const builtinKeys = Children.toArray(children).filter(isValidElement).map(field => String(field.key));
  const ordered = normalizeOrder(keys, order).filter(key => !hiddenParameters.includes(key));
  return <div className={className}>{ordered.map((key, index) => {
    const field = fields[keys.indexOf(key)];
    return <div key={key} className="flex min-w-0 items-end gap-1">
      <div className="min-w-0 flex-1">{field}</div>
      {onOrderChange && <OrderControls label={key.replace(/^\.\$/, '')} index={index} count={ordered.length} onMove={direction => onOrderChange(moveParameter(ordered, index, direction))} />}
      {onRemoveParameter && builtinKeys.includes(key) && <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 mb-1" aria-label={`Remove ${key.replace(/^\.\$/, '')} parameter`} title="Remove parameter from sheet" onClick={() => onRemoveParameter(key)}><X className="h-4 w-4" /></Button>}
    </div>;
  })}</div>;
}
