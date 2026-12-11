import test from "node:test";
import assert from "node:assert/strict";
import { buildImportedMeasurements, guessMeasurementField } from "../src/lib/measurement-spreadsheet-import.ts";

test("maps planar and lineation worksheet rows to the target project", () => {
  const headers = ["Label", "Strike", "Dip", "Azimuth (°)", "Plunge (°)", "North Reference", "Magnetic Declination"];
  const rows = [headers, ["Bedding", "360°", "30", "", "", "magnetic", "-12"], ["Fold axis", "", "", "45", "20", "true"]];
  const { records, errors } = buildImportedMeasurements(rows, 0, headers.map(guessMeasurementField), "project");
  assert.deepEqual(errors, []);
  assert.equal(records.length, 2);
  assert.equal(records[0].datasetId, "project");
  assert.equal(records[0].strikeDegrees, 0);
  assert.equal(records[0].dipDirectionDegrees, 90);
  assert.equal(records[0].northReference, "magnetic");
  assert.equal(records[0].magneticDeclination, -12);
  assert.equal(records[1].measurementType, "lineation");
  assert.equal(records[1].trendDegrees, 45);
  assert.equal(records[1].plungeDegrees, 20);
});

test("rejects missing or out-of-range angles and ambiguous orientation rows", () => {
  const fields = ["strike", "dip", "trend", "plunge"];
  const result = buildImportedMeasurements([fields, ["12", "°"], ["90", "91"], ["20", "40", "90", "10"]], 0, fields, 1);
  assert.equal(result.records.length, 0);
  assert.equal(result.errors.length, 3);
});
