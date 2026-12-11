import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { buildImportedSamples, guessImportField, IMPORT_FIELDS, IMPORT_TYPES, spreadsheetRows } from '@/lib/sample-spreadsheet-import';
import { importSampleBatch } from '@/lib/import-sample-batch';
import { assertStorageAccount, getStorageAccountId } from '@/lib/storage-account';

import { buildImportedMeasurements, guessMeasurementField, MEASUREMENT_IMPORT_FIELDS } from '@/lib/measurement-spreadsheet-import';
import { loadMeasurements, saveMeasurements } from '@/lib/strike-dip-measurements';

type ImportKind = 'samples' | 'measurements';

export function ImportSampleData({ projectId }: { projectId: string | number }) {
  const [open, setOpen] = useState(false);
  const [book, setBook] = useState<XLSX.WorkBook | null>(null);
  const [kind, setKind] = useState<ImportKind | null>(null);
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
  const measurementPreview = useMemo(() => buildImportedMeasurements(rows, header, mappings, projectId), [rows, header, mappings, projectId]);
  const errors = kind === 'measurements' ? measurementPreview.errors : preview.errors;
  const count = kind === 'measurements' ? measurementPreview.records.length : preview.payloads.length;
  function configure(workbook: XLSX.WorkBook, name: string, transpose: boolean, headerRow = 0, target = kind) {
    const next = spreadsheetRows(workbook.Sheets[name], transpose);
    setRows(next); setSheet(name); setTransposed(transpose); setHeader(headerRow);
    const width = next.reduce((max, row) => Math.max(max, row.length), 0);
    const guess = target === 'measurements' ? guessMeasurementField : guessImportField;
    setMappings(Array.from({ length: width }, (_, index) => guess(next[headerRow]?.[index] || '')));
  }
  function close(value: boolean) {
    generation.current++;
    setOpen(value); setKind(null); setBook(null); setRows([]); setMappings([]); setError(''); setResult(''); setBusy(false);
    if (value) owner.current = getStorageAccountId();
  }
  async function readFile(file?: File) {
    if (!file) return;
    const token = ++generation.current;
    setBusy(true); setKind(null); setError(''); setResult(''); setBook(null); setRows([]);
    try {
      assertStorageAccount(owner.current);
      if (file.size > 20 * 1024 * 1024) throw new Error('Please use a spreadsheet smaller than 20 MB.');
      const bytes = await file.arrayBuffer();
      if (token !== generation.current) return;
      assertStorageAccount(owner.current);
      const workbook = XLSX.read(bytes, { type: 'array', cellDates: true });
      if (!workbook.SheetNames.length) throw new Error('The workbook has no worksheets.');
      setBook(workbook);
    } catch (cause) { if (token === generation.current) setError(cause instanceof Error ? cause.message : 'Could not read this spreadsheet.'); }
    finally { if (token === generation.current) setBusy(false); }
  }
  function chooseKind(target: ImportKind) {
    if (!book) return;
    try {
      configure(book, book.SheetNames[0], false, 0, target);
      setKind(target);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read this worksheet.');
    }
  }
  async function save() {
    if (saving.current || !kind || !count || errors.length) return;
    const token = generation.current;
    saving.current = true;
    try {
      assertStorageAccount(owner.current);
      if (kind === 'measurements') {
        const now = new Date().toISOString();
        await saveMeasurements([...loadMeasurements(true), ...measurementPreview.records.map(record => ({
          ...record, id: crypto.randomUUID(), createdAt: now, updatedAt: now,
        }))]);
      } else {
        await importSampleBatch(preview.payloads, owner.current!);
      }
      if (token !== generation.current) return;
      setRows([]); setBook(null); setMappings([]);
      setError('');
      setResult(`${count} ${kind} saved to this project on this device. They will sync when connected.`);
    } catch (cause) { if (token === generation.current) setError(cause instanceof Error ? cause.message : 'Import failed.'); }
    finally { saving.current = false; }
  }
  const selectClass = 'w-full min-w-0 rounded-md border bg-card p-2 text-sm';
  return <>
    <Button variant="outline" onClick={() => close(true)}>Import Data</Button>
    <Dialog open={open} onOpenChange={close} panelClassName="max-w-3xl">
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{book && !kind ? 'Which type of data are you importing?' : 'Import Data'}</DialogTitle></DialogHeader>
        {book && !kind ? <div className="flex flex-wrap gap-2 py-4">
          <Button variant="outline" onClick={() => chooseKind('samples')}>Samples</Button>
          <Button variant="outline" onClick={() => chooseKind('measurements')}>Measurements</Button>
        </div> : <>
        <p className="text-sm text-muted-foreground">{kind === 'samples'
          ? 'Choose a worksheet, check its column mappings, then import each row as a new sample into this project. Unmatched parameters become custom fields. Existing samples are never overwritten.'
          : kind === 'measurements'
            ? 'Choose a worksheet and map strike and dip for planes or azimuth and plunge for lineations.'
            : 'Choose a spreadsheet to import into this project.'}</p>
        <input
          aria-label="Excel spreadsheet"
          type="file"
          accept=".xlsx,.xls,.csv"
          className="max-w-full file:mr-2 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-input file:bg-background file:px-4 file:py-2 file:font-medium file:text-foreground hover:file:bg-muted disabled:file:cursor-not-allowed disabled:file:opacity-50"
          disabled={busy}
          onChange={event => { void readFile(event.target.files?.[0]); event.target.value = ''; }}
        />
        </>}
        {busy && <p role="status">Reading spreadsheet…</p>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {result && <p role="status">{result}</p>}
        {book && kind && <>
          <label>Worksheet<select className={selectClass} value={sheet} onChange={event => { try { configure(book, event.target.value, transposed); setError(''); } catch (e) { setRows([]); setError(String(e)); } }}>{book.SheetNames.map(name => <option key={name}>{name}</option>)}</select></label>
          <label className="flex gap-2"><input type="checkbox" checked={transposed} onChange={event => { try { configure(book, sheet, event.target.checked); } catch (e) { setRows([]); setError(String(e)); } }} />Parameters are rows (transpose)</label>
          <label>Header row<input className={selectClass} type="number" min={1} max={Math.max(1, rows.length)} value={header + 1} onChange={event => { const value = Math.max(0, Math.min(rows.length - 1, Number(event.target.value) - 1)); configure(book, sheet, transposed, value); }} /></label>
          {kind === 'samples' && <label>Sample type (when no type column is provided)<select className={selectClass} value={sampleType} onChange={event => setSampleType(event.target.value)}>{Object.entries(IMPORT_TYPES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>}
          <div className="space-y-2">{mappings.map((mapping, index) => <label key={index} className="grid grid-cols-2 gap-2 items-center text-sm">
            <span className="break-words">{rows[header]?.[index] || `Column ${index + 1}`}<small className="block text-muted-foreground break-all">{rows[header + 1]?.[index]?.slice(0, 100)}</small></span>
            <select aria-label={`Map column ${index + 1}`} className={selectClass} value={mapping} onChange={event => setMappings(values => values.map((value, column) => column === index ? event.target.value : value))}>
              {kind === 'samples' && <option value="custom">Custom parameter</option>}<option value="ignore">Do not import</option>
              {Object.entries(kind === 'measurements' ? MEASUREMENT_IMPORT_FIELDS : IMPORT_FIELDS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </label>)}</div>
          {errors.slice(0, 10).map((message, index) => <p role="alert" key={index} className="text-destructive text-sm">{message}</p>)}
          <h3 className="font-semibold">Preview: {count} {kind}</h3>
          {kind === 'samples' && <div className="max-h-56 overflow-auto space-y-2 text-sm">{preview.payloads.slice(0, 10).map((sample, index) => <div key={index} className="rounded border p-2">
            <strong>{sample.sampleId}</strong> · {IMPORT_TYPES[sample.sampleType as keyof typeof IMPORT_TYPES]}
            <div className="break-words">{Object.entries(sample.fields).filter(([key]) => key !== 'customParams').map(([key, value]) => `${IMPORT_FIELDS[key] || key}: ${value}`).join(' · ')}</div>
            {sample.fields.customParams?.map((field: {label: string; value: string}, i: number) => <div key={i}>{field.label}: {field.value} (custom)</div>)}
            {sample.notes && <div>Notes: {sample.notes}</div>}
          </div>)}</div>}
          {kind === 'measurements' && <div className="max-h-56 overflow-auto space-y-2 text-sm">
            {measurementPreview.records.slice(0, 10).map((measurement, index) => (
              <div key={index} className="rounded border p-2">
                <strong>{measurement.label}</strong> · {measurement.measurementType === 'plane'
                  ? `Strike ${measurement.strike}° / Dip ${measurement.dip}°`
                  : `Azimuth ${measurement.trendDegrees}° / Plunge ${measurement.plungeDegrees}°`}
              </div>
            ))}
          </div>}
          <Button onClick={save} disabled={busy || !count || !!errors.length}>Import {count} {kind}</Button>
        </>}
        <Button variant="outline" onClick={() => close(false)}>Close</Button>
      </DialogContent>
    </Dialog>
  </>;
}
