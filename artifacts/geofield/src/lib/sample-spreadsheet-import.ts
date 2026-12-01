import { importedUTMLocation } from "./import-utm.ts";
import { combineSpreadsheetDateTime } from "./spreadsheet-date-time.ts";
import * as XLSX from 'xlsx';
import { FIELD_LABELS, sampleFieldApplies } from './export-config.ts';
import type { QueuedSample } from './offline-queue.ts';

export const IMPORT_TYPES = { water: 'Water', rock: 'Rock', soil_sand: 'Soil / Sediment', air: 'Air', other: 'Other' };
const normalize = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
export const IMPORT_FIELDS: Record<string, string> = {
  sampleId: 'Sample ID / Label', sampleType: 'Sample Type', notes: 'Field Notes', latitude: 'Latitude', longitude: 'Longitude',
  ...Object.fromEntries(Object.entries(FIELD_LABELS).filter(([key]) => Object.keys(IMPORT_TYPES).some(type => sampleFieldApplies(type, key)))),
  importDate: 'Collection Date', importTime: 'Collection Time', collectionDate: 'Collection Date & Time (legacy)',
  utmZone: 'UTM Zone', utmEasting: 'UTM Easting', utmNorthing: 'UTM Northing', utmHemisphere: 'UTM Hemisphere',
};
export function guessImportField(header: string) {
  if (/^(?:do|dissolved\s*oxygen)\s*%$/i.test(header.trim())) return 'custom';
  if (/^(?:do|dissolved\s*oxygen)\s*\(?mg\s*\/\s*l\)?$/i.test(header.trim())) return 'do';
  const name = normalize(header);
  if (['easting', 'eastingm', 'eastingme', 'utmeasting', 'utmeastingm', 'utmeastingme'].includes(name)) return 'utmEasting';
  if (['northing', 'northingm', 'northingmn', 'utmnorthing', 'utmnorthingm', 'utmnorthingmn'].includes(name)) return 'utmNorthing';
  if (['zone', 'utmzone'].includes(name)) return 'utmZone';
  if (['hemisphere', 'utmhemisphere'].includes(name)) return 'utmHemisphere';
  if (['sampleid', 'sampleidlabel', 'samplename', 'name'].includes(name)) return 'sampleId';
  if (['notes', 'fieldnotes'].includes(name)) return 'notes';
  if (['date', 'collectiondate', 'sampledate'].includes(name)) return 'importDate';
  if (['time', 'collectiontime', 'sampletime'].includes(name)) return 'importTime';
  if (['datetime', 'collectiondatetime'].includes(name)) return 'collectionDate';
  if (['project', 'dataset', 'folder'].includes(name)) return 'ignore';
  return Object.entries(IMPORT_FIELDS).find(([key, label]) => normalize(key) === name || normalize(label) === name)?.[0] ?? 'custom';
}
export function spreadsheetRows(sheet: XLSX.WorkSheet, transposed = false): string[][] {
  const range = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']) : null;
  if (range && (range.e.r + 1 > 10000 || range.e.c + 1 > 1000 || (range.e.r + 1) * (range.e.c + 1) > 500000)) {
    throw new Error('This worksheet is too large to preview safely. Split it into smaller worksheets.');
  }
  const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '', blankrows: true });
  const rows = raw.map(row => row.map(value => {
    if (value instanceof Date && Number.isFinite(value.getTime())) {
      // Excel dates are wall-clock values, not timezone-tagged timestamps.
      const pad = (number: number) => String(number).padStart(2, '0');
      return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
    }
    return String(value ?? '');
  }));
  if (!transposed) return rows;
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return Array.from({ length: width }, (_, index) => rows.map(row => String(row[index] ?? '')));
}
export function buildImportedSamples(rows: string[][], headerIndex: number, mappings: string[], defaultType: string, folderId: string | number) {
  const headers = rows[headerIndex] ?? [];
  const payloads: QueuedSample['payload'][] = [];
  const errors: string[] = [];
  const explicit = mappings.filter(key => !['custom', 'ignore'].includes(key));
  if (new Set(explicit).size !== explicit.length) return { payloads, errors: ['Map each built-in field only once. Use custom parameters for repeated readings.'] };
  for (let index = headerIndex + 1; index < rows.length; index++) {
    const row = rows[index];
    if (!row.some(value => String(value ?? '').trim())) continue;
    const valueFor = (key: string) => String(row[mappings.indexOf(key)] ?? '').trim();
    const typeValue = valueFor('sampleType');
    const aliases: Record<string, string> = { water: 'water', rock: 'rock', soil: 'soil_sand', soilsand: 'soil_sand', soilsediment: 'soil_sand', air: 'air', other: 'other' };
    const type = typeValue ? aliases[normalize(typeValue)] : defaultType;
    if (!type || !(type in IMPORT_TYPES)) { errors.push(`Row ${index + 1}: unknown sample type "${typeValue}".`); continue; }
    const fields: Record<string, unknown> = {};
    const customParams: { label: string; value: string }[] = [];
    mappings.forEach((key, column) => {
      const value = String(row[column] ?? '');
      if (!value.trim() || key === 'ignore' || ['sampleId', 'sampleType', 'notes', 'latitude', 'longitude', 'importDate', 'importTime'].includes(key)) return;
      if (key !== 'custom' && sampleFieldApplies(type, key)) fields[key] = value;
      else customParams.push({ label: String(headers[column] || `Column ${column + 1}`).trim(), value });
    });
    const latitude = valueFor('latitude'), longitude = valueFor('longitude');
    if (latitude || longitude) {
      const lat = Number(latitude), lon = Number(longitude);
      if (!latitude || !longitude || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        errors.push(`Row ${index + 1}: provide valid decimal latitude and longitude together.`); continue;
      }
      if (fields.location) {
        errors.push(`Row ${index + 1}: map either GPS Location or latitude/longitude, not both.`); continue;
      }
      fields.location = `${lat}, ${lon}`;
    }
    try {
      const location = importedUTMLocation(fields);
      if (location) fields.location = location;
    } catch (error) {
      errors.push(`Row ${index + 1}: ${error instanceof Error ? error.message : error}`); continue;
    }
    const date = valueFor('importDate'), time = valueFor('importTime');
    if (date || time) {
      if (fields.collectionDate) { errors.push(`Row ${index + 1}: use separate Date/Time or the legacy combined column, not both.`); continue; }
      try { fields.collectionDate = combineSpreadsheetDateTime(date, time); }
      catch (error) { errors.push(`Row ${index + 1}: ${error instanceof Error ? error.message : error}`); continue; }
    }
    if (customParams.length) fields.customParams = customParams;
    payloads.push({ sampleType: type, sampleId: valueFor('sampleId') || `Imported sample ${index + 1}`, folderId, notes: valueFor('notes'), fields });
  }
  return { payloads, errors };
}
