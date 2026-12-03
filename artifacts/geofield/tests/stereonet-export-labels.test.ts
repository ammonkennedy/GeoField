import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stereonetExportLabels } from '../src/lib/stereonet/export-labels.ts';
test('labels count plotted records once and describe each structure type', () => {
 assert.deepEqual(stereonetExportLabels([{feature:'Fault plane'}, {feature:'Bedding'}, {feature:'Fault plane'}]), ['Measurements: 3', 'Structure types:', 'Fault plane (n = 2)', 'Bedding (n = 1)']);
});
test('empty selections and unnamed types are explicit', () => {
 assert.deepEqual(stereonetExportLabels([]), ['Measurements: 0', 'Structure types: None']);
 assert.equal(stereonetExportLabels([{feature:''}])[2], 'Other (n = 1)');
});
test('long custom structure names wrap without being lost', () => {
 const feature = 'Long custom structure '.repeat(15).trim();
 const lines = stereonetExportLabels([{feature}]).slice(2);
 assert.ok(lines.every(line => line.length <= 65));
 assert.equal(lines.join(' '), `${feature} (n = 1)`);
});
