import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';

jest.mock('../src/MapView', () => {
  const MockReact = require('react');
  const MockMapView = MockReact.forwardRef((props, _ref) =>
    MockReact.createElement('MapView', props),
  );
  return {__esModule: true, default: MockMapView};
});

import {clearSharedViewportStores} from '../src/MapViewportStore';
import {ViewportMapView} from '../src/ViewportMapView';

const CAMP_REGION = {
  latitude: 44.123,
  longitude: -72.456,
  latitudeDelta: 0.004,
  longitudeDelta: 0.002,
};

describe('ViewportMapView', () => {
  afterEach(() => {
    clearSharedViewportStores();
  });

  it('keeps list and detail maps on the same viewport', async () => {
    const viewport = {
      key: 'wrapper-campsite',
      storage: null,
      autoPersist: false,
    };

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <>
          <ViewportMapView viewport={viewport} />
          <ViewportMapView viewport={viewport} />
        </>,
      );
    });

    const maps = () => renderer.root.findAllByType('MapView');

    await act(async () => {
      maps()[0].props.onRegionChangeComplete(CAMP_REGION);
    });

    expect(maps()).toHaveLength(2);
    expect(maps()[0].props.region).toEqual(CAMP_REGION);
    expect(maps()[1].props.region).toEqual(CAMP_REGION);

    await act(async () => {
      renderer.unmount();
    });
  });
});
