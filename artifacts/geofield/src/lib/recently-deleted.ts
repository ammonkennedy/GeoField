export type LocalDeletedItem = {
  trashId: string;
  kind: "dataset" | "sample" | "measurement" | "track" | "stereonet" | "trip";
  name: string;
  deletedAt: string;
  data: any;
};
import { readRecordArray as readDurableArray, writeRecordArray } from "./record-storage.ts";

const KEY = "geofield_recently_deleted";
export const RECENTLY_DELETED_UPDATED_EVENT = "recently-deleted-updated";

async function save(items: LocalDeletedItem[]) {
  await writeRecordArray(KEY, items);
  window.dispatchEvent(new CustomEvent(RECENTLY_DELETED_UPDATED_EVENT));
}

export function getLocalDeletedItems(): LocalDeletedItem[] {
  return readDurableArray<LocalDeletedItem>(KEY);
}

export async function archiveLocalItem(kind: LocalDeletedItem["kind"], name: string, data: any) {
  const deletedAt = new Date().toISOString();
  await save([...getLocalDeletedItems(), { trashId: `${kind}_${Date.now()}_${Math.random()}`, kind, name, deletedAt, data }]);
}

export async function removeLocalDeletedItem(trashId: string) {
  await save(getLocalDeletedItems().filter((item) => item.trashId !== trashId));
}
