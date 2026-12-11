import type { AspectRatioOption, ExportAttempt, ExportProfileId, HardwareEncodingMode } from "../types/studio";

export const EXPORT_HISTORY_STORAGE_KEY = "ai_studio_export_history_v1";
export const LOCAL_EXPORT_SCOPE = "local" as const;
export const MAX_PERSISTED_EXPORT_ATTEMPTS = 60;

export const IDB_EXPORT_DB_NAME = "ai_studio_local_exports_db";
export const IDB_EXPORT_STORE_NAME = "export_files";
export const IDB_EXPORT_DB_VERSION = 1;
export const MAX_CACHED_EXPORT_FILES = 5;
export const MAX_CACHED_EXPORT_TOTAL_BYTES = 150 * 1024 * 1024;

const EXPORT_SCOPE_USER_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const VALID_EXPORT_SCOPE_RE = /^(local|user_[A-Za-z0-9_-]{1,128})$/;
const SCOPE_KEY_DELIMITER = "::";

export interface ExportStorageScopeOptions {
  scopeKey?: string | null;
  customFactory?: IDBFactory;
}

export interface StoredExportFileRecord {
  id: string;
  scopeKey?: string;
  attemptId?: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  blob: Blob;
  savedAt: string;
}

const inMemoryExportBlobs = new Map<string, Blob>();

function isIdbFactory(value: unknown): value is IDBFactory {
  return Boolean(
    value &&
      typeof value === "object" &&
      "open" in value &&
      typeof (value as IDBFactory).open === "function"
  );
}

function resolveExplicitScopeKey(scopeKey: string | null | undefined): string | null {
  if (typeof scopeKey !== "string") return null;
  const trimmed = scopeKey.trim();
  if (!trimmed || !VALID_EXPORT_SCOPE_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Derives a validated storage scope key for the current session:
 * - local_session -> "local"
 * - authenticated with valid ID -> "user_<id>"
 * - authenticated with missing/invalid ID -> null (fail-closed)
 */
export function getExportStorageScope(sessionUser: {
  mode: "local_session" | "authenticated";
  id?: string | null;
}): string | null {
  if (sessionUser.mode === "local_session") {
    return LOCAL_EXPORT_SCOPE;
  }
  if (sessionUser.mode === "authenticated") {
    const rawId = typeof sessionUser.id === "string" ? sessionUser.id.trim() : "";
    if (!rawId || !EXPORT_SCOPE_USER_ID_RE.test(rawId)) {
      return null;
    }
    return `user_${rawId}`;
  }
  return null;
}

function parseStorageOptions(
  optionsOrFactory?: IDBFactory | ExportStorageScopeOptions
): { scopeKey: string | null; customFactory?: IDBFactory } {
  if (optionsOrFactory === undefined) {
    return { scopeKey: LOCAL_EXPORT_SCOPE };
  }
  if (isIdbFactory(optionsOrFactory)) {
    return { scopeKey: LOCAL_EXPORT_SCOPE, customFactory: optionsOrFactory };
  }
  const hasExplicitScope = Object.prototype.hasOwnProperty.call(optionsOrFactory, "scopeKey");
  return {
    scopeKey: hasExplicitScope
      ? resolveExplicitScopeKey(optionsOrFactory.scopeKey)
      : LOCAL_EXPORT_SCOPE,
    customFactory: optionsOrFactory.customFactory,
  };
}

function buildScopedBlobKey(scope: string, attemptId: string): string {
  return `${scope}${SCOPE_KEY_DELIMITER}${attemptId}`;
}

function isRecordInScope(
  row: StoredExportFileRecord | null | undefined,
  scope: string,
  expectedAttemptId?: string
): boolean {
  if (!row || typeof row.id !== "string") return false;
  const prefix = `${scope}${SCOPE_KEY_DELIMITER}`;
  if (row.scopeKey !== scope || !row.id.startsWith(prefix)) {
    return false;
  }
  const derivedAttemptId =
    typeof row.attemptId === "string" && row.attemptId.length > 0
      ? row.attemptId
      : row.id.slice(prefix.length);
  if (!derivedAttemptId || row.id !== `${prefix}${derivedAttemptId}`) {
    return false;
  }
  if (expectedAttemptId !== undefined && derivedAttemptId !== expectedAttemptId) {
    return false;
  }
  return true;
}

function isLegacyUnscopedRecord(row: StoredExportFileRecord | null | undefined): boolean {
  if (!row || typeof row.id !== "string") return true;
  if (typeof row.scopeKey !== "string" || !VALID_EXPORT_SCOPE_RE.test(row.scopeKey)) {
    return true;
  }
  return !row.id.startsWith(`${row.scopeKey}${SCOPE_KEY_DELIMITER}`);
}

export function getScopedExportHistoryStorageKey(scopeKey: string): string | null {
  const scope = resolveExplicitScopeKey(scopeKey);
  if (!scope) return null;
  return `${EXPORT_HISTORY_STORAGE_KEY}:${scope}`;
}

function purgeLegacyUnscopedLocalStorageKey(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(EXPORT_HISTORY_STORAGE_KEY);
    }
  } catch {
    // Ignore localStorage access errors cleanly
  }
}

/**
 * Purges legacy unscoped export history ("ai_studio_export_history_v1") and
 * unscoped IndexedDB blob rows written by pre-isolation builds.
 * Legacy unscoped records cannot be safely attributed to a specific account, so
 * they are discarded rather than migrated into any user's or local session's scope.
 */
export async function purgeLegacyUnscopedExportStorage(customFactory?: IDBFactory): Promise<void> {
  purgeLegacyUnscopedLocalStorageKey();

  for (const key of Array.from(inMemoryExportBlobs.keys())) {
    const sepIndex = key.indexOf(SCOPE_KEY_DELIMITER);
    const keyScope = sepIndex > 0 ? key.slice(0, sepIndex) : "";
    if (!VALID_EXPORT_SCOPE_RE.test(keyScope)) {
      inMemoryExportBlobs.delete(key);
    }
  }

  if (!customFactory && typeof window === "undefined") {
    return;
  }

  try {
    const db = await openExportDatabase(customFactory);
    try {
      const rows = await new Promise<StoredExportFileRecord[]>((resolve, reject) => {
        const tx = db.transaction(IDB_EXPORT_STORE_NAME, "readonly");
        const req = tx.objectStore(IDB_EXPORT_STORE_NAME).getAll();
        req.onsuccess = () =>
          resolve(Array.isArray(req.result) ? (req.result as StoredExportFileRecord[]) : []);
        req.onerror = () => reject(req.error);
      });
      const legacyIds = rows.filter(isLegacyUnscopedRecord).map((row) => row.id);
      if (legacyIds.length === 0) return;

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_EXPORT_STORE_NAME, "readwrite");
        const store = tx.objectStore(IDB_EXPORT_STORE_NAME);
        for (const legacyId of legacyIds) {
          store.delete(legacyId);
        }
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error || new Error("Legacy export cleanup aborted."));
        tx.onerror = () => reject(tx.error || new Error("Legacy export cleanup failed."));
      });
    } finally {
      db.close();
    }
  } catch {
    // IndexedDB unavailable or cleanup skipped cleanly
  }
}

function openExportDatabase(customFactory?: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const factory = customFactory ?? (typeof window !== "undefined" ? window.indexedDB : undefined);
    if (!factory) {
      reject(new Error("IndexedDB is unavailable."));
      return;
    }
    const req = factory.open(IDB_EXPORT_DB_NAME, IDB_EXPORT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_EXPORT_STORE_NAME)) {
        db.createObjectStore(IDB_EXPORT_STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open local export IndexedDB."));
  });
}

export async function saveExportFileBlob(
  id: string,
  blob: Blob,
  filename: string,
  optionsOrFactory?: IDBFactory | ExportStorageScopeOptions
): Promise<boolean> {
  const { scopeKey, customFactory } = parseStorageOptions(optionsOrFactory);
  if (!scopeKey || !id || !blob || blob.size <= 0) return false;

  const scopedKey = buildScopedBlobKey(scopeKey, id);
  inMemoryExportBlobs.set(scopedKey, blob);

  try {
    const db = await openExportDatabase(customFactory);
    try {
      const existingRows = await new Promise<StoredExportFileRecord[]>((resolve, reject) => {
        const tx = db.transaction(IDB_EXPORT_STORE_NAME, "readonly");
        const req = tx.objectStore(IDB_EXPORT_STORE_NAME).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as StoredExportFileRecord[]) : []);
        req.onerror = () => reject(req.error);
      });

      const legacyIds = existingRows.filter(isLegacyUnscopedRecord).map((r) => r.id);
      const sortedOthers = existingRows
        .filter((r) => isRecordInScope(r, scopeKey) && r.id !== scopedKey)
        .sort((a, b) => (a.savedAt || "").localeCompare(b.savedAt || ""));

      let runningBytes = sortedOthers.reduce((s, r) => s + (r.sizeBytes || 0), 0) + blob.size;
      const toEvict: string[] = [];
      while (
        sortedOthers.length - toEvict.length >= MAX_CACHED_EXPORT_FILES ||
        (runningBytes > MAX_CACHED_EXPORT_TOTAL_BYTES && toEvict.length < sortedOthers.length)
      ) {
        const oldest = sortedOthers[toEvict.length];
        if (!oldest) break;
        toEvict.push(oldest.id);
        runningBytes -= oldest.sizeBytes || 0;
      }

      if (blob.size > MAX_CACHED_EXPORT_TOTAL_BYTES) {
        // Keep in memory only for current session if single MP4 exceeds cache budget
        return true;
      }

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_EXPORT_STORE_NAME, "readwrite");
        const store = tx.objectStore(IDB_EXPORT_STORE_NAME);
        for (const legacyId of legacyIds) {
          store.delete(legacyId);
        }
        for (const evictKey of toEvict) {
          store.delete(evictKey);
          inMemoryExportBlobs.delete(evictKey);
        }
        const record: StoredExportFileRecord = {
          id: scopedKey,
          scopeKey,
          attemptId: id,
          filename,
          sizeBytes: blob.size,
          mimeType: blob.type || "video/mp4",
          blob,
          savedAt: new Date().toISOString(),
        };
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error || new Error("Export file cache aborted."));
        tx.onerror = () => reject(tx.error || new Error("Export file cache error."));
      });
      return true;
    } finally {
      db.close();
    }
  } catch {
    return true;
  }
}

export async function getExportFileBlob(
  id: string,
  optionsOrFactory?: IDBFactory | ExportStorageScopeOptions
): Promise<Blob | null> {
  const { scopeKey, customFactory } = parseStorageOptions(optionsOrFactory);
  if (!scopeKey || !id) return null;

  const scopedKey = buildScopedBlobKey(scopeKey, id);
  const mem = inMemoryExportBlobs.get(scopedKey);
  if (mem && mem.size > 0) return mem;

  try {
    const db = await openExportDatabase(customFactory);
    try {
      const record = await new Promise<StoredExportFileRecord | null>((resolve, reject) => {
        const tx = db.transaction(IDB_EXPORT_STORE_NAME, "readonly");
        const req = tx.objectStore(IDB_EXPORT_STORE_NAME).get(scopedKey);
        req.onsuccess = () => resolve((req.result as StoredExportFileRecord | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
      if (isRecordInScope(record, scopeKey, id) && record?.blob && record.blob.size > 0) {
        inMemoryExportBlobs.set(scopedKey, record.blob);
        return record.blob;
      }
      return null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function hasExportFileAvailable(
  id: string,
  optionsOrFactory?: IDBFactory | ExportStorageScopeOptions
): Promise<boolean> {
  const blob = await getExportFileBlob(id, optionsOrFactory);
  return Boolean(blob && blob.size > 0);
}

export async function listAvailableExportFileIds(
  attemptIds: string[],
  optionsOrFactory?: IDBFactory | ExportStorageScopeOptions
): Promise<Set<string>> {
  const available = new Set<string>();
  const { scopeKey, customFactory } = parseStorageOptions(optionsOrFactory);
  if (!scopeKey || attemptIds.length === 0) return available;

  const remaining: string[] = [];
  for (const id of attemptIds) {
    if (!id) continue;
    const scopedKey = buildScopedBlobKey(scopeKey, id);
    const mem = inMemoryExportBlobs.get(scopedKey);
    if (mem && mem.size > 0) {
      available.add(id);
    } else {
      remaining.push(id);
    }
  }
  if (remaining.length === 0) return available;

  try {
    const db = await openExportDatabase(customFactory);
    try {
      const rows = await new Promise<StoredExportFileRecord[]>((resolve, reject) => {
        const tx = db.transaction(IDB_EXPORT_STORE_NAME, "readonly");
        const req = tx.objectStore(IDB_EXPORT_STORE_NAME).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as StoredExportFileRecord[]) : []);
        req.onerror = () => reject(req.error);
      });
      const wanted = new Set(remaining);
      const prefix = `${scopeKey}${SCOPE_KEY_DELIMITER}`;
      for (const row of rows) {
        if (!isRecordInScope(row, scopeKey)) continue;
        const attemptId =
          typeof row.attemptId === "string" && row.attemptId.length > 0
            ? row.attemptId
            : row.id.slice(prefix.length);
        if (wanted.has(attemptId) && row.blob && row.blob.size > 0) {
          inMemoryExportBlobs.set(row.id, row.blob);
          available.add(attemptId);
        }
      }
    } finally {
      db.close();
    }
  } catch {
    // IndexedDB unavailable; rely strictly on verified in-memory blobs only
  }
  return available;
}

export async function deleteExportFileBlob(
  id: string,
  optionsOrFactory?: IDBFactory | ExportStorageScopeOptions
): Promise<void> {
  const { scopeKey, customFactory } = parseStorageOptions(optionsOrFactory);
  if (!scopeKey || !id) return;

  const scopedKey = buildScopedBlobKey(scopeKey, id);
  inMemoryExportBlobs.delete(scopedKey);
  try {
    const db = await openExportDatabase(customFactory);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_EXPORT_STORE_NAME, "readwrite");
        tx.objectStore(IDB_EXPORT_STORE_NAME).delete(scopedKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore IDB delete error
  }
}

export function clearInMemoryExportBlobs(scopeKey?: string | null): void {
  if (arguments.length === 0) {
    inMemoryExportBlobs.clear();
    return;
  }
  const scope = resolveExplicitScopeKey(scopeKey);
  if (!scope) {
    return;
  }
  const prefix = `${scope}${SCOPE_KEY_DELIMITER}`;
  for (const key of Array.from(inMemoryExportBlobs.keys())) {
    if (key.startsWith(prefix)) {
      inMemoryExportBlobs.delete(key);
    }
  }
}

export function clearForeignInMemoryExportBlobs(activeScopeKey: string | null): void {
  const validScope = resolveExplicitScopeKey(activeScopeKey);
  if (!validScope) {
    inMemoryExportBlobs.clear();
    return;
  }
  const prefix = `${validScope}${SCOPE_KEY_DELIMITER}`;
  for (const key of Array.from(inMemoryExportBlobs.keys())) {
    if (!key.startsWith(prefix)) {
      inMemoryExportBlobs.delete(key);
    }
  }
}

export function loadPersistedExportAttempts(scopeKey?: string | null): ExportAttempt[] {
  purgeLegacyUnscopedLocalStorageKey();
  const resolvedScope =
    arguments.length === 0 ? LOCAL_EXPORT_SCOPE : resolveExplicitScopeKey(scopeKey);
  if (!resolvedScope) return [];

  const storageKey = getScopedExportHistoryStorageKey(resolvedScope);
  if (!storageKey) return [];

  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ExportAttempt => Boolean(item && typeof item === "object" && "id" in item))
      .slice(0, MAX_PERSISTED_EXPORT_ATTEMPTS);
  } catch {
    return [];
  }
}

export function persistExportAttempts(attempts: ExportAttempt[], scopeKey?: string | null): void {
  const resolvedScope =
    arguments.length < 2 ? LOCAL_EXPORT_SCOPE : resolveExplicitScopeKey(scopeKey);
  if (!resolvedScope) return;

  const storageKey = getScopedExportHistoryStorageKey(resolvedScope);
  if (!storageKey) return;

  try {
    const trimmed = attempts.slice(0, MAX_PERSISTED_EXPORT_ATTEMPTS).map((item) => ({
      ...item,
      timelineSnapshotJson:
        item.timelineSnapshotJson.length > 64_000
          ? item.timelineSnapshotJson.slice(0, 64_000)
          : item.timelineSnapshotJson,
    }));
    localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Ignore localStorage quota failures cleanly
  }
}

/**
 * Enforces terminal cancellation immutability and deterministic deduplication
 * across clientJobId and serverJobId when recording or merging export history.
 * A cancelled export attempt must never transition to completed/processing or auto-restart.
 */
export function upsertExportAttemptSafely(
  prev: ExportAttempt[],
  incoming: ExportAttempt
): ExportAttempt[] {
  const incomingClientId =
    incoming.clientJobId || (!incoming.id.startsWith("srv_") ? incoming.id : undefined);

  const existingIdx = prev.findIndex((item) => {
    if (item.id === incoming.id) return true;
    if (incoming.serverJobId && item.serverJobId === incoming.serverJobId) return true;
    if (incomingClientId && item.id === incomingClientId) return true;
    if (item.clientJobId && item.clientJobId === incoming.id) return true;
    if (incomingClientId && item.clientJobId && item.clientJobId === incomingClientId) return true;
    return false;
  });

  if (existingIdx === -1) {
    return [incoming, ...prev].slice(0, MAX_PERSISTED_EXPORT_ATTEMPTS);
  }

  const existing = prev[existingIdx];
  // Preserve non-"srv_" local ID so cached IndexedDB MP4 blob lookup key stays intact
  const preservedId = !existing.id.startsWith("srv_")
    ? existing.id
    : incoming.clientJobId || existing.id;

  if (existing.status === "cancelled" && incoming.status !== "cancelled") {
    const patched: ExportAttempt = {
      ...existing,
      id: preservedId,
      serverJobId: incoming.serverJobId ?? existing.serverJobId,
      clientJobId: incomingClientId ?? existing.clientJobId,
    };
    const next = [...prev];
    next[existingIdx] = patched;
    return next;
  }

  const updated: ExportAttempt = {
    ...existing,
    ...incoming,
    id: preservedId,
    serverJobId: incoming.serverJobId ?? existing.serverJobId,
    clientJobId: incomingClientId ?? existing.clientJobId,
    timelineSnapshotJson:
      incoming.timelineSnapshotJson && incoming.timelineSnapshotJson.length > 2
        ? incoming.timelineSnapshotJson
        : existing.timelineSnapshotJson,
    totalDuration: incoming.totalDuration > 0 ? incoming.totalDuration : existing.totalDuration,
    exportDurationMs: incoming.exportDurationMs ?? existing.exportDurationMs,
    encoderUsed: incoming.encoderUsed ?? existing.encoderUsed,
    outputFilename: incoming.outputFilename ?? existing.outputFilename,
    outputSizeBytes: incoming.outputSizeBytes ?? existing.outputSizeBytes,
    validated: incoming.validated ?? existing.validated,
    outputDurationSeconds: incoming.outputDurationSeconds ?? existing.outputDurationSeconds,
    outputDimensions: incoming.outputDimensions ?? existing.outputDimensions,
    status: existing.status === "cancelled" ? "cancelled" : incoming.status,
  };
  const next = [...prev];
  next[existingIdx] = updated;
  return next;
}

export interface ServerVideoJobDto {
  _id?: string;
  id?: string;
  projectId?: string | null;
  operation: string;
  status: "queued" | "processing" | "completed" | "failed" | "cancelled" | "integration_required";
  sourceFilename: string;
  sourceSizeBytes?: number;
  inputParams?: Record<string, unknown>;
  result?: Record<string, unknown>;
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt?: string;
}

export function mapServerVideoJobToExportAttempt(job: ServerVideoJobDto): ExportAttempt | null {
  if (job.operation !== "export_mp4") return null;
  if (job.status === "queued" || job.status === "processing") return null;

  const serverId = String(job._id || job.id || "");
  if (!serverId) return null;

  const input = job.inputParams ?? {};
  const result = job.result ?? {};
  const rawSpec = typeof input.timeline_spec === "string" ? input.timeline_spec : "";
  let parsedSpec: {
    project?: { name?: string; aspectRatio?: AspectRatioOption; durationSeconds?: number };
    clips?: unknown[];
    burnSubtitles?: boolean;
  } = {};
  if (rawSpec) {
    try {
      parsedSpec = JSON.parse(rawSpec) as typeof parsedSpec;
    } catch {
      parsedSpec = {};
    }
  }

  const projectName =
    parsedSpec.project?.name?.trim() ||
    job.sourceFilename.replace(/\s*\(\+\d+\s+more\)$/, "") ||
    "Exported Sequence";

  const startedMs = job.startedAt ? Date.parse(job.startedAt) : NaN;
  const completedMs = job.completedAt ? Date.parse(job.completedAt) : NaN;
  const exportDurationMs =
    typeof result.exportDurationMs === "number"
      ? result.exportDurationMs
      : Number.isFinite(startedMs) && Number.isFinite(completedMs)
        ? Math.max(0, completedMs - startedMs)
        : undefined;

  const rawProfile = String(result.exportProfile || input.export_profile || "");
  const exportProfile: ExportProfileId | undefined =
    rawProfile === "fast_preview" || rawProfile === "balanced" || rawProfile === "high_quality"
      ? rawProfile
      : undefined;

  const rawEncMode = String(input.encoding_mode || "auto");
  const encodingMode: HardwareEncodingMode =
    rawEncMode === "cpu" || rawEncMode === "gpu" ? rawEncMode : "auto";

  const status: ExportAttempt["status"] =
    job.status === "completed" ||
    job.status === "failed" ||
    job.status === "cancelled" ||
    job.status === "integration_required"
      ? job.status
      : "failed";

  const clientJobId =
    typeof input.client_job_id === "string" && input.client_job_id.trim()
      ? input.client_job_id.trim()
      : typeof input.clientJobId === "string" && input.clientJobId.trim()
        ? input.clientJobId.trim()
        : undefined;

  return {
    id: `srv_${serverId}`,
    ...(clientJobId ? { clientJobId } : {}),
    serverJobId: serverId,
    projectId: job.projectId ? String(job.projectId) : "",
    projectName,
    aspectRatio: parsedSpec.project?.aspectRatio,
    resolution: String(input.resolution || "1080p"),
    exportProfile,
    encodingMode,
    encoderUsed: typeof result.encoderUsed === "string" ? result.encoderUsed : undefined,
    format: "mp4",
    fps: Number(input.fps || 24),
    clipCount: Array.isArray(parsedSpec.clips) ? parsedSpec.clips.length : 1,
    totalDuration: Number(parsedSpec.project?.durationSeconds || 0),
    exportDurationMs,
    burnSubtitles: Boolean(parsedSpec.burnSubtitles),
    status,
    message:
      job.errorMessage ||
      (status === "completed"
        ? `Exported ${String(result.outputFilename || "export.mp4")}`
        : status === "cancelled"
          ? "Export cancelled by user."
          : "Export failed."),
    requestedAt: job.createdAt || new Date().toISOString(),
    timelineSnapshotJson: rawSpec || "{}",
    outputFilename: typeof result.outputFilename === "string" ? result.outputFilename : undefined,
    outputSizeBytes:
      typeof result.outputSizeBytes === "number" ? result.outputSizeBytes : undefined,
    validated: typeof result.validated === "boolean" ? result.validated : undefined,
    outputDurationSeconds:
      typeof result.outputDurationSeconds === "number"
        ? result.outputDurationSeconds
        : undefined,
    outputDimensions:
      typeof result.outputDimensions === "string" ? result.outputDimensions : undefined,
  };
}

export function canRetryExportAttempt(attempt: ExportAttempt): boolean {
  return attempt.status === "failed" || attempt.status === "integration_required";
}
