import React from 'react';
import {
  getSharedViewportStore,
  type MapViewportStore,
  type MapViewportStoreOptions,
  type ViewportSnapshot,
  type ViewportStorage,
} from './MapViewportStore';
import type {Region} from './sharedTypes';

export type UseMapViewportOptions = {
  /** Logical viewport key shared by every map for the same place. */
  key: string;
  /** Use an existing store instead of the module-level shared registry. */
  store?: MapViewportStore;
  storage?: ViewportStorage | null;
  defaultRegion?: Partial<Region>;
  legacyKeys?: readonly string[];
  debounceMs?: number;
  retryDelayMs?: number;
  maxRetryDelayMs?: number;
  maxRetries?: number;
  autoPersist?: boolean;
  restoreOnMount?: boolean;
  onPersistenceError?: MapViewportStoreOptions['onPersistenceError'];
};

export type MapViewportBinding = {
  store: MapViewportStore;
  region: Region;
  snapshot: ViewportSnapshot;
  hydrated: boolean;
  pending: boolean;
  setRegion: (region: Region) => Region;
  onRegionChange: (region: Region) => Region;
  onRegionChangeComplete: (region: Region) => Region;
  restore: () => Promise<Region>;
  flush: () => Promise<boolean>;
};

/**
 * Binds a MapView's region prop and region callbacks to a shared store.
 * rapid drag updates are propagated without writing on every frame; the
 * completed region is persisted.
 */
export const useMapViewport = (
  options: UseMapViewportOptions,
): MapViewportBinding => {
  const {
    key,
    store: providedStore,
    storage,
    defaultRegion,
    legacyKeys,
    debounceMs,
    retryDelayMs,
    maxRetryDelayMs,
    maxRetries,
    autoPersist,
    restoreOnMount = true,
    onPersistenceError,
  } = options;

  const store = React.useMemo(
    () =>
      providedStore ??
      getSharedViewportStore(key, {
        storage,
        defaultRegion,
        legacyKeys,
        debounceMs,
        retryDelayMs,
        maxRetryDelayMs,
        maxRetries,
        autoPersist,
        onPersistenceError,
      }),
    [
      providedStore,
      key,
      storage,
      defaultRegion,
      legacyKeys,
      debounceMs,
      retryDelayMs,
      maxRetryDelayMs,
      maxRetries,
      autoPersist,
      onPersistenceError,
    ],
  );

  const [snapshot, setSnapshot] = React.useState(() => store.getSnapshot());

  React.useEffect(() => {
    setSnapshot(store.getSnapshot());
    const unsubscribe = store.subscribe(setSnapshot);
    if (restoreOnMount && !store.isHydrated) {
      store.restore().catch(() => {});
    }
    return unsubscribe;
  }, [store, restoreOnMount]);

  const setRegion = React.useCallback(
    (region: Region) => store.setRegion(region),
    [store],
  );

  const onRegionChange = React.useCallback(
    (region: Region) => store.setRegion(region, {persist: false}),
    [store],
  );

  const onRegionChangeComplete = React.useCallback(
    (region: Region) => store.setRegion(region),
    [store],
  );

  return {
    store,
    region: snapshot.region,
    snapshot,
    hydrated: snapshot.hydrated,
    pending: snapshot.pending,
    setRegion,
    onRegionChange,
    onRegionChangeComplete,
    restore: () => store.restore(),
    flush: () => store.flush(),
  };
};

export const useSharedMapViewport = useMapViewport;
