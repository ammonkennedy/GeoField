import { parseCoords, utmToLatLng } from './utm.ts';

/** UTM values use WGS84 and require an explicit hemisphere; latitude bands are not hemisphere letters. */
export function importedUTMLocation(fields: Record<string, unknown>): string | null {
  const keys = ['utmZone', 'utmEasting', 'utmNorthing', 'utmHemisphere'];
  if (!keys.some(key => fields[key] != null && String(fields[key]).trim())) return null;
  const zoneText = String(fields.utmZone ?? '').trim();
  const zoneMatch = /^(\d{1,2})(?:\s*([NS]))?$/i.exec(zoneText);
  const hemisphereText = String(fields.utmHemisphere ?? '').trim().toUpperCase();
  const hemisphere = ({ N: 'N', NORTH: 'N', NORTHERN: 'N', S: 'S', SOUTH: 'S', SOUTHERN: 'S' } as Record<string, 'N' | 'S'>)[hemisphereText];
  // Require a separate hemisphere column: "17S" can mean a latitude band, not Southern.
  if (!hemisphere) throw new Error('UTM coordinates need a Hemisphere column containing N or S (Northern or Southern). Do not infer hemisphere from a zone latitude-band letter.');
  if (!zoneMatch) throw new Error('Use a numeric UTM zone from 1 to 60.');
  if (zoneMatch[2] && zoneMatch[2].toUpperCase() !== hemisphere) throw new Error('Use a numeric UTM Zone and a separate Hemisphere column to avoid ambiguous zone letters.');
  const number = (value: unknown) => {
    const text = String(value ?? '').trim();
    if (!text) return NaN;
    // Allow standard thousands separators, but do not reinterpret decimal commas.
    return Number(/^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text);
  };
  const [lat, lon] = utmToLatLng(Number(zoneMatch[1]), hemisphere, number(fields.utmEasting), number(fields.utmNorthing));
  const existing = parseCoords(fields.location);
  if (fields.location && !existing) throw new Error('GPS Location must be coordinates when UTM coordinates are also supplied.');
  if (existing) {
    const north = (existing[0] - lat) * 111320;
    const east = (existing[1] - lon) * 111320 * Math.cos(lat * Math.PI / 180);
    if (Math.hypot(north, east) > 20) throw new Error('GPS and UTM coordinates disagree. Correct them or import only one coordinate system.');
    return String(fields.location);
  }
  return `${lat.toFixed(7)}, ${lon.toFixed(7)}`;
}

/** Recover an older import when opening its editor; saving remains an explicit user action. */
export function recoverImportedUTM(fields: Record<string, any>): Record<string, any> {
  if (fields.location) return fields;
  const recovered = { ...fields };
  const aliases: Record<string, string> = {
    utmzone: 'utmZone', zone: 'utmZone', hemisphere: 'utmHemisphere', utmhemisphere: 'utmHemisphere',
    easting: 'utmEasting', eastingm: 'utmEasting', utmeasting: 'utmEasting', utmeastingm: 'utmEasting', utmeastingme: 'utmEasting',
    northing: 'utmNorthing', northingm: 'utmNorthing', utmnorthing: 'utmNorthing', utmnorthingm: 'utmNorthing', utmnorthingmn: 'utmNorthing',
  };
  if (Array.isArray(fields.customParams)) for (const param of fields.customParams) {
    const key = aliases[String(param?.label ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')];
    if (!key || param?.value == null || !String(param.value).trim()) continue;
    if (recovered[key] != null && String(recovered[key]).trim() && String(recovered[key]) !== String(param.value)) return fields;
    recovered[key] = param.value;
  }
  try {
    const location = importedUTMLocation(recovered);
    return location ? { ...fields, location } : fields;
  } catch { return fields; } // Leave incomplete/ambiguous original values intact for manual correction.
}
