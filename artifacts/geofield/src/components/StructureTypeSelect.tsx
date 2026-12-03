import { ChevronDown } from 'lucide-react';
import { Button } from './ui/button';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuSeparator } from './ui/dropdown-menu';

export function StructureTypeSelect({ options, value, onChange }: {
  options: string[];
  value: string[] | null;
  onChange: (value: string[] | null) => void;
}) {
  const selected = value === null ? options : options.filter(option => value.includes(option));
  const all = value === null || (options.length > 0 && selected.length === options.length);
  const label = all ? 'All structure types' : selected.length === 1 ? selected[0] || 'Other' : selected.length ? `${selected.length} selected` : 'No structure types';
  return <div className="min-w-0 text-sm">
    <span id="structure-types-label">Structure types</span>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" aria-label={`Structure types: ${label}`} className="w-full justify-between gap-2">
          <span className="truncate">{label}</span><ChevronDown className="h-4 w-4 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-labelledby="structure-types-label" onEscapeKeyDown={event => event.stopPropagation()} className="z-[210] max-h-64 overflow-y-auto w-72 max-w-[calc(100vw-2rem)] bg-card text-card-foreground">
        <DropdownMenuCheckboxItem checked={all ? true : selected.length ? 'indeterminate' : false} onCheckedChange={() => onChange(all ? [] : null)} onSelect={event => event.preventDefault()} className="min-h-11">Select all</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {options.map(option => <DropdownMenuCheckboxItem key={option} checked={selected.includes(option)} onCheckedChange={() => onChange(selected.includes(option) ? selected.filter(item => item !== option) : [...selected, option])} onSelect={event => event.preventDefault()} className="min-h-11">{option || 'Other'}</DropdownMenuCheckboxItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
