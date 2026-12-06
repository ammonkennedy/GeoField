import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { buildImportedSamples, guessImportField, IMPORT_FIELDS, IMPORT_TYPES, spreadsheetRows } from '@/lib/sample-spreadsheet-import';
import { importSampleBatch } from '@/lib/import-sample-batch';
import { assertStorageAccount, getStorageAccountId } from '@/lib/storage-account';

export function ImportSampleData({ projectId }: { projectId: string | number }) {
  const [open, setOpen] = useState(false);
  const [book, setBook] = useState<XLSX.WorkBook | null>(null);
  const [sheet, setSheet] = useState('');
  const [rows, setRows] = useState<string[][]>([]);
  const [header, setHeader] = useState(0);
  const [transposed, setTransposed] = useState(false);
  const [mappings, setMappings] = useState<string[]>([]);
  const [sampleType, setSampleType] = useState('water');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const owner = useRef<string | null>(null);
  const generation = useRef(0);
  const saving = useRef(false);
  const preview = useMemo(() => buildImportedSamples(rows, header, mappings, sampleType, projectId), [rows, header, mappings, sampleType, projectId]);
  function configure(workbook: XLSX.WorkBook, name: string, transpose: boolean, headerRow = 0) {
    const next = spreadsheetRows(workbook.Sheets[name], transpose);
    setRows(next); setSheet(name); setTransposed(transpose); setHeader(headerRow);
    const width = next.reduce((max, row) => Math.max(max, row.length), 0);
    setMappings(Array.from({ length: width }, (_, index) => guessImportField(next[headerRow]?.[index] || '')));
  }
  function close(value: boolean) {
    generation.current++;
    setOpen(value); setBook(null); setRows([]); setMappings([]); setError(''); setResult(''); setBusy(false);
    if (value) owner.current = getStorageAccountId();
  }
  async function readFile(file?: File) {
    if (!file) return;
    const token = ++generation.current;
    setBusy(true); setError(''); setResult(''); setBook(null); setRows([]);
    try {
      assertStorageAccount(owner.current);
      if (file.size > 20 * 1024 * 1024) throw new Error('Please use a spreadsheet smaller than 20 MB.');
      const bytes = await file.arrayBuffer();
      if (token !== generation.current) return;
      assertStorageAccount(owner.current);
      const workbook = XLSX.read(bytes, { type: 'array', cellDates: true });
      if (!workbook.SheetNames.length) throw new Error('The workbook has no worksheets.');
      configure(workbook, workbook.SheetNames[0], false);
      setBook(workbook);
    } catch (cause) { if (token === generation.current) setError(cause instanceof Error ? cause.message : 'Could not read this spreadsheet.'); }
    finally { if (token === generation.current) setBusy(false); }
  }
  async function save() {
    if (saving.current || !preview.payloads.length || preview.errors.length) return;
    saving.current = true;
    try {
      assertStorageAccount(owner.current);
      const count = await importSampleBatch(preview.payloads, owner.current!);
      setRows([]); setBook(null); setMappings([]);
      setError('');
      setResult(`${count} samples saved to this project on this device. They will sync when connected.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Import failed.'); }
    finally { saving.current = false; }
  }
  const selectClass = 'w-full min-w-0 rounded-md border bg-card p-2 text-sm';
  return <>
    <Button variant="outline" onClick={() => close(true)}>Import Data</Button>
    <Dialog open={open} onOpenChange={close} panelClassName="max-w-3xl">
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Import Data</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Choose a worksheet, check its column mappings, then import each row as a new sample into this project. Unmatched parameters become custom fields. Existing samples are never overwritten.</p>
        <p className="text-xs text-muted-foreground">For WGS84 UTM, include Zone (1–60 or a latitude band such as 17M), Easting and Northing. Include Hemisphere (N or S) for numeric zones or ambiguous N/S suffixes. Use separate Date (YYYY-MM-DD) and Time (HH:mm, 24-hour) columns, leaving any unknown date or time blank. Spreadsheet cell values are imported; embedded pictures, attachments and formatting are not. For mixed sample types, map a Sample Type column or import each type separately.</p>
        <input aria-label="Excel spreadsheet" type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={event => { void readFile(event.target.files?.[0]); event.target.value = ''; }} />
        {busy && <p role="status">Reading spreadsheet…</p>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {result && <p role="status">{result}</p>}
        {book && <>
          <label>Worksheet<select className={selectClass} value={sheet} onChange={event => { try { configure(book, event.target.value, transposed); setError(''); } catch (e) { setRows([]); setError(String(e)); } }}>{book.SheetNames.map(name => <option key={name}>{name}</option>)}</select></label>
          <label className="flex gap-2"><input type="checkbox" checked={transposed} onChange={event => { try { configure(book, sheet, event.target.checked); } catch (e) { setRows([]); setError(String(e)); } }} />Parameters are rows (transpose)</label>
          <label>Header row<input className={selectClass} type="number" min={1} max={Math.max(1, rows.length)} value={header + 1} onChange={event => { const value = Math.max(0, Math.min(rows.length - 1, Number(event.target.value) - 1)); configure(book, sheet, transposed, value); }} /></label>
          <label>Sample type (when no type column is provided)<select className={selectClass} value={sampleType} onChange={event => setSampleType(event.target.value)}>{Object.entries(IMPORT_TYPES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          <div className="space-y-2">{mappings.map((mapping, index) => <label key={index} className="grid grid-cols-2 gap-2 items-center text-sm">
            <span className="break-words">{rows[header]?.[index] || `Column ${index + 1}`}<small className="block text-muted-foreground break-all">{rows[header + 1]?.[index]?.slice(0, 100)}</small></span>
            <select aria-label={`Map column ${index + 1}`} className={selectClass} value={mapping} onChange={event => setMappings(values => values.map((value, column) => column === index ? event.target.value : value))}>
              <option value="custom">Custom parameter</option><option value="ignore">Do not import</option>
              {Object.entries(IMPORT_FIELDS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </label>)}</div>
          {preview.errors.slice(0, 10).map((message, index) => <p role="alert" key={index} className="text-destructive text-sm">{message}</p>)}
          <h3 className="font-semibold">Preview: {preview.payloads.length} samples</h3>
          <div className="max-h-56 overflow-auto space-y-2 text-sm">{preview.payloads.slice(0, 10).map((sample, index) => <div key={index} className="rounded border p-2">
            <strong>{sample.sampleId}</strong> · {IMPORT_TYPES[sample.sampleType as keyof typeof IMPORT_TYPES]}
            <div className="break-words">{Object.entries(sample.fields).filter(([key]) => key !== 'customParams').map(([key, value]) => `${IMPORT_FIELDS[key] || key}: ${value}`).join(' · ')}</div>
            {sample.fields.customParams?.map((field: {label: string; value: string}, i: number) => <div key={i}>{field.label}: {field.value} (custom)</div>)}
            {sample.notes && <div>Notes: {sample.notes}</div>}
          </div>)}</div>
          <p className="text-xs text-muted-foreground">Importing the same rows again creates additional samples. Fields that do not belong to a row’s sample type become custom parameters.</p>
          <Button onClick={save} disabled={busy || !preview.payloads.length || !!preview.errors.length}>Import {preview.payloads.length} samples</Button>
        </>}
        <Button variant="outline" onClick={() => close(false)}>Close</Button>
      </DialogContent>
    </Dialog>
  </>;
}
