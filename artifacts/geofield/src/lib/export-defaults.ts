import { separateDateColumns } from "./spreadsheet-date-time.ts";
import { normalizedCustomExportKey } from "./export-parameter-names.ts";
import type { ExportColumn, ExportCustomRow, ExportFormatConfig } from "./export-config";
import { readAccountPreference, writeAccountPreference } from "./account-preferences.ts";

export interface ExportDefault {
  key: string;
  columns: ExportColumn[];
  customRows: ExportCustomRow[];
  orientation: ExportFormatConfig["orientation"];
  sheetName?: string;
}
export function loadExportDefault(key: string): ExportDefault | undefined {
  return readAccountPreference<ExportDefault>(`export-default:${key}`);
}
export async function saveExportDefault(value: ExportDefault) {
  await writeAccountPreference(`export-default:${value.key}`, value);
}
/** Keep saved ordering and choices, omit absent fields, append newly discovered fields. */
export function applyDefaultColumns(current: ExportColumn[], saved: ExportColumn[]): ExportColumn[] {
  const available = new Map(current.map(column => [column.key, column]));
  const ordered = separateDateColumns(saved).flatMap(column => {
    const normalized = normalizedCustomExportKey(column.key);
    const key = available.has(normalized) ? normalized : normalizedCustomExportKey(column.key, 'water');
    const original = available.get(key);
    if (!original) return [];
    available.delete(key);
    return [{ ...original, label: column.key === "dataset" && column.label === "Dataset" ? "Project" : column.label, enabled: column.enabled }];
  });
  return [...ordered, ...available.values()];
}
