import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';

jest.mock('react-native', () => {
  const MockReact = require('react');
  const View = props => MockReact.createElement('View', props);
  const Text = props => MockReact.createElement('Text', props);
  const Pressable = props => MockReact.createElement('Pressable', props);
  return {
    View,
    Text,
    Pressable,
    StyleSheet: {
      create: styles => styles,
      absoluteFill: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
      },
    },
  };
});

jest.mock('../src/MapView', () => {
  const MockReact = require('react');
  const MockMapView = MockReact.forwardRef((props, _ref) =>
    MockReact.createElement('MapView', props),
  );
  return {__esModule: true, default: MockMapView};
});

const {CampMapView} = require('../src/campMap/CampMapView');
const {DENSE_CLUSTER_CAMPS} = require('../src/campMap/campData');

// longitudeDelta chosen so viewportFromRegion yields zoom 12 at 390px width.
const INITIAL_REGION = {
  latitude: 69.65,
  longitude: 18.95,
  latitudeDelta: 0.2,
  longitudeDelta: (360 * 390) / (256 * 2 ** 12),
};

describe('CampMapView', () => {
  it('wires native region changes to the shared frame and taps through to selection', async () => {
    const onSelectCamp = jest.fn();
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CampMapView
          camps={DENSE_CLUSTER_CAMPS}
          initialRegion={INITIAL_REGION}
          onSelectCamp={onSelectCamp}
        />,
      );
    });

    const root = renderer.root;

    // Report the real container size from onLayout.
    const container = root.findByProps({testID: 'camp-map-view'});
    await act(async () => {
      container.props.onLayout({
        nativeEvent: {layout: {width: 390, height: 844, x: 0, y: 0}},
      });
    });

    // The mocked native MapView exposes the region change callback.
    const mapView = root.findByType('MapView');
    expect(typeof mapView.props.onRegionChange).toBe('function');
    await act(async () => {
      mapView.props.onRegionChange(INITIAL_REGION, {isGesture: true});
    });

    // The dense fjord camps render as one cluster marker.
    const clusterWrapper = root.findByProps({
      testID: 'camp-marker-cluster-dense-01',
    });
    const clusterStyle = clusterWrapper.props.style;
    expect(clusterStyle.width).toBeGreaterThan(0);

    // The overlay is pass-through in CampMapView; the native MapView press
    // position feeds the same engine used for layout and hit testing.
    const layer = root.findByProps({testID: 'camp-map-layer'});
    expect(layer.props.pointerEvents).toBe('none');
    const clusterMapView = root.findByType('MapView');
    await act(async () => {
      clusterMapView.props.onPress({
        nativeEvent: {
          locationX: clusterStyle.left + clusterStyle.width / 2,
          locationY: clusterStyle.top + clusterStyle.height / 2,
          pageX: 0,
          pageY: 0,
          position: {
            x: clusterStyle.left + clusterStyle.width / 2,
            y: clusterStyle.top + clusterStyle.height / 2,
          },
          coordinate: {latitude: 69.65, longitude: 18.95},
        },
      });
    });

    // Spider expansion renders every member, including dense-01.
    const memberWrapper = root.findByProps({testID: 'camp-marker-dense-01'});
    expect(memberWrapper).toBeDefined();
    const memberStyle = memberWrapper.props.style;

    // Tap dense-01's rendered box center through the MapView press event and
    // verify the selection callback. Re-query MapView after expansion.
    const expandedMapView = root.findByType('MapView');
    await act(async () => {
      expandedMapView.props.onPress({
        nativeEvent: {
          locationX: memberStyle.left + memberStyle.width / 2,
          locationY: memberStyle.top + memberStyle.height / 2,
          pageX: 0,
          pageY: 0,
          position: {
            x: memberStyle.left + memberStyle.width / 2,
            y: memberStyle.top + memberStyle.height / 2,
          },
          coordinate: {latitude: 69.65, longitude: 18.95},
        },
      });
    });
    expect(onSelectCamp).toHaveBeenCalledTimes(1);
    expect(onSelectCamp.mock.calls[0][0].id).toBe('dense-01');

    await act(async () => {
      renderer.unmount();
    });
  });
});
