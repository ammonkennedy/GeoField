import { useAccountPreferencesRevision } from "@/hooks/use-account-preferences";
import { useState, useCallback, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Download, ArrowUp, ArrowDown, RotateCcw, Plus, Trash2, ArrowLeftRight, ChevronDown, FileSpreadsheet } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  type ExportColumn, type ExportFormatConfig, type ExportCustomRow,
  DEFAULT_FORMAT_CONFIG,
} from "@/lib/export-config";

import { loadExportDefault, saveExportDefault, applyDefaultColumns } from "@/lib/export-defaults";

export interface ExportSheetGroup {
  key: string;
  label: string;
  count: number;
  columns: ExportColumn[];
  customRows?: ExportCustomRow[];
  orientation?: ExportFormatConfig["orientation"];
}

interface ExportCustomizerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  initialColumns: ExportColumn[];
  initialGroups?: ExportSheetGroup[];
  trailingSheets?: { label: string; count: number }[];
  initialConfig: ExportFormatConfig;
  configKey: string;
  exportLabel?: string;
  initialFileName?: string;
  onExport?: (columns: ExportColumn[], config: ExportFormatConfig, fileName: string) => void | Promise<void>;
  onExportGroups?: (groups: ExportSheetGroup[], config: ExportFormatConfig, fileName: string) => void | Promise<void>;
}

function newCustomRow(): ExportCustomRow {
  return { id: `row_${Date.now()}_${Math.random().toString(36).slice(2)}`, text: "" };
}

export function ExportCustomizerDialog({
  open, onOpenChange, title, subtitle,
  initialColumns, initialGroups = [], trailingSheets = [], initialConfig, configKey, exportLabel, initialFileName = "geofield-export", onExport, onExportGroups,
}: ExportCustomizerDialogProps) {
  const [columns, setColumns] = useState<ExportColumn[]>(initialColumns);
  const [groups, setGroups] = useState<ExportSheetGroup[]>(initialGroups);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set<string>());
  const grouped = groups.length > 0;
  const [sheetName, setSheetName] = useState(initialConfig.sheetName);
  const [orientation, setOrientation] = useState<ExportFormatConfig["orientation"]>(initialConfig.orientation || "normal");
  const [customRows, setCustomRows] = useState<ExportCustomRow[]>(initialConfig.customRows || []);
  const [fileName, setFileName] = useState(initialFileName);
  const [choosingRowTarget, setChoosingRowTarget] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [defaultStatus, setDefaultStatus] = useState("");
  const defaultKey = (key: string) => key === "strikedip" ? "measurements" : key;
  const preferencesRevision = useAccountPreferencesRevision();
  const appliedPreferenceRevision = useRef(-1);
  const userInteracted = useRef(false);
  const initializedForOpen = useRef(false);
  useEffect(() => {
    if (!open) { initializedForOpen.current = false; userInteracted.current = false; return; }
    // A fresh props array or background sync must not reset an in-progress export.
    if (initializedForOpen.current && (userInteracted.current || appliedPreferenceRevision.current === preferencesRevision)) return;
    appliedPreferenceRevision.current = preferencesRevision;
    initializedForOpen.current = true;
    setColumns(initialColumns);
    setGroups(initialGroups);
    setOpenGroups(new Set<string>());
    setSheetName(initialConfig.sheetName);
    setOrientation(initialConfig.orientation || "normal");
    setCustomRows(initialConfig.customRows || []);
    setFileName(initialFileName);
    setChoosingRowTarget(false);
    setExportError("");
    setDefaultStatus("");
    try {
      const saved = loadExportDefault(defaultKey(configKey));
      if (saved) {
        setColumns(applyDefaultColumns(initialColumns, saved.columns));
        setCustomRows(saved.customRows);
        setOrientation(saved.orientation);
        setSheetName(saved.sheetName || initialConfig.sheetName);
      }
      setGroups(initialGroups.map(group => {
        const preset = loadExportDefault(defaultKey(group.key));
        return preset ? { ...group, columns: applyDefaultColumns(group.columns, preset.columns), customRows: preset.customRows, orientation: preset.orientation } : group;
      }));
    } catch (error: any) {
      setExportError(error?.message || "Saved defaults could not be loaded.");
    }
  }, [open, initialColumns, initialGroups, initialConfig, initialFileName, configKey, preferencesRevision]);

  const handleOpenChange = (value: boolean) => onOpenChange(value);

  const setDefault = async (group?: ExportSheetGroup) => {
    try {
      await saveExportDefault({
        key: defaultKey(group?.key ?? configKey),
        columns: group?.columns ?? columns,
        customRows: group?.customRows ?? customRows,
        orientation: group?.orientation ?? orientation,
        sheetName: group ? undefined : sheetName,
      });
      setExportError("");
      setDefaultStatus(group ? `Default saved for ${group.label}. Syncs with your account when connected.` : "Default saved. Syncs with your account when connected.");
    } catch (error: any) {
      setExportError(error?.message || "The default could not be saved.");
    }
  };

  const moveColumn = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    setColumns((prev) => {
      if (from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const toggleCol = (i: number) =>
    setColumns((prev) => prev.map((c, idx) => (idx === i ? { ...c, enabled: !c.enabled } : c)));

  const setLabel = (i: number, label: string) =>
    setColumns((prev) => prev.map((c, idx) => (idx === i ? { ...c, label } : c)));

  const addCustomRow = () => setCustomRows((prev) => [...prev, newCustomRow()]);
  const updateCustomRow = (id: string, text: string) =>
    setCustomRows((prev) => prev.map((row) => (row.id === id ? { ...row, text } : row)));
  const removeCustomRow = (id: string) =>
    setCustomRows((prev) => prev.filter((row) => row.id !== id));
  const moveCustomRow = (from: number, to: number) =>
    setCustomRows((current) => {
      if (from === to || from < 0 || to < 0 || from >= current.length || to >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });

  const enableAll = () => setColumns((prev) => prev.map((c) => ({ ...c, enabled: true })));
  const disableAll = () => setColumns((prev) => prev.map((c) => ({ ...c, enabled: false })));
  const resetOrder = useCallback(() => setColumns(initialColumns), [initialColumns]);

  const updateGroupColumns = (groupKey: string, update: (columns: ExportColumn[]) => ExportColumn[]) =>
    setGroups((current) => current.map((group) => group.key === groupKey ? { ...group, columns: update(group.columns) } : group));

  const moveGroupColumn = (groupKey: string, from: number, to: number) => {
    if (from === to) return;
    updateGroupColumns(groupKey, (items) => {
      if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
      const next = [...items];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const addRowToGroups = (groupKey: string | "all") => {
    setGroups((current) => current.map((group) =>
      groupKey === "all" || group.key === groupKey
        ? { ...group, customRows: [...(group.customRows || []), newCustomRow()] }
        : group
    ));
    setChoosingRowTarget(false);
  };

  const updateGroupRow = (groupKey: string, rowId: string, text: string) =>
    setGroups((current) => current.map((group) => group.key === groupKey
      ? { ...group, customRows: (group.customRows || []).map((row) => row.id === rowId ? { ...row, text } : row) }
      : group));

  const removeGroupRow = (groupKey: string, rowId: string) =>
    setGroups((current) => current.map((group) => group.key === groupKey
      ? { ...group, customRows: (group.customRows || []).filter((row) => row.id !== rowId) }
      : group));

  const moveGroupCustomRow = (groupKey: string, from: number, to: number) => {
    if (from === to) return;
    setGroups((current) => current.map((group) => {
      if (group.key !== groupKey) return group;
      const rows = [...(group.customRows || [])];
      if (from < 0 || to < 0 || from >= rows.length || to >= rows.length) return group;
      const [moved] = rows.splice(from, 1);
      rows.splice(to, 0, moved);
      return { ...group, customRows: rows };
    }));
  };

  const handleExport = async () => {
    const config: ExportFormatConfig = {
      ...DEFAULT_FORMAT_CONFIG,
      ...initialConfig,
      sheetName: sheetName || "Data",
      orientation,
      customRows,
    };
    setIsExporting(true);
    setExportError("");
    try {
      const cleanFileName = fileName.trim().replace(/[\\/:*?"<>|]+/g, "-") || initialFileName;
      if (grouped && onExportGroups) await onExportGroups(groups, config, cleanFileName);
      else if (onExport) await onExport(columns, config, cleanFileName);
      onOpenChange(false);
    } catch (error: any) {
      // Canceling the iOS share sheet is not an export failure.
      if (error?.name !== "AbortError") setExportError(error?.message || "The file could not be exported.");
    } finally {
      setIsExporting(false);
    }
  };

  const enabledCount = grouped
    ? groups.reduce((count, group) => count + group.columns.filter((column) => column.enabled).length, 0)
    : columns.filter((c) => c.enabled).length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent onPointerDownCapture={() => { userInteracted.current = true; }} onKeyDownCapture={() => { userInteracted.current = true; }} className="max-w-lg max-h-[90vh] flex flex-col overflow-hidden p-0">
        {/* Header */}
        <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Download className="w-5 h-5 text-primary" />
            {title}
          </DialogTitle>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </DialogHeader>

        {/* Body — scrollable */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">

          <div className="space-y-1.5">
            <Label htmlFor="export-file-name" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">File name</Label>
            <div className="flex items-center gap-2">
              <Input id="export-file-name" value={fileName} onChange={(event) => setFileName(event.target.value)} placeholder="geofield-export" className="h-9" />
              <span className="text-sm text-muted-foreground">.xlsx</span>
            </div>
            <p className="text-xs text-muted-foreground">A date and time are added automatically so the file is easy to identify.</p>
          </div>

          {defaultStatus && <p role="status" className="text-sm text-primary">{defaultStatus}</p>}
          {!grouped && <Button type="button" variant="outline" onClick={async () => await setDefault()}>Set default</Button>}

          {/* Sheet name */}
          {!grouped && <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sheet Name
            </Label>
            <Input
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              placeholder="Data"
              className="h-9 max-w-xs"
            />
          </div>}

          {/* Single-sheet layout; grouped exports use each sheet’s own control. */}
          {!grouped && <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Spreadsheet Layout
            </Label>
            <button
              type="button"
              onClick={() => {
                const next = orientation === "normal" ? "transposed" : "normal";
                setOrientation(next);
              }}
              className={cn(
                "w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all",
                orientation === "transposed"
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-border bg-card hover:border-primary/30"
              )}
            >
              <div className="flex items-center gap-3">
                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                <div>
                  <p className="text-sm font-medium">
                    {orientation === "normal" ? "Records as rows" : "Parameters as rows"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {orientation === "normal"
                      ? "Each sample or measurement is one row. Press to flip."
                      : "Each parameter is one row, with records across columns. Press to flip back."}
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium rounded-full bg-muted px-2 py-1 text-muted-foreground">
                Flip
              </span>
            </button>
          </div>}

          {/* Custom rows */}
          {!grouped && <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Extra Rows Above Header
                </Label>
                <p className="text-xs text-muted-foreground mt-1">
                  Add blank spacing rows or type a title that appears above the Excel headers.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" className="gap-1 shrink-0" onClick={addCustomRow}>
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </Button>
            </div>

            {customRows.length > 0 && (
              <div className="space-y-1.5">
                {customRows.map((row, index) => (
                  <div key={row.id} className="flex items-center gap-2 px-3 py-2 rounded-xl border bg-card">
                    <ReorderButtons
                      label={`extra row ${index + 1}`}
                      index={index}
                      count={customRows.length}
                      onMove={(nextIndex) => moveCustomRow(index, nextIndex)}
                    />
                    <span className="text-xs text-muted-foreground w-12 shrink-0">Row {index + 1}</span>
                    <Input
                      value={row.text}
                      onChange={(e) => updateCustomRow(row.id, e.target.value)}
                      placeholder="Leave blank for spacing, or type a title…"
                      className="h-8 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeCustomRow(row.id)}
                      className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                      title="Remove row"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>}

          {grouped && (
            <div className="space-y-2">
              <Button type="button" variant="outline" className="w-full gap-2" onClick={() => setChoosingRowTarget((value) => !value)}>
                <Plus className="h-4 w-4" />Add Row Above Header
              </Button>
              {choosingRowTarget && (
                <div className="rounded-xl border bg-card p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Add the row to</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" size="sm" onClick={() => addRowToGroups("all")}>All sheets</Button>
                    {groups.map((group) => <Button key={group.key} type="button" size="sm" variant="outline" onClick={() => addRowToGroups(group.key)}>{group.label}</Button>)}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Workbook sheet preview / columns */}
          {grouped ? (
            <div className="space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Each sheet records a different sample type, set default for each sample type by selecting the button.</p>
              </div>
              {groups.map((group, groupIndex) => {
                const isOpen = openGroups.has(group.key);
                const groupEnabled = group.columns.filter((column) => column.enabled).length;
                return (
                  <div key={group.key} className="overflow-hidden rounded-xl border bg-card">
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-3 text-left"
                      onClick={() => setOpenGroups((current) => {
                        const next = new Set(current);
                        if (next.has(group.key)) next.delete(group.key); else next.add(group.key);
                        return next;
                      })}
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileSpreadsheet className="h-4 w-4" /></span>
                      <span className="flex-1"><span className="block text-sm font-semibold">{groupIndex + 1}. {group.label}</span><span className="block text-xs text-muted-foreground">{group.count} record{group.count === 1 ? "" : "s"} · {groupEnabled}/{group.columns.length} parameters</span></span>
                      <ChevronDown className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")} />
                    </button>
                    {isOpen && (
                      <div className="space-y-2 border-t bg-muted/20 p-3">
                        <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                          <Button type="button" variant="outline" size="sm" onClick={async () => await setDefault(group)}>Set default</Button>
                          <Button type="button" variant="outline" size="sm" onClick={() => setGroups(current => current.map(item => item.key === group.key ? { ...item, orientation: (item.orientation ?? orientation) === "normal" ? "transposed" : "normal" } : item))}>
                            {(group.orientation ?? orientation) === "normal" ? "Records as rows" : "Parameters as rows"}
                          </Button>
                          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => updateGroupColumns(group.key, (items) => items.map((item) => ({ ...item, enabled: true })))}>All</button>
                          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => updateGroupColumns(group.key, (items) => items.map((item) => ({ ...item, enabled: false })))}>None</button>
                        </div>
                        {(group.customRows || []).map((row, rowIndex) => (
                          <div key={row.id} className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-2 py-2">
                            <ReorderButtons
                              label={`${group.label} top row ${rowIndex + 1}`}
                              index={rowIndex}
                              count={(group.customRows || []).length}
                              onMove={(nextIndex) => moveGroupCustomRow(group.key, rowIndex, nextIndex)}
                            />
                            <span className="shrink-0 text-xs text-muted-foreground">Top row {rowIndex + 1}</span>
                            <Input value={row.text} onChange={(event) => updateGroupRow(group.key, row.id, event.target.value)} placeholder="Blank spacing or title text…" className="h-8" />
                            <button type="button" aria-label="Remove custom row" onClick={() => removeGroupRow(group.key, row.id)} className="rounded p-1 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        ))}
                        {group.columns.map((column, columnIndex) => (
                          <div
                            key={column.key}
                            className={cn("flex items-center gap-2 rounded-lg border px-2 py-2", column.enabled ? "bg-card" : "border-dashed opacity-60")}
                          >
                            <ReorderButtons
                              label={column.label}
                              index={columnIndex}
                              count={group.columns.length}
                              onMove={(nextIndex) => moveGroupColumn(group.key, columnIndex, nextIndex)}
                            />
                            <input value={column.label} onChange={(event) => updateGroupColumns(group.key, (items) => items.map((item, index) => index === columnIndex ? { ...item, label: event.target.value } : item))} className="min-w-0 flex-1 rounded bg-transparent px-1 text-sm outline-none focus:bg-muted" />
                            <button type="button" aria-label={column.enabled ? `Discard ${column.label}` : `Keep ${column.label}`} onClick={() => updateGroupColumns(group.key, (items) => items.map((item, index) => index === columnIndex ? { ...item, enabled: !item.enabled } : item))} className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded border-2", column.enabled ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background")}>
                              {column.enabled && <span className="text-xs">✓</span>}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {trailingSheets.map((sheet, index) => (
                <div key={sheet.label} className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground"><span className="font-medium text-foreground">{groups.length + index + 1}. {sheet.label}</span><br />{sheet.count} record{sheet.count === 1 ? "" : "s"}</div>
              ))}
            </div>
          ) : <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Columns
                <span className="ml-2 font-normal normal-case text-muted-foreground">
                  {enabledCount} / {columns.length} selected
                </span>
              </Label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={enableAll}
                  className="text-xs text-muted-foreground hover:text-foreground px-2 py-0.5 rounded hover:bg-muted transition-colors"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={disableAll}
                  className="text-xs text-muted-foreground hover:text-foreground px-2 py-0.5 rounded hover:bg-muted transition-colors"
                >
                  None
                </button>
                <button
                  type="button"
                  onClick={resetOrder}
                  className="text-xs text-muted-foreground hover:text-foreground px-2 py-0.5 rounded hover:bg-muted transition-colors flex items-center gap-1"
                  title="Reset order"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {columns.map((col, i) => (
                <div
                  key={col.key}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2 rounded-xl border transition-all",
                    col.enabled
                      ? "bg-card border-border"
                      : "bg-muted/40 border-dashed border-border/50 opacity-60"
                  )}
                >
                  <ReorderButtons
                    label={col.label}
                    index={i}
                    count={columns.length}
                    onMove={(nextIndex) => moveColumn(i, nextIndex)}
                  />

                  {/* Editable label */}
                  <input
                    value={col.label}
                    onChange={(e) => setLabel(i, e.target.value)}
                    className="flex-1 text-sm bg-transparent border-0 outline-none focus:bg-muted/50 rounded px-1.5 py-0.5 transition-colors min-w-0"
                    placeholder="Column header…"
                  />

                  <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums w-5 text-right">
                    {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleCol(i)}
                    className={cn(
                      "w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-all",
                      col.enabled
                        ? "bg-primary border-primary text-primary-foreground"
                        : "border-border bg-background"
                    )}
                    title={col.enabled ? "Hide column" : "Show column"}
                  >
                    {col.enabled && (
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 12 12">
                        <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t shrink-0 flex gap-3 justify-end bg-card">
          {exportError && <p role="alert" className="mr-auto self-center text-sm text-destructive">{exportError}</p>}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleExport} disabled={enabledCount === 0 || isExporting} className="gap-2">
            <Download className="w-4 h-4" />
            {isExporting ? "Preparing…" : exportLabel ?? "Export"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReorderButtons({
  label,
  index,
  count,
  onMove,
}: {
  label: string;
  index: number;
  count: number;
  onMove: (nextIndex: number) => void;
}) {
  return (
    <span className="flex shrink-0 flex-col overflow-hidden rounded-md border border-border bg-background shadow-sm">
      <button
        type="button"
        onClick={() => onMove(index - 1)}
        disabled={index === 0}
        className="flex h-6 w-7 items-center justify-center border-b border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-25"
        aria-label={`Move ${label} up one line`}
        title="Move up one line"
      >
        <ArrowUp className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onMove(index + 1)}
        disabled={index >= count - 1}
        className="flex h-6 w-7 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-25"
        aria-label={`Move ${label} down one line`}
        title="Move down one line"
      >
        <ArrowDown className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
