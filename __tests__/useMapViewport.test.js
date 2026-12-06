import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {
  MemoryViewportStorage,
  clearSharedViewportStores,
} from '../src/MapViewportStore';
import {useMapViewport} from '../src/useMapViewport';

const CAMP_REGION = {
  latitude: 44.123,
  longitude: -72.456,
  latitudeDelta: 0.004,
  longitudeDelta: 0.002,
};

const Capture = ({binding}) => {
  const viewport = useMapViewport({
    key: 'hook-campsite',
    storage: binding.storage,
    debounceMs: 0,
    autoPersist: false,
  });
  binding.current = viewport;
  return null;
};

describe('useMapViewport', () => {
  afterEach(() => {
    clearSharedViewportStores();
  });

  it('keeps two mounted maps on the same region', async () => {
    const storage = new MemoryViewportStorage();
    const listMap = {storage, current: null};
    const detailMap = {storage, current: null};

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <>
          <Capture binding={listMap} />
          <Capture binding={detailMap} />
        </>,
      );
      await Promise.resolve();
    });

    await act(async () => {
      listMap.current.onRegionChangeComplete(CAMP_REGION);
    });

    expect(listMap.current.region).toEqual(CAMP_REGION);
    expect(detailMap.current.region).toEqual(CAMP_REGION);
    expect(listMap.current.store).toBe(detailMap.current.store);

    await act(async () => {
      renderer.unmount();
    });
  });

  it('restores the previous viewport when the map remounts', async () => {
    const storage = new MemoryViewportStorage();
    const firstScreen = {storage, current: null};
    const secondScreen = {storage, current: null};

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(<Capture binding={firstScreen} />);
      await Promise.resolve();
    });

    await act(async () => {
      firstScreen.current.onRegionChangeComplete(CAMP_REGION);
    });
    await act(async () => {
      renderer.unmount();
    });

    await act(async () => {
      renderer = TestRenderer.create(<Capture binding={secondScreen} />);
      await Promise.resolve();
    });

    expect(secondScreen.current.region).toEqual(CAMP_REGION);

    await act(async () => {
      renderer.unmount();
    });
  });
});
