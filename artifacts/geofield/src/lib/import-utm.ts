import { parseCoords, utmToLatLng } from './utm.ts';

/** WGS84 UTM accepts numeric zones and latitude-band notation, with ambiguity checks. */
export function importedUTMLocation(fields: Record<string, unknown>): string | null {
  const keys = ['utmZone', 'utmEasting', 'utmNorthing', 'utmHemisphere'];
  if (!keys.some(key => fields[key] != null && String(fields[key]).trim())) return null;
  const zoneText = String(fields.utmZone ?? '').trim();
  const zoneMatch = /^(\d{1,2})(?:\s*([C-HJ-NP-X]))?$/i.exec(zoneText);
  const hemisphereText = String(fields.utmHemisphere ?? '').trim().toUpperCase();
  const explicitHemisphere = ({ N: 'N', NORTH: 'N', NORTHERN: 'N', S: 'S', SOUTH: 'S', SOUTHERN: 'S' } as Record<string, 'N' | 'S'>)[hemisphereText];
  if (!zoneMatch) throw new Error('Use UTM zone 1–60, optionally followed by a latitude band, such as 17M.');
  const band = zoneMatch[2]?.toUpperCase();
  // N/S suffixes are also used as hemisphere notation. Require the separate
  // hemisphere for these ambiguous suffixes; all other valid bands are unambiguous.
  const bandHemisphere = band && !['N', 'S'].includes(band) ? (band <= 'M' ? 'S' : 'N') : undefined;
  if (hemisphereText && !explicitHemisphere) throw new Error('UTM Hemisphere must be N or S (Northern or Southern).');
  if (bandHemisphere && explicitHemisphere && bandHemisphere !== explicitHemisphere) throw new Error('The UTM latitude band disagrees with the Hemisphere column.');
  const hemisphere = explicitHemisphere ?? bandHemisphere;
  if (!hemisphere) throw new Error('UTM coordinates need a Hemisphere column containing N or S when the zone is numeric or ends in N/S.');
  // A suffix S with explicit North is latitude band S; with explicit South it is hemisphere notation.
  const validateBand = band && (bandHemisphere || (band === 'S' && hemisphere === 'N'));
  if (band === 'N' && hemisphere === 'S') throw new Error('Zone suffix N disagrees with Southern Hemisphere.');
  const number = (value: unknown) => {
    const text = String(value ?? '').trim();
    if (!text) return NaN;
    // Allow standard thousands separators, but do not reinterpret decimal commas.
    return Number(/^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text);
  };
  const [lat, lon] = utmToLatLng(Number(zoneMatch[1]), hemisphere, number(fields.utmEasting), number(fields.utmNorthing));
  if (validateBand) {
    const index = 'CDEFGHJKLMNPQRSTUVWX'.indexOf(band!);
    const lower = -80 + index * 8, upper = band === 'X' ? 84 : lower + 8;
    if (lat < lower - 0.00002 || lat > upper + 0.00002) throw new Error('The UTM coordinates fall outside the supplied latitude band. Check the zone, northing and band.');
  }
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
