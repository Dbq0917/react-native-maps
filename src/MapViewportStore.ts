import type {Region} from './sharedTypes';

export const DEFAULT_LATITUDE_DELTA = 0.0922;
export const DEFAULT_LONGITUDE_DELTA = 0.0421;
export const DEFAULT_REGION: Region = {
  latitude: 0,
  longitude: 0,
  latitudeDelta: DEFAULT_LATITUDE_DELTA,
  longitudeDelta: DEFAULT_LONGITUDE_DELTA,
};

export const DEFAULT_VIEWPORT_STORAGE_KEY = '@react-native-maps/viewport';
export const VIEWPORT_RECORD_VERSION = 2;

/**
 * Minimal key/value storage contract. AsyncStorage, MMKV and a plain
 * in-memory object can all be adapted to it.
 */
export type ViewportStorage = {
  getItem: (key: string) => Promise<string | null> | string | null;
  setItem: (key: string, value: string) => Promise<void> | void;
  removeItem?: (key: string) => Promise<void> | void;
};

export type ViewportErrorHandler = (error: unknown) => void;

export type MapViewportStoreOptions = {
  /** Identifies the logical viewport (for example, a campsite id). */
  key?: string;
  /** Overrides the key used to read and write the persisted record. */
  storageKey?: string;
  /** Additional keys to try while reading records written by older versions. */
  legacyKeys?: readonly string[];
  /** Passing `null` explicitly disables persistence. */
  storage?: ViewportStorage | null;
  defaultRegion?: Partial<Region>;
  /** Coalesces rapid region updates before writing. Defaults to 250ms. */
  debounceMs?: number;
  /** First delay used after a failed write. Defaults to 1000ms. */
  retryDelayMs?: number;
  /** Upper bound for exponential retry delays. Defaults to 30000ms. */
  maxRetryDelayMs?: number;
  /** Set to `Infinity` to keep retrying until the storage recovers. */
  maxRetries?: number;
  /** Defaults to `true`; set to `false` to keep the viewport in memory only. */
  autoPersist?: boolean;
  onPersistenceError?: ViewportErrorHandler;
  now?: () => number;
};

export type ViewportSnapshot = {
  region: Region;
  hydrated: boolean;
  pending: boolean;
  version: number;
  lastError: unknown | null;
};

export type ViewportChangeOptions = {
  /** Set to `false` for continuous gesture updates. Defaults to `true`. */
  persist?: boolean;
};

export type ViewportListener = (snapshot: ViewportSnapshot) => void;

export type DecodedViewport = {
  region: Region;
  version: number;
  migrated: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
};

const pickFiniteNumber = (
  value: unknown,
  keys: readonly string[],
): number | null => {
  if (!isRecord(value)) {
    return null;
  }

  for (const key of keys) {
    const candidate = toFiniteNumber(value[key]);
    if (candidate !== null) {
      return candidate;
    }
  }
  return null;
};

const positiveNumberOrNull = (value: unknown): number | null => {
  const number = toFiniteNumber(value);
  return number !== null && number > 0 ? number : null;
};

const resolveFallback = (fallback?: Partial<Region>): Region => ({
  latitude: toFiniteNumber(fallback?.latitude) ?? DEFAULT_REGION.latitude,
  longitude: toFiniteNumber(fallback?.longitude) ?? DEFAULT_REGION.longitude,
  latitudeDelta:
    positiveNumberOrNull(fallback?.latitudeDelta) ??
    DEFAULT_REGION.latitudeDelta,
  longitudeDelta:
    positiveNumberOrNull(fallback?.longitudeDelta) ??
    DEFAULT_REGION.longitudeDelta,
});

const safeJsonParse = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const parseLooseCoordinateString = (value: string): unknown => {
  const parts = value
    .trim()
    .split(/[,;\s]+/)
    .filter(Boolean);
  if (parts.length !== 2) {
    return null;
  }
  const latitude = Number(parts[0]);
  const longitude = Number(parts[1]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return {latitude, longitude};
};

const zoomToDelta = (zoom: number): number =>
  360 / Math.pow(2, Math.max(0, Math.min(30, zoom)));

const readCoordinates = (value: unknown): [number, number] | null => {
  if (Array.isArray(value) && value.length >= 2) {
    const longitude = toFiniteNumber(value[0]);
    const latitude = toFiniteNumber(value[1]);
    if (latitude !== null && longitude !== null) {
      return [latitude, longitude];
    }
  }
  return null;
};

type Center = {latitude: number; longitude: number};

const readCenter = (value: unknown): Center | null => {
  if (!isRecord(value)) {
    return null;
  }

  const latitude = pickFiniteNumber(value, [
    'latitude',
    'lat',
    'centerLatitude',
    'centerLat',
  ]);
  const longitude = pickFiniteNumber(value, [
    'longitude',
    'lng',
    'lon',
    'centerLongitude',
    'centerLng',
    'centerLon',
  ]);
  if (latitude !== null && longitude !== null) {
    return {latitude, longitude};
  }

  const coordinates = readCoordinates(value.coordinates);
  if (coordinates) {
    return {latitude: coordinates[0], longitude: coordinates[1]};
  }

  return null;
};

const findCenter = (value: unknown, depth = 0): Center | null => {
  if (depth > 3 || !isRecord(value)) {
    return null;
  }

  const direct = readCenter(value);
  if (direct) {
    return direct;
  }

  const nested = [
    value.region,
    value.viewport,
    value.center,
    value.coordinate,
    value.camera,
    (value.camera as Record<string, unknown> | undefined)?.center,
  ];
  for (const candidate of nested) {
    const center = findCenter(candidate, depth + 1);
    if (center) {
      return center;
    }
  }
  return null;
};

const findNumber = (
  value: unknown,
  keys: readonly string[],
  depth = 0,
): number | null => {
  if (depth > 3 || !isRecord(value)) {
    return null;
  }

  const direct = pickFiniteNumber(value, keys);
  if (direct !== null) {
    return direct;
  }

  const nested = [value.region, value.viewport, value, value.camera];
  for (const candidate of nested) {
    if (candidate === value) {
      continue;
    }
    const number = findNumber(candidate, keys, depth + 1);
    if (number !== null) {
      return number;
    }
  }
  return null;
};

export const isRegion = (value: unknown): value is Region => {
  if (!isRecord(value)) {
    return false;
  }
  return (
    toFiniteNumber(value.latitude) !== null &&
    toFiniteNumber(value.longitude) !== null &&
    positiveNumberOrNull(value.latitudeDelta) !== null &&
    positiveNumberOrNull(value.longitudeDelta) !== null
  );
};

/**
 * Accepts the current record shape, bare legacy `{latitude, longitude}`,
 * `{lat, lng}`, nested `region`/`camera`/`center` records, and JSON strings.
 * Missing or invalid spans fall back to the supplied defaults instead of
 * producing a zero-sized viewport.
 */
export const normalizeRegion = (
  value: unknown,
  fallback?: Partial<Region>,
): Region | null => {
  let candidate = value;
  if (typeof candidate === 'string') {
    candidate =
      safeJsonParse(candidate) ?? parseLooseCoordinateString(candidate);
  }
  if (Array.isArray(candidate)) {
    const latitude = toFiniteNumber(candidate[0]);
    const longitude = toFiniteNumber(candidate[1]);
    if (latitude === null || longitude === null) {
      return null;
    }
    const defaults = resolveFallback(fallback);
    return {
      latitude: Math.max(-90, Math.min(90, latitude)),
      longitude,
      latitudeDelta:
        positiveNumberOrNull(candidate[2]) ?? defaults.latitudeDelta,
      longitudeDelta:
        positiveNumberOrNull(candidate[3]) ?? defaults.longitudeDelta,
    };
  }
  if (!isRecord(candidate)) {
    return null;
  }

  const center = findCenter(candidate);
  if (!center) {
    return null;
  }

  const defaults = resolveFallback(fallback);
  const latitudeDelta = positiveNumberOrNull(
    findNumber(candidate, ['latitudeDelta', 'latDelta', 'deltaLatitude']),
  );
  const longitudeDelta = positiveNumberOrNull(
    findNumber(candidate, ['longitudeDelta', 'lngDelta', 'deltaLongitude']),
  );
  const zoom = findNumber(candidate, ['zoom', 'zoomLevel']);
  const zoomDelta = zoom !== null ? zoomToDelta(zoom) : null;

  return {
    latitude: Math.max(-90, Math.min(90, center.latitude)),
    longitude: center.longitude,
    latitudeDelta: latitudeDelta ?? zoomDelta ?? defaults.latitudeDelta,
    longitudeDelta: longitudeDelta ?? zoomDelta ?? defaults.longitudeDelta,
  };
};

export const regionsEqual = (a: Region, b: Region): boolean =>
  a.latitude === b.latitude &&
  a.longitude === b.longitude &&
  a.latitudeDelta === b.latitudeDelta &&
  a.longitudeDelta === b.longitudeDelta;

export const serializeViewport = (
  region: Region,
  updatedAt: number = Date.now(),
): string =>
  JSON.stringify({
    version: VIEWPORT_RECORD_VERSION,
    latitude: region.latitude,
    longitude: region.longitude,
    latitudeDelta: region.latitudeDelta,
    longitudeDelta: region.longitudeDelta,
    updatedAt,
  });

export const decodeViewport = (
  value: unknown,
  fallback?: Partial<Region>,
): DecodedViewport | null => {
  let candidate = value;
  if (typeof candidate === 'string') {
    candidate =
      safeJsonParse(candidate) ?? parseLooseCoordinateString(candidate);
  }
  if (Array.isArray(candidate)) {
    const region = normalizeRegion(candidate, fallback);
    return region ? {region, version: 0, migrated: true} : null;
  }
  if (!isRecord(candidate)) {
    return null;
  }

  const region = normalizeRegion(candidate, fallback);
  if (!region) {
    return null;
  }

  const rawVersion = toFiniteNumber(candidate.version ?? candidate.v);
  const version =
    rawVersion ?? (isRegion(candidate) ? VIEWPORT_RECORD_VERSION : 0);
  const migrated =
    version < VIEWPORT_RECORD_VERSION ||
    !isRegion(candidate) ||
    !positiveNumberOrNull(candidate.latitudeDelta) ||
    !positiveNumberOrNull(candidate.longitudeDelta);

  return {region, version, migrated};
};

export const parseViewport = (
  value: unknown,
  fallback?: Partial<Region>,
): Region | null => decodeViewport(value, fallback)?.region ?? null;

let defaultViewportStorage: ViewportStorage | null = null;

export const setDefaultViewportStorage = (
  storage: ViewportStorage | null,
): void => {
  defaultViewportStorage = storage;
};

export const getDefaultViewportStorage = (): ViewportStorage | null =>
  defaultViewportStorage;

const resolveStorage = (
  storage: ViewportStorage | null | undefined,
): ViewportStorage | null => {
  if (storage !== undefined) {
    return storage;
  }
  if (defaultViewportStorage) {
    return defaultViewportStorage;
  }

  try {
    const webStorage = (globalThis as {localStorage?: ViewportStorage})
      .localStorage;
    if (
      webStorage &&
      typeof webStorage.getItem === 'function' &&
      typeof webStorage.setItem === 'function'
    ) {
      return webStorage;
    }
  } catch {
    // Access to localStorage can throw in restricted environments.
  }

  return null;
};

export class MemoryViewportStorage implements ViewportStorage {
  private _items: Map<string, string>;

  constructor(initial?: Record<string, string>) {
    this._items = new Map(Object.entries(initial ?? {}));
  }

  getItem(key: string): string | null {
    return this._items.has(key) ? (this._items.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this._items.set(key, value);
  }

  removeItem(key: string): void {
    this._items.delete(key);
  }
}

export class MapViewportStore {
  private _region: Region;
  private _defaultRegion: Region;
  private _storage: ViewportStorage | null;
  private _storageKey: string;
  private _legacyKeys: string[];
  private _debounceMs: number;
  private _retryDelayMs: number;
  private _maxRetryDelayMs: number;
  private _maxRetries: number;
  private _autoPersist: boolean;
  private _onPersistenceError?: ViewportErrorHandler;
  private _now: () => number;
  private _listeners = new Set<ViewportListener>();
  private _snapshot: ViewportSnapshot;
  private _version = 0;
  private _hydrated = false;
  private _dirty = false;
  private _hasLocalChanges = false;
  private _disposed = false;
  private _saveTimer: ReturnType<typeof setTimeout> | null = null;
  private _retryAttempt = 0;
  private _savePromise: Promise<boolean> | null = null;
  private _restorePromise: Promise<Region> | null = null;
  private _lastError: unknown | null = null;

  constructor(options: MapViewportStoreOptions = {}) {
    this._defaultRegion =
      normalizeRegion(options.defaultRegion, DEFAULT_REGION) ?? DEFAULT_REGION;
    this._region = this._defaultRegion;
    this._storage = resolveStorage(options.storage);
    this._storageKey =
      options.storageKey ?? options.key ?? DEFAULT_VIEWPORT_STORAGE_KEY;
    this._legacyKeys = Array.from(
      new Set(
        (options.legacyKeys ?? []).filter(
          key => key && key !== this._storageKey,
        ),
      ),
    );
    this._debounceMs = Math.max(0, options.debounceMs ?? 250);
    this._retryDelayMs = Math.max(0, options.retryDelayMs ?? 1000);
    this._maxRetryDelayMs = Math.max(
      this._retryDelayMs,
      options.maxRetryDelayMs ?? 30000,
    );
    this._maxRetries = Number.isFinite(options.maxRetries)
      ? Math.max(0, options.maxRetries as number)
      : Infinity;
    this._autoPersist = options.autoPersist ?? true;
    this._onPersistenceError = options.onPersistenceError;
    this._now = options.now ?? Date.now;
    this._snapshot = this._buildSnapshot();
  }

  get region(): Region {
    return {...this._region};
  }

  get isHydrated(): boolean {
    return this._hydrated;
  }

  get hasPendingWrite(): boolean {
    return (
      this._dirty || this._saveTimer !== null || this._savePromise !== null
    );
  }

  get lastPersistenceError(): unknown | null {
    return this._lastError;
  }

  getSnapshot(): ViewportSnapshot {
    return this._snapshot;
  }

  getRegion(): Region {
    return {...this._region};
  }

  getDefaultRegion(): Region {
    return {...this._defaultRegion};
  }

  subscribe(listener: ViewportListener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  subscribeToRegion(listener: (region: Region) => void): () => void {
    return this.subscribe(snapshot => listener(snapshot.region));
  }

  setRegion(value: unknown, options: ViewportChangeOptions = {}): Region {
    const region = normalizeRegion(value, this._region);
    if (!region) {
      return {...this._region};
    }

    const changed = !regionsEqual(region, this._region);
    if (changed) {
      this._region = region;
      this._version += 1;
      this._hasLocalChanges = true;
    }

    if (options.persist !== false && this._autoPersist) {
      this._scheduleSave(this._debounceMs);
    }

    if (changed) {
      this._notify();
    }
    return {...this._region};
  }

  restore(): Promise<Region> {
    if (this._restorePromise) {
      return this._restorePromise;
    }

    this._restorePromise = this._restoreFromStorage();
    return this._restorePromise;
  }

  whenHydrated(): Promise<Region> {
    return this.restore();
  }

  async flush(): Promise<boolean> {
    if (this._saveTimer !== null) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    if (this._savePromise) {
      await this._savePromise;
    }
    if (this._dirty && !this._disposed) {
      return this._saveNow();
    }
    return !this.hasPendingWrite;
  }

  dispose(): void {
    this._disposed = true;
    if (this._saveTimer !== null) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this._listeners.clear();
  }

  private async _restoreFromStorage(): Promise<Region> {
    if (!this._storage) {
      this._markHydrated();
      return {...this._region};
    }

    let decoded: DecodedViewport | null = null;
    let needsMigration = false;
    try {
      const keys = [this._storageKey, ...this._legacyKeys];
      for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index];
        const raw = await this._storage.getItem(key);
        if (raw === null || raw === undefined) {
          continue;
        }
        decoded = decodeViewport(raw, this._defaultRegion);
        if (decoded) {
          needsMigration = decoded.migrated || index > 0;
          break;
        }
      }
    } catch (error) {
      this._lastError = error;
      this._reportError(error);
    }

    if (decoded && !this._hasLocalChanges) {
      this._region = decoded.region;
      this._version += 1;
    }

    this._markHydrated();

    if (decoded && needsMigration && !this._disposed) {
      this._scheduleSave(0);
    }

    return {...this._region};
  }

  private _markHydrated(): void {
    this._hydrated = true;
    this._notify();
  }

  private _scheduleSave(delay: number): void {
    if (!this._autoPersist || !this._storage || this._disposed) {
      return;
    }

    this._dirty = true;
    if (this._saveTimer !== null) {
      clearTimeout(this._saveTimer);
    }
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._saveNow().catch(() => {});
    }, Math.max(0, delay));
  }

  private _scheduleRetry(): void {
    if (!this._autoPersist || this._disposed) {
      return;
    }
    if (this._retryAttempt >= this._maxRetries) {
      return;
    }

    const delay = Math.min(
      this._maxRetryDelayMs,
      this._retryDelayMs * Math.pow(2, this._retryAttempt),
    );
    this._retryAttempt += 1;
    this._scheduleSave(delay);
  }

  private _saveNow(): Promise<boolean> {
    if (this._disposed) {
      return Promise.resolve(false);
    }
    if (!this._storage) {
      this._dirty = false;
      this._notify();
      return Promise.resolve(true);
    }

    if (this._savePromise) {
      const pending = this._savePromise;
      return pending.then(success => {
        if (success && this._dirty) {
          return this._saveNow();
        }
        return success && !this._dirty;
      });
    }

    this._dirty = false;
    const storage = this._storage;
    const payload = serializeViewport(this._region, this._now());
    const save = (async (): Promise<boolean> => {
      // Yield once so `_savePromise` is assigned before a synchronous storage
      // adapter can finish the write and clear it in `finally`.
      await Promise.resolve();
      try {
        await storage.setItem(this._storageKey, payload);
        this._lastError = null;
        this._retryAttempt = 0;
        return true;
      } catch (error) {
        this._dirty = true;
        this._lastError = error;
        this._reportError(error);
        this._scheduleRetry();
        return false;
      } finally {
        this._savePromise = null;
        if (this._dirty && this._saveTimer === null && !this._disposed) {
          this._scheduleSave(0);
        }
        this._notify();
      }
    })();

    this._savePromise = save;
    this._notify();
    return save;
  }

  private _reportError(error: unknown): void {
    if (!this._onPersistenceError) {
      return;
    }
    try {
      this._onPersistenceError(error);
    } catch {
      // Observability callbacks must never break map rendering.
    }
  }

  private _buildSnapshot(): ViewportSnapshot {
    return {
      region: {...this._region},
      hydrated: this._hydrated,
      pending: this.hasPendingWrite,
      version: this._version,
      lastError: this._lastError,
    };
  }

  private _notify(): void {
    this._snapshot = this._buildSnapshot();
    for (const listener of Array.from(this._listeners)) {
      try {
        listener(this._snapshot);
      } catch {
        // A subscriber must not be able to prevent other maps from syncing.
      }
    }
  }
}

const sharedViewportStores = new Map<string, MapViewportStore>();

/**
 * Returns one store per key so every map mounted for the same campsite sees
 * the same region and receives updates when another map moves.
 */
export const getSharedViewportStore = (
  key: string,
  options: Omit<MapViewportStoreOptions, 'key'> = {},
): MapViewportStore => {
  let store = sharedViewportStores.get(key);
  if (!store) {
    store = new MapViewportStore({...options, key});
    sharedViewportStores.set(key, store);
  }
  return store;
};

export const clearSharedViewportStores = (): void => {
  for (const store of sharedViewportStores.values()) {
    store.dispose();
  }
  sharedViewportStores.clear();
};

export default MapViewportStore;
