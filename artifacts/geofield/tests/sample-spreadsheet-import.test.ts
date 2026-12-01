import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { buildImportedSamples, guessImportField, spreadsheetRows } from '../src/lib/sample-spreadsheet-import.ts';

test('Excel round trip imports mapped fields and unknown parameters without changing source data', () => {
  const rows = [['Sample ID', 'Water Source', 'pH Level', 'New parameter', 'Field Notes', 'Latitude', 'Longitude'],
    ['W-1', 'Spring', 0, 42, 'first reading', 0, -78], ['W-2', 'River', 7.2, '', 'second', 1, -79]];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Water');
  const loaded = XLSX.read(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  const data = spreadsheetRows(loaded.Sheets.Water);
  const result = buildImportedSamples(data, 0, data[0].map(guessImportField), 'water', 'project');
  assert.deepEqual(result.errors, []);
  assert.equal(result.payloads.length, 2);
  assert.equal(result.payloads[0].fields.ph, '0');
  assert.equal(result.payloads[0].fields.location, '0, -78');
  assert.equal(result.payloads[0].notes, 'first reading');
  assert.equal(result.payloads[0].folderId, 'project');
  assert.deepEqual(result.payloads[0].fields.customParams, [{ label: 'New parameter', value: '42' }]);
  assert.equal(result.payloads[1].fields.customParams, undefined);
});
test('mixed types, duplicates, blank rows and transposed worksheets retain values', () => {
  const sheet = XLSX.utils.aoa_to_sheet([['Sample ID', 'a', 'b'], ['Sample Type', 'water', 'rock'], ['Water Source', 'Snow', 'Ice'], ['Extra', '1', '2'], ['Extra', '3', '4']]);
  const rows = spreadsheetRows(sheet, true);
  const result = buildImportedSamples([...rows, []], 0, rows[0].map(guessImportField), 'other', -5);
  assert.equal(result.payloads.length, 2);
  assert.equal(result.payloads[1].sampleType, 'rock');
  assert.deepEqual(result.payloads[1].fields.customParams, [{ label: 'Water Source', value: 'Ice' }, { label: 'Extra', value: '2' }, { label: 'Extra', value: '4' }]);
  assert.equal(result.payloads[0].folderId, -5);
});
test('invalid types, repeated destinations and incomplete coordinates block confirmation', () => {
  assert.ok(buildImportedSamples([['a', 'b'], ['x', 'y']], 0, ['sampleId', 'sampleId'], 'water', 'p').errors.length);
  assert.ok(buildImportedSamples([['Type'], ['Unknown']], 0, ['sampleType'], 'water', 'p').errors.length);
  assert.ok(buildImportedSamples([['Latitude'], ['32']], 0, ['latitude'], 'water', 'p').errors.length);
});
test('numeric precision is not reduced to display formatting and Excel dates remain editable', () => {
  const sheet = XLSX.utils.aoa_to_sheet([['Value', 'Date'], [1.234567, new Date(2026, 10, 30, 14, 40)]], { cellDates: true });
  sheet.A2.z = '0.00';
  const rows = spreadsheetRows(sheet);
  assert.equal(rows[1][0], '1.234567');
  assert.equal(rows[1][1], '2026-11-30T14:40:00');
});
