import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { spreadsheetDateTime, combineSpreadsheetDateTime, separateDateColumns } from '../src/lib/spreadsheet-date-time.ts';
import { getSampleColumns, sampleToDataRow, strikeDipToDataRow, STRIKE_DIP_COLUMNS, buildStyledWorksheet, DEFAULT_FORMAT_CONFIG } from '../src/lib/export-config.ts';
import { buildImportedSamples, guessImportField, spreadsheetRows } from '../src/lib/sample-spreadsheet-import.ts';
import { applyDefaultColumns } from '../src/lib/export-defaults.ts';

test('all sample types round-trip separate date/time cells in normal and transposed sheets', () => {
  for (const sampleType of ['water', 'rock', 'soil_sand', 'air', 'other']) {
    const sample = { sampleId: 'A', sampleType, fields: { collectionDate: '2026-11-30T14:40' } } as any;
    const before = JSON.stringify(sample);
    const columns = getSampleColumns([sample]).filter(c => ['_sampleId', 'field_collectionDate', 'field_collectionTime'].includes(c.key));
    assert.deepEqual(columns.map(c => c.label), ['Sample ID', 'Collection Date', 'Collection Time']);
    for (const orientation of ['normal', 'transposed'] as const) {
      const worksheet = buildStyledWorksheet(columns, [sampleToDataRow(sample, '')], { ...DEFAULT_FORMAT_CONFIG, orientation });
      const rows = spreadsheetRows(worksheet, orientation === 'transposed');
      assert.deepEqual(rows[1].slice(-3), ['A', '2026-11-30', '14:40']);
      const imported = buildImportedSamples(rows, 0, rows[0].map(guessImportField), sampleType, 'p');
      assert.deepEqual(imported.errors, []);
      assert.equal(imported.payloads[0].fields.collectionDate, '2026-11-30T14:40');
    }
    assert.equal(JSON.stringify(sample), before);
  }
});
test('measurements export two cells and old defaults keep their order and visibility', () => {
  const measurement = { date: '2026-11-30T00:00', measurementType: 'lineation' } as any;
  const row = strikeDipToDataRow(measurement, 0, '');
  assert.equal(row.date, '2026-11-30');
  assert.equal(row.time, '00:00');
  const prefs = applyDefaultColumns(STRIKE_DIP_COLUMNS, [{ key: 'date', label: 'Date & Time', enabled: false }]);
  assert.deepEqual(prefs.slice(0, 2).map(({ key, label, enabled }) => ({ key, label, enabled })), [
    { key: 'date', label: 'Date', enabled: false }, { key: 'time', label: 'Time', enabled: false },
  ]);
  assert.equal(separateDateColumns(separateDateColumns(STRIKE_DIP_COLUMNS)).length, STRIKE_DIP_COLUMNS.length);
});
test('date/time parsing supports Excel time fractions and rejects missing, conflicting or invalid dates', () => {
  assert.equal(combineSpreadsheetDateTime('2026-11-30', '0.5'), '2026-11-30T12:00:00');
  assert.equal(combineSpreadsheetDateTime('2026-11-30T00:00:00', '1899-12-30T14:40:00'), '2026-11-30T14:40:00');
  assert.throws(() => combineSpreadsheetDateTime('2026-02-30', '14:40'));
  assert.throws(() => combineSpreadsheetDateTime('2026-11-30', '24:00'));
  assert.equal(combineSpreadsheetDateTime('', '14:40'), 'T14:40');
  assert.equal(combineSpreadsheetDateTime('2026-11-30', ''), '2026-11-30');
  assert.deepEqual(spreadsheetDateTime('T14:40'), { date: '', time: '14:40' });
  const legacy = buildImportedSamples([['Collection Date & Time'], ['2026-11-30T14:40']], 0, ['collectionDate'], 'water', 'p');
  assert.equal(legacy.payloads[0].fields.collectionDate, '2026-11-30T14:40');
  const conflict = buildImportedSamples([['Date', 'Time', 'Date & Time'], ['2026-11-30', '14:40', '2026-11-30T15:40']], 0, ['importDate', 'importTime', 'collectionDate'], 'water', 'p');
  assert.equal(conflict.errors.length, 1);
  assert.deepEqual(spreadsheetDateTime(''), { date: '', time: '' });
  assert.deepEqual(spreadsheetDateTime('2026-11-30'), { date: '2026-11-30', time: '' });
});
test('native Excel date/time cell types are read without changing their wall-clock values', () => {
  const sheet = XLSX.utils.aoa_to_sheet([['Date', 'Time'], [new Date(2026, 10, 30), 0.5]], { cellDates: true });
  sheet.B2.z = 'hh:mm';
  const rows = spreadsheetRows(sheet);
  const imported = buildImportedSamples(rows, 0, rows[0].map(guessImportField), 'rock', 'p');
  assert.deepEqual(imported.errors, []);
  assert.equal(imported.payloads[0].fields.collectionDate, '2026-11-30T12:00:00');
});

test('blank cells and rows remain empty while partial samples import', () => {
  const result = buildImportedSamples([['Name','Date','Time','pH'], ['A','2026-11-30','','0'], ['B','','14:40',''], ['C','','',''], ['','','','']], 0, ['sampleId','importDate','importTime','ph'], 'water','p');
  assert.deepEqual(result.errors, []);
  assert.equal(result.payloads.length, 3);
  assert.equal(result.payloads[0].fields.collectionDate, '2026-11-30');
  assert.equal(result.payloads[0].fields.ph, '0');
  assert.equal(result.payloads[1].fields.collectionDate, 'T14:40');
  assert.equal(result.payloads[1].fields.ph, undefined);
  assert.equal(result.payloads[2].fields.collectionDate, undefined);
  assert.equal(guessImportField('DO %'), 'custom');
  assert.equal(guessImportField('DO mg/L'), 'do');
});
