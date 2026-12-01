import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importedUTMLocation } from '../src/lib/import-utm.ts';
import { latLngToUTM, parseCoords } from '../src/lib/utm.ts';
import { buildImportedSamples, guessImportField } from '../src/lib/sample-spreadsheet-import.ts';

test('imported UTM populates GPS location for sheets and maps in both hemispheres', () => {
  for (const [lat, lon] of [[40, -111], [-1, -78]]) {
    const utm = latLngToUTM(lat, lon);
    const rows = [['Sample ID', 'UTM Zone', 'UTM Easting (mE)', 'UTM Northing (mN)', 'Hemisphere'],
      ['one', String(utm.zone), utm.easting.toLocaleString('en-US'), String(utm.northing), utm.hemisphere]];
    const result = buildImportedSamples(rows, 0, rows[0].map(guessImportField), 'water', 'project');
    assert.deepEqual(result.errors, []);
    const coords = parseCoords(result.payloads[0].fields.location)!;
    assert.ok(Math.abs(coords[0] - lat) < .00002);
    assert.ok(Math.abs(coords[1] - lon) < .00002);
    assert.equal(result.payloads[0].fields.customParams, undefined);
  }
});
test('incomplete, ambiguous, invalid or conflicting coordinates are not guessed', () => {
  assert.equal(importedUTMLocation({}), null);
  assert.throws(() => importedUTMLocation({ utmZone: 17, utmEasting: 500000, utmNorthing: 1000 }), /Hemisphere/);
  assert.throws(() => importedUTMLocation({ utmZone: 17, utmEasting: '', utmNorthing: 1000, utmHemisphere: 'N' }));
  assert.throws(() => importedUTMLocation({ utmZone: 61, utmEasting: 500000, utmNorthing: 1000, utmHemisphere: 'N' }));
  assert.throws(() => importedUTMLocation({ utmZone: 17, utmEasting: 500000, utmNorthing: 1000, utmHemisphere: 'N', location: '40, -111' }), /disagree/);
});
test('older imports recover into the edit draft without mutating data or replacing GPS', async () => {
  const { recoverImportedUTM } = await import('../src/lib/import-utm.ts');
  const utm = latLngToUTM(-1, -78);
  const fields = { customParams: [{label:'UTM Zone',value:utm.zone},{label:'UTM Easting (mE)',value:utm.easting},{label:'UTM Northing (mN)',value:utm.northing},{label:'Hemisphere',value:'S'}] };
  const before = JSON.stringify(fields);
  assert.ok(parseCoords(recoverImportedUTM(fields).location));
  assert.equal(JSON.stringify(fields), before);
  const existing = {...fields, location:'40, -111'};
  assert.equal(recoverImportedUTM(existing), existing);
  const incomplete = { utmZone: 17 };
  assert.equal(recoverImportedUTM(incomplete), incomplete);
});
test('17M accepts Southern Hemisphere or derives it from the unambiguous band', () => {
  const utm = latLngToUTM(-1, -81);
  const fields = { utmZone: '17M', utmEasting: utm.easting, utmNorthing: utm.northing };
  for (const suffix of [{}, {utmHemisphere:'S'}]) {
    const coords = parseCoords(importedUTMLocation({...fields,...suffix}))!;
    assert.ok(Math.abs(coords[0] + 1) < .00002);
    assert.ok(Math.abs(coords[1] + 81) < .00002);
  }
  assert.throws(() => importedUTMLocation({...fields,utmHemisphere:'N'}), /disagrees/);
  assert.throws(() => importedUTMLocation({...fields,utmZone:'17I',utmHemisphere:'S'}), /zone/);
  assert.throws(() => importedUTMLocation({...fields,utmZone:'17L'}), /outside/);
});
test('latitude band S is Northern when explicitly declared and is not guessed without a hemisphere', () => {
  const utm = latLngToUTM(35, -81);
  const fields = {utmZone:'17S',utmEasting:utm.easting,utmNorthing:utm.northing};
  assert.ok(parseCoords(importedUTMLocation({...fields,utmHemisphere:'N'}))![0] > 0);
  assert.throws(() => importedUTMLocation(fields), /Hemisphere/);
});
