import type { BackupPayload } from "../types";

export type InvokeFn = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<any>;
type StorageMode = "browser" | "legacy" | "native" | "review";
type StorageLike = Pick<Storage, "getItem" | "setItem" | "key" | "length">;
export const COLLECTIONS = [
  "incubators",
  "cellLines",
  "flasks",
  "plates",
  "measurements",
  "passages",
  "plateWells",
  "auditEvents",
] as const;
const CHOICE_KEY = "cellCulture.desktopStorageChoice.v1";
const SNAPSHOT_PREFIX = "cellCulture.desktopRecovery.v1.";

export interface StorageReview {
  mode: StorageMode;
  legacyCount: number;
  legacyReadable?: boolean;
  nativeCount: number;
  canMigrate: boolean;
  message?: string;
  snapshot?: string;
  nativeBackup?: BackupPayload;
}

// Tauri 2's installed core.invoke delegates to this bridge. Bind it to preserve
// its receiver; keep the older injected bridge compatible with existing builds.
export function desktopInvoke(): InvokeFn | null {
  if (typeof window === "undefined") return null;
  const runtime = window as unknown as Record<string, any>;
  const bridge = runtime.__TAURI_INTERNALS__ ?? runtime.__TAURI_CORE__;
  return typeof bridge?.invoke === "function"
    ? bridge.invoke.bind(bridge)
    : null;
}

function collectionPayload(entries: Record<string, string>): BackupPayload {
  const payload: Record<string, unknown> = {
    version: "1",
    exportedAt: new Date().toISOString(),
  };
  for (const key of COLLECTIONS) {
    const records = entries[key] === undefined ? [] : JSON.parse(entries[key]);
    const ids = new Set<string>();
    if (
      !Array.isArray(records) ||
      records.some((record) => {
        if (
          !record ||
          typeof record !== "object" ||
          Array.isArray(record) ||
          typeof record.id !== "string" ||
          !record.id ||
          ids.has(record.id)
        )
          return true;
        ids.add(record.id);
        return false;
      })
    )
      throw new Error("Invalid legacy collection: " + key);
    payload[key] = records;
  }
  return payload as unknown as BackupPayload;
}

function count(payload: BackupPayload): number {
  return COLLECTIONS.reduce((sum, key) => sum + payload[key].length, 0);
}

// SQLite exports nullable optional fields and can reorder records. Compare every
// non-null field and every ID/value, never just counts or the export timestamp.
function comparable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparable);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== null && entry !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, comparable(entry)]),
    );
  return value;
}
export function backupsMatch(
  left: BackupPayload,
  right: BackupPayload,
): boolean {
  return COLLECTIONS.every((key) => {
    if (!Array.isArray(right[key]) || left[key].length !== right[key].length)
      return false;
    const sorted = (items: { id: string }[]) =>
      [...items].sort((a, b) => a.id.localeCompare(b.id)).map(comparable);
    return (
      JSON.stringify(sorted(left[key])) === JSON.stringify(sorted(right[key]))
    );
  });
}

export class StorageCoordinator {
  mode: StorageMode;
  private review: StorageReview | null = null;
  private busy = false;
  private revision = 0;
  private initialization: Promise<StorageReview> | null = null;
  private currentReview(): StorageReview {
    return this.review
      ? { ...this.review, mode: this.mode }
      : { mode: this.mode, legacyCount: 0, nativeCount: 0, canMigrate: false };
  }
  constructor(
    private storage: StorageLike,
    private native: InvokeFn | null,
  ) {
    this.mode = native ? "review" : "browser";
  }
  private entries(): Record<string, string> {
    const result: Record<string, string> = Object.create(null);
    for (let index = 0; index < this.storage.length; index++) {
      const key = this.storage.key(index);
      if (
        key !== null &&
        key !== CHOICE_KEY &&
        !key.startsWith(SNAPSHOT_PREFIX)
      ) {
        const value = this.storage.getItem(key);
        if (value !== null) result[key] = value;
      }
    }
    return result;
  }
  private fingerprint(entries = this.entries()): string {
    return JSON.stringify(
      COLLECTIONS.map((key) => [key, entries[key] ?? null]),
    );
  }
  private choose(mode: "legacy" | "native"): StorageReview {
    this.storage.setItem(
      CHOICE_KEY,
      JSON.stringify({
        version: 1,
        mode,
        legacyFingerprint: this.fingerprint(),
      }),
    );
    this.revision++;
    this.mode = mode;
    return { mode, legacyCount: 0, nativeCount: 0, canMigrate: false };
  }
  get isDesktop(): boolean {
    return this.native !== null;
  }
  private inspectBrowser(): StorageReview {
    try {
      // Access is checked before mounting components that persist preferences.
      void this.storage.length;
      this.mode = "browser";
      return {
        mode: "browser",
        legacyCount: 0,
        nativeCount: 0,
        canMigrate: false,
      };
    } catch (error) {
      this.mode = "review";
      return {
        mode: "review",
        legacyCount: 0,
        nativeCount: 0,
        canMigrate: false,
        legacyReadable: false,
        message:
          "Browser storage is unavailable. Restore storage access and check again. " +
          String(error),
      };
    }
  }
  initialize(): Promise<StorageReview> {
    this.initialization ??= this.initializeOnce();
    return this.initialization;
  }
  private async initializeOnce(): Promise<StorageReview> {
    const revision = this.revision;
    if (!this.native) return this.inspectBrowser();
    try {
      const saved = JSON.parse(this.storage.getItem(CHOICE_KEY) || "null");
      if (saved?.version === 1 && saved.mode === "legacy") {
        this.mode = "legacy";
        return {
          mode: "legacy",
          legacyCount: 0,
          nativeCount: 0,
          canMigrate: false,
        };
      }
      if (
        saved?.version === 1 &&
        saved.mode === "native" &&
        saved.legacyFingerprint === this.fingerprint()
      ) {
        await this.native("export_backup"); // Never silently fall back after a native failure.
        if (revision !== this.revision) return this.currentReview();
        this.mode = "native";
        return {
          mode: "native",
          legacyCount: 0,
          nativeCount: 0,
          canMigrate: false,
        };
      }
    } catch {
      /* Show recovery choices, preserving all stored bytes. */
    }
    if (revision !== this.revision) return this.currentReview();
    const pending = this.inspect();
    const inspectionRevision = this.revision;
    const review = await pending;
    if (inspectionRevision !== this.revision) return this.currentReview();
    if (review.legacyCount === 0 && !review.message && review.nativeBackup) {
      this.mode = "native";
      return { ...review, mode: "native" };
    }
    return review;
  }
  async inspect(): Promise<StorageReview> {
    if (!this.native) return this.inspectBrowser();
    if (this.busy) throw new Error("Migration is already running");
    const revision = ++this.revision;
    this.mode = "review";
    this.review = null;
    const review: StorageReview = {
      mode: "review",
      legacyCount: 0,
      nativeCount: 0,
      canMigrate: false,
    };
    try {
      const entries = this.entries();
      review.snapshot = JSON.stringify(
        { version: 1, capturedAt: new Date().toISOString(), entries },
        null,
        2,
      );
      review.legacyCount = count(collectionPayload(entries));
      review.legacyReadable = true;
    } catch (error) {
      review.legacyReadable = false;
      review.message = String(error);
    }
    try {
      if (!this.native) throw new Error("Desktop bridge is unavailable");
      const nativeBackup = (await this.native(
        "export_backup",
      )) as BackupPayload;
      // Validate returned collection structure before exposing any storage choice.
      if (
        !nativeBackup ||
        COLLECTIONS.some((key) => !Array.isArray(nativeBackup[key]))
      )
        throw new Error("Invalid desktop backup collections");
      collectionPayload(
        Object.fromEntries(
          COLLECTIONS.map((key) => [key, JSON.stringify(nativeBackup[key])]),
        ),
      );
      review.nativeBackup = nativeBackup;
      review.nativeCount = count(nativeBackup);
    } catch (error) {
      review.message = [
        review.message,
        "Native data could not be read: " + String(error),
      ]
        .filter(Boolean)
        .join(" ");
    }
    review.canMigrate =
      !review.message && review.legacyCount > 0 && review.nativeCount === 0;
    if (revision !== this.revision) return this.currentReview();
    this.review = review;
    return review;
  }
  useLegacy(): StorageReview {
    if (this.busy) throw new Error("Migration is already running");
    if (this.review?.legacyReadable === false) this.saveSnapshot();
    return this.choose("legacy");
  }
  useNative(): StorageReview {
    if (this.busy) throw new Error("Migration is already running");
    if (this.review?.legacyCount && !this.review.nativeCount)
      throw new Error(
        "Migrate legacy records before switching to an empty desktop database",
      );
    if (!this.review?.nativeBackup)
      throw new Error("Inspect native storage before choosing it");
    this.saveSnapshot();
    return this.choose("native");
  }
  private saveSnapshot(): Record<string, string> {
    const entries = this.entries();
    const snapshot = JSON.stringify(
      { version: 1, capturedAt: new Date().toISOString(), entries },
      null,
      2,
    );
    const key =
      SNAPSHOT_PREFIX + Date.now() + "." + Math.random().toString(36).slice(2);
    if (this.storage.getItem(key) !== null)
      throw new Error("Recovery snapshot key already exists; retry safely");
    this.storage.setItem(key, snapshot);
    if (this.storage.getItem(key) !== snapshot)
      throw new Error("Recovery snapshot could not be verified");
    return entries;
  }
  async migrate(): Promise<StorageReview> {
    if (this.busy) throw new Error("Migration is already running");
    if (!this.native || !this.review?.canMigrate)
      throw new Error(
        "Migration requires an empty native database and valid legacy data",
      );
    this.busy = true;
    try {
      const entries = this.saveSnapshot(); // Exact bytes, including preferences, before any native write.
      const fingerprint = this.fingerprint(entries);
      const payload = collectionPayload(entries);
      await this.native("migrate_legacy_backup", { payload });
      const readback = (await this.native("export_backup")) as BackupPayload;
      if (!backupsMatch(payload, readback))
        throw new Error(
          "Native readback did not match. Both copies are preserved; review storage before continuing.",
        );
      if (fingerprint !== this.fingerprint())
        throw new Error(
          "Legacy data changed during migration. Both copies are preserved; review storage before continuing.",
        );
      return this.choose("native");
    } finally {
      this.busy = false;
    }
  }
}

const native = desktopInvoke();
// Resolve the browser getter only inside coordinator operations, where failures
// become visible recovery errors. Even typeof localStorage can throw SecurityError.
const browserStorage: StorageLike = {
  get length() {
    return globalThis.localStorage.length;
  },
  key: (index) => globalThis.localStorage.key(index),
  getItem: (key) => globalThis.localStorage.getItem(key),
  setItem: (key, value) => globalThis.localStorage.setItem(key, value),
};
export const storageCoordinator = new StorageCoordinator(
  browserStorage,
  native,
);
export function invokeForStorage(mock: InvokeFn): InvokeFn {
  return (command, args) => {
    if (
      storageCoordinator.mode === "browser" ||
      storageCoordinator.mode === "legacy"
    )
      return mock(command, args);
    if (storageCoordinator.mode === "native" && native)
      return native(command, args);
    return Promise.reject(
      new Error("Choose desktop storage before accessing records."),
    );
  };
}
