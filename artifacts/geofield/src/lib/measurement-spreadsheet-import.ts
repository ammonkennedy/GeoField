import type { StrikeDipMeasurement } from "./strike-dip-measurements.ts";

export const MEASUREMENT_IMPORT_FIELDS = {
  label: "Label",
  strike: "Strike (°)",
  dip: "Dip (°)",
  trend: "Azimuth (°)",
  plunge: "Plunge (°)",
  north: "North reference",
  declination: "Magnetic declination",
  feature: "Feature type",
  date: "Date",
  location: "Location",
  notes: "Notes",
};

export function guessMeasurementField(header: string) {
  const key = header.toLowerCase().replace(/[^a-z]/g, "");
  switch (key) {
    case "name": return "label";
    case "azimuth": return "trend";
    case "northreference":
    case "referenceframe": return "north";
    case "magneticdeclination": return "declination";
    case "featuretype": return "feature";
    default: return Object.hasOwn(MEASUREMENT_IMPORT_FIELDS, key) ? key : "ignore";
  }
}

function parseAngle(value: string) {
  const number = value.replace(/°$/, "").trim();
  return number ? Number(number) : NaN;
}

export function buildImportedMeasurements(rows: string[][], header: number, mappings: string[], projectId: string | number) {
  const records: Omit<StrikeDipMeasurement, "id">[] = [];
  const errors: string[] = [];
  rows.slice(header + 1).forEach((row, index) => {
    if (!row.some(cell => cell.trim())) return;
    const values: Record<string, string> = {};
    mappings.forEach((field, column) => {
      if (field !== "ignore" && row[column]?.trim()) values[field] = row[column].trim();
    });
    const { strike = "", dip = "", trend = "", plunge = "" } = values;
    const isLineation = !!(trend || plunge);
    const azimuth = isLineation ? trend : strike;
    const inclination = isLineation ? plunge : dip;
    const a = parseAngle(azimuth);
    const i = parseAngle(inclination);
    const north = values.north?.toLowerCase();
    const declination = values.declination ? parseAngle(values.declination) : undefined;
    const rowNumber = header + index + 2;
    if ((isLineation && (strike || dip)) || !(a >= 0 && a <= 360 && i >= 0 && i <= 90)) {
      errors.push(`Row ${rowNumber} needs either strike and dip or azimuth and plunge.`);
      return;
    }
    if ((north && north !== "true" && north !== "magnetic") ||
        (declination !== undefined && !Number.isFinite(declination))) {
      errors.push(`Row ${rowNumber} has an invalid north reference or magnetic declination.`);
      return;
    }
    records.push({
      measurementType: isLineation ? "lineation" : "plane",
      label: values.label || (isLineation ? "Lineation" : "Plane"),
      strike: isLineation ? "" : String(a % 360),
      dip: isLineation ? "" : String(i),
      dipDir: "",
      ...(isLineation ? { trendDegrees: a % 360, plungeDegrees: i } :
        { strikeDegrees: a % 360, dipDegrees: i, dipDirectionDegrees: (a + 90) % 360, convention: "right-hand-rule" }),
      northReference: north === "true" || north === "magnetic" ? north : undefined,
      magneticDeclination: declination,
      quality: "manual",
      location: values.location || "",
      date: values.date || "",
      featureType: values.feature || (isLineation ? "Lineation" : "Other"),
      rockLayerType: "",
      datasetId: projectId,
      notes: values.notes || "",
    });
  });
  return { records, errors };
}
