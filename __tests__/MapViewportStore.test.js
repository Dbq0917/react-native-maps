import {
  DEFAULT_LATITUDE_DELTA,
  DEFAULT_LONGITUDE_DELTA,
  DEFAULT_REGION,
  MapViewportStore,
  MemoryViewportStorage,
  VIEWPORT_RECORD_VERSION,
  clearSharedViewportStores,
  decodeViewport,
  getSharedViewportStore,
  normalizeRegion,
  serializeViewport,
} from '../src/MapViewportStore';

const CAMP_REGION = {
  latitude: 44.123,
  longitude: -72.456,
  latitudeDelta: 0.004,
  longitudeDelta: 0.002,
};

describe('MapViewportStore', () => {
  afterEach(() => {
    clearSharedViewportStores();
    jest.useRealTimers();
  });

  it('fills missing spans in center-only legacy records', () => {
    const region = normalizeRegion({latitude: 44.1, longitude: -72.5});

    expect(region).toEqual({
      latitude: 44.1,
      longitude: -72.5,
      latitudeDelta: DEFAULT_LATITUDE_DELTA,
      longitudeDelta: DEFAULT_LONGITUDE_DELTA,
    });
  });

  it('accepts alternate legacy field names', () => {
    expect(normalizeRegion({lat: 1, lng: 2})).toEqual({
      latitude: 1,
      longitude: 2,
      latitudeDelta: DEFAULT_LATITUDE_DELTA,
      longitudeDelta: DEFAULT_LONGITUDE_DELTA,
    });

    expect(normalizeRegion({center: {latitude: 3, longitude: 4}})).toEqual({
      latitude: 3,
      longitude: 4,
      latitudeDelta: DEFAULT_LATITUDE_DELTA,
      longitudeDelta: DEFAULT_LONGITUDE_DELTA,
    });

    expect(normalizeRegion({latitude: '5', longitude: '6'})).toEqual({
      latitude: 5,
      longitude: 6,
      latitudeDelta: DEFAULT_LATITUDE_DELTA,
      longitudeDelta: DEFAULT_LONGITUDE_DELTA,
    });

    expect(normalizeRegion([7, 8])).toEqual({
      latitude: 7,
      longitude: 8,
      latitudeDelta: DEFAULT_LATITUDE_DELTA,
      longitudeDelta: DEFAULT_LONGITUDE_DELTA,
    });
  });

  it('marks old records as migrated and new records as current', () => {
    const legacy = decodeViewport(
      JSON.stringify({latitude: 44.1, longitude: -72.5}),
    );
    const current = decodeViewport(serializeViewport(CAMP_REGION));

    expect(legacy).not.toBeNull();
    expect(legacy.version).toBe(0);
    expect(legacy.migrated).toBe(true);
    expect(legacy.region.latitudeDelta).toBe(DEFAULT_LATITUDE_DELTA);

    expect(current).not.toBeNull();
    expect(current.version).toBe(VIEWPORT_RECORD_VERSION);
    expect(current.migrated).toBe(false);
    expect(current.region).toEqual(CAMP_REGION);
  });

  it('restores a legacy record, then rewrites it in the new format', async () => {
    const storage = new MemoryViewportStorage({
      campsite: JSON.stringify({latitude: 44.1, longitude: -72.5}),
    });
    const store = new MapViewportStore({
      key: 'campsite',
      storage,
      debounceMs: 0,
    });

    await store.restore();

    expect(store.isHydrated).toBe(true);
    expect(store.getRegion()).toEqual({
      latitude: 44.1,
      longitude: -72.5,
      latitudeDelta: DEFAULT_LATITUDE_DELTA,
      longitudeDelta: DEFAULT_LONGITUDE_DELTA,
    });

    await store.flush();
    const rewritten = JSON.parse(storage.getItem('campsite'));
    expect(rewritten.version).toBe(VIEWPORT_RECORD_VERSION);
    expect(rewritten.latitudeDelta).toBe(DEFAULT_LATITUDE_DELTA);
  });

  it('continues from a persisted record in a fresh store', async () => {
    const storage = new MemoryViewportStorage();
    const first = new MapViewportStore({
      key: 'campsite',
      storage,
      debounceMs: 0,
    });

    first.setRegion(CAMP_REGION);
    expect(await first.flush()).toBe(true);

    const second = new MapViewportStore({key: 'campsite', storage});
    await second.restore();

    expect(second.getRegion()).toEqual(CAMP_REGION);
  });

  it('reads records stored under an older key and moves them forward', async () => {
    const storage = new MemoryViewportStorage({
      'legacy-campsite': JSON.stringify({latitude: 44.1, longitude: -72.5}),
    });
    const store = new MapViewportStore({
      key: 'campsite',
      storage,
      legacyKeys: ['legacy-campsite'],
      debounceMs: 0,
    });

    await store.restore();
    expect(store.getRegion().latitude).toBe(44.1);

    await store.flush();
    expect(JSON.parse(storage.getItem('campsite')).version).toBe(
      VIEWPORT_RECORD_VERSION,
    );
  });

  it('shares one store between maps using the same key', () => {
    const listMap = getSharedViewportStore('campsite');
    const detailMap = getSharedViewportStore('campsite');
    const seen = [];
    detailMap.subscribe(snapshot => seen.push(snapshot.region));

    expect(listMap).toBe(detailMap);

    listMap.setRegion(CAMP_REGION, {persist: false});
    expect(detailMap.getRegion()).toEqual(CAMP_REGION);
    expect(seen[seen.length - 1]).toEqual(CAMP_REGION);
  });

  it('keeps the new viewport when storage is full and saves after recovery', async () => {
    const storage = new MemoryViewportStorage();
    const originalSetItem = storage.setItem.bind(storage);
    const quotaError = Object.assign(new Error('storage is full'), {
      name: 'QuotaExceededError',
    });
    let full = true;
    storage.setItem = (key, value) => {
      if (full) {
        throw quotaError;
      }
      originalSetItem(key, value);
    };

    const errors = [];
    const store = new MapViewportStore({
      key: 'campsite',
      storage,
      debounceMs: 0,
      retryDelayMs: 10,
      onPersistenceError: error => errors.push(error),
    });

    store.setRegion(CAMP_REGION);
    expect(store.getRegion()).toEqual(CAMP_REGION);
    expect(await store.flush()).toBe(false);
    expect(errors).toEqual([quotaError]);

    full = false;
    expect(await store.flush()).toBe(true);
    expect(JSON.parse(storage.getItem('campsite'))).toMatchObject(CAMP_REGION);
  });

  it('falls back to the default viewport when storage cannot be read', async () => {
    const storage = new MemoryViewportStorage();
    storage.getItem = () => {
      throw Object.assign(new Error('storage is unavailable'), {
        name: 'QuotaExceededError',
      });
    };
    const store = new MapViewportStore({key: 'campsite', storage});

    await expect(store.restore()).resolves.toEqual(DEFAULT_REGION);
    expect(store.isHydrated).toBe(true);
  });

  it('does not swallow later writes when a restore read fails', async () => {
    const storage = new MemoryViewportStorage();
    const originalGetItem = storage.getItem.bind(storage);
    let readable = false;
    storage.getItem = key => {
      if (!readable) {
        throw new Error('storage is unavailable');
      }
      return originalGetItem(key);
    };

    const store = new MapViewportStore({
      key: 'campsite',
      storage,
      debounceMs: 0,
    });

    await store.restore();
    readable = true;
    store.setRegion(CAMP_REGION);

    expect(await store.flush()).toBe(true);
    expect(JSON.parse(storage.getItem('campsite'))).toMatchObject(CAMP_REGION);
  });

  it('retries a failed write automatically when storage recovers', async () => {
    const storage = new MemoryViewportStorage();
    const originalSetItem = storage.setItem.bind(storage);
    let attempts = 0;
    storage.setItem = (key, value) => {
      attempts += 1;
      if (attempts === 1) {
        throw Object.assign(new Error('storage is full'), {
          name: 'QuotaExceededError',
        });
      }
      originalSetItem(key, value);
    };

    const store = new MapViewportStore({
      key: 'campsite',
      storage,
      debounceMs: 0,
      retryDelayMs: 5,
      maxRetries: 2,
    });

    store.setRegion(CAMP_REGION);
    await new Promise(resolve => setTimeout(resolve, 30));

    expect(attempts).toBeGreaterThanOrEqual(2);
    expect(JSON.parse(storage.getItem('campsite'))).toMatchObject(CAMP_REGION);
  });
});
