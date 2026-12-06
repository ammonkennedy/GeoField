import { sampleStorageFixture } from "./sample-storage-fixture.ts";
import { initializeRecordStorage } from "../src/lib/record-storage.ts";
import { createNoteFolder, loadNoteFolders, updateFolderNotes } from "../src/lib/note-folders.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFieldNote, editFieldNote, loadFieldNotes } from "../src/lib/field-notes.ts";

async function storageTest(run: () => Promise<void>) {
 const values=await sampleStorageFixture();
 values.set('geofield-account:pool',JSON.stringify({user:{id:'account-a'}}));
 await initializeRecordStorage();
 await run();
}

test("notes are isolated by signed-in account and cannot be saved as a guest", () => storageTest(async () => {
  const note = await createFieldNote("account-a");
  await editFieldNote("account-a", note.id, (item) => ({ ...item, body: "Private observations" }));
  assert.equal(loadFieldNotes("account-a")[0].body, "Private observations");
  assert.throws(()=>loadFieldNotes("account-b"), /account/);
  await assert.rejects(async () => await createFieldNote(""), /Sign in/);
}));
test("text edits preserve attachments added separately and survive a fresh read", () => storageTest(async () => {
  const note = await createFieldNote("account-a");
  await editFieldNote("account-a", note.id, (item) => ({ ...item, photos: [{ id: "photo", fileName: "outcrop.jpg", localKey: "photo-key" }] }));
  const saved = await editFieldNote("account-a", note.id, (item) => ({ ...item, title: "Outcrop", body: "New field notes" }));
  assert.notEqual(saved.localRevision, note.localRevision);
  assert.equal(loadFieldNotes("account-a")[0].photos[0].localKey, "photo-key");
  assert.equal(loadFieldNotes("account-a")[0].body, "New field notes");
}));
test("deleting a note retains text and photo links for restoration", () => storageTest(async () => {
  const note = await createFieldNote("account-a");
  await editFieldNote("account-a", note.id, (item) => ({ ...item, body: "Keep", deletedAt: new Date().toISOString() }));
  const restored = await editFieldNote("account-a", note.id, (item) => ({ ...item, deletedAt: null }));
  assert.equal(restored.body, "Keep");
  assert.equal(restored.deletedAt, null);
}));

test("folders group existing notes without changing text, photos, or creation order", () => storageTest(async () => {
  const first = await createFieldNote("account-a");
  const second = await createFieldNote("account-a");
  await editFieldNote("account-a", first.id, item => ({ ...item, title: "Note 100", photos: [{ id: "photo", fileName: "photo.jpg", localKey: "saved-photo" }] }));
  const before = loadFieldNotes("account-a");
  const folder = await createNoteFolder("account-a", "  Ridge  ");
  await updateFolderNotes("account-a", folder.id, [first.id, second.id, first.id]);
  assert.deepEqual(loadNoteFolders("account-a")[0].noteIds, [first.id, second.id]);
  assert.equal(loadNoteFolders("account-a")[0].name, "Ridge");
  assert.deepEqual(loadFieldNotes("account-a"), before);
  await updateFolderNotes("account-a", folder.id, [first.id], true);
  assert.deepEqual(loadNoteFolders("account-a")[0].noteIds, [second.id]);
  assert.deepEqual(loadFieldNotes("account-a"), before);
  assert.throws(()=>loadNoteFolders("account-b"), /account/);
}));
test("empty folders survive reload, invalid membership cannot discard valid members", () => storageTest(async () => {
  await assert.rejects(async () => await createNoteFolder("account-a", " "), /name/);
  await assert.rejects(async () => await createNoteFolder("", "Ridge"), /Sign in/);
  const folder = await createNoteFolder("account-a", "Empty folder");
  assert.deepEqual(loadNoteFolders("account-a")[0].noteIds, []);
  const note = await createFieldNote("account-a");
  await updateFolderNotes("account-a", folder.id, [note.id]);
  await assert.rejects(async () => await updateFolderNotes("account-a", folder.id, ["missing"]), /no longer available/);
  assert.deepEqual(loadNoteFolders("account-a")[0].noteIds, [note.id]);
  await assert.rejects(async () => await updateFolderNotes("account-b", folder.id, [note.id]), /account/);
}));
