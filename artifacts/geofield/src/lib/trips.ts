import { readRecordArray as readDurableArray, writeRecordArray } from "./record-storage.ts";

export interface PlannedSite {
  id: string;
  name: string;
  description: string;
  sampleType?: "water" | "rock" | "soil_sand" | "air" | "other";
  lat: number;
  lng: number;
  addedAt: string;
  queuedSampleId?: string;
  collectedAt?: string;
}
export interface Trip {
  id: string;
  name: string;
  notes: string;
  sites: PlannedSite[];
  createdAt: string;
  updatedAt: string;
  datasetId?: number;
  cloudDatasetId?: string | null;
  localRevision?: string;
  cloudUpdatedAt?: string;
  deletedAt?: string | null;
}
export const TRIPS_UPDATED = "trips-updated";
const KEY = "geofield_trips";
export async function initializeTripRecords() {
  const trips = readDurableArray<Trip>(KEY);
  // Previously local-only trips must upload once, including trips with no sites.
  const migrated = trips.map((trip) =>
    !trip.localRevision && !trip.cloudUpdatedAt
      ? { ...trip, localRevision: crypto.randomUUID() }
      : trip,
  );
  if (migrated.some((trip, i) => trip !== trips[i]))
    await writeRecordArray(KEY, migrated);
}
export function loadTrips(includeDeleted = false): Trip[] {
  return readDurableArray<Trip>(KEY).filter(trip=>includeDeleted || !trip.deletedAt);
}
export async function storeTrips(trips: Trip[]) {
  await writeRecordArray(KEY, trips);
  window.dispatchEvent(new Event(TRIPS_UPDATED));
}
/** Merge explicit edits into current storage; an omitted trip is not a deletion. */
export async function saveTrips(trips: Trip[]) {
  const current = loadTrips(true);
  const next = new Map(current.map((trip) => [trip.id, trip]));
  for (const trip of trips) {
    const previous = next.get(trip.id);
    if (JSON.stringify(previous) === JSON.stringify(trip)) continue;
    next.set(trip.id, {
      ...trip,
      cloudUpdatedAt: previous?.cloudUpdatedAt,
      localRevision: crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
    });
  }
  await storeTrips([...next.values()]);
}
export async function deleteTripRecord(id: string) {
  const trip = loadTrips().find((item) => item.id === id);
  if (trip) await saveTrips([{ ...trip, deletedAt: new Date().toISOString() }]);
}
