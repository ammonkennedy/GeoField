const SCOPED_COLLECTIONS = new Set([
  "geofield_account_preferences",
  "geofield_stereonets", "geofield_export_defaults", "geofield_offline_queue", "geofield_local_datasets", "geofield_strike_dip",
  "geofield_cloud_samples", "geofield_recently_deleted", "geofield_trips", "geofield_tracks",
]);

export function getStorageAccountId(): string | null {
  const configuredKey = localStorage.getItem("geofield-active-account-profile");
  const candidates: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith("geofield-account:")) candidates.push(key);
  }
  // Never select an arbitrary test/staging account when multiple pools exist.
  const key = configuredKey ?? (candidates.length === 1 ? candidates[0] : null);
  if (!key) return null;
  try {
    const profile = JSON.parse(localStorage.getItem(key) || "null");
    if (profile?.signedOut) return null;
    if (typeof profile?.user?.id === "string" && profile.user.id) return profile.user.id;
  } catch { /* An unreadable profile cannot authorize account access. */ }

  return null;
}

export function assertStorageAccount(expectedAccountId: string | null | undefined): void {
  if (!expectedAccountId || getStorageAccountId() !== expectedAccountId) {
    throw new Error("Your account changed while saving. Sign back into the original account before saving this draft.");
  }
}

export function accountCollectionKey(key: string): string {
  if (!SCOPED_COLLECTIONS.has(key)) return key;
  const accountId = getStorageAccountId();
  const scoped = `${key}:account:${accountId ?? "signed-out"}`;
  if (!accountId) return scoped;
  // Legacy collections had no owner. Preserve their original bytes and assign
  // them once to the remembered account during upgrade, never to later logins.
  const ownerKey = "geofield_legacy_data_owner";
  let owner = localStorage.getItem(ownerKey);
  if (!owner) { localStorage.setItem(ownerKey, accountId); owner = accountId; }
  if (owner === accountId && localStorage.getItem(scoped) === null && localStorage.getItem(`${scoped}__backup`) === null) {
    // Original legacy bytes remain a recovery copy. Commit a valid primary first;
    // a backup-first copy can exhaust storage and strand an older revision.
    let found = false;
    let valid: string | null = null;
    for (const candidate of [key, `${key}__backup`]) {
      const raw = localStorage.getItem(candidate);
      if (raw === null) continue;
      found = true;
      try { if (Array.isArray(JSON.parse(raw))) { valid = raw; break; } } catch { /* try recovery */ }
    }
    if (found && valid === null) throw new Error("Saved data could not be read. Original data has been preserved.");
    if (valid !== null) {
      localStorage.setItem(scoped, valid);
      if (localStorage.getItem(scoped) !== valid) throw new Error("Could not verify migrated data. Original data has been preserved.");
    }
  }
  return scoped;
}

export function removeAccountLocalData(accountId: string) {
  const keys = [...SCOPED_COLLECTIONS].map((key) => `${key}:account:${accountId}`);
  keys.push(`geofield_field_notes:${accountId}`, `geofield-clinometer-presets:${accountId}`);
  if (localStorage.getItem("geofield_preferences_legacy_owner") === accountId) {
    keys.push("geofield_custom_param_templates", "geofield_custom_layers", "geofield_north_reference");
    for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith("geofield_export_fmt_") || key?.startsWith("geofield_export_cols_")) keys.push(key); }
  }
  if (localStorage.getItem("geofield_legacy_data_owner") === accountId) keys.push(...SCOPED_COLLECTIONS);
  for (const key of keys) {
    localStorage.removeItem(key);
    localStorage.removeItem(`${key}__backup`);
  }
  // The photo database is shared. Never erase another account's attachments.
}
