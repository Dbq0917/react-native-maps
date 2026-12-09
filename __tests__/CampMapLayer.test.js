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
    StyleSheet: {create: styles => styles},
  };
});

const RN = jest.requireMock('react-native');
const {CampMapLayer} = require('../src/campMap/CampMapLayer');
const {CampMapLayoutEngine} = require('../src/campMap/CampMapLayout');
const {DENSE_CLUSTER_CAMPS} = require('../src/campMap/campData');

const CLUSTER_VIEWPORT = {
  width: 390,
  height: 844,
  center: {latitude: 69.65, longitude: 18.95},
  zoom: 12,
};

describe('CampMapLayer', () => {
  it('renders cluster markers from the frame layout and forwards tap coordinates', async () => {
    const engine = new CampMapLayoutEngine(
      DENSE_CLUSTER_CAMPS,
      undefined,
      CLUSTER_VIEWPORT,
    );
    const frame = engine.getFrame();
    const onTapPoint = jest.fn();

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CampMapLayer frame={frame} onTapPoint={onTapPoint} />,
      );
    });

    const root = renderer.root;
    const layer = root.findByProps({testID: 'camp-map-layer'});
    expect(typeof layer.props.onPress).toBe('function');

    const clusterWrapper = root.findByProps({
      testID: `camp-marker-${frame.clusters[0].id}`,
    });
    const clusterMarker = frame.markers.find(
      marker => marker.kind === 'cluster',
    );
    const wrapperStyle = clusterWrapper.props.style;
    expect(wrapperStyle.position).toBe('absolute');
    expect(wrapperStyle.left).toBe(clusterMarker.left);
    expect(wrapperStyle.top).toBe(clusterMarker.top);
    expect(wrapperStyle.width).toBe(clusterMarker.width);

    // The cluster count is rendered inside the marker.
    const textNodes = root.findAllByType(RN.Text);
    expect(textNodes.some(node => node.props.children === 12)).toBe(true);

    await act(async () => {
      layer.props.onPress({
        nativeEvent: {locationX: 123, locationY: 456, pageX: 0, pageY: 0},
      });
    });
    expect(onTapPoint).toHaveBeenCalledWith(123, 456);

    await act(async () => {
      renderer.unmount();
    });
  });

  it('renders one positioned wrapper per visible camp marker with custom renderers', async () => {
    const camps = [
      {id: 'a', latitude: 69.045, longitude: 20.787},
      {id: 'b', latitude: -16.85, longitude: 179.92},
      {id: 'c', latitude: 35.676, longitude: 139.65},
    ];
    const engine = new CampMapLayoutEngine(
      camps,
      {clusteringEnabled: false},
      {width: 900, height: 600, center: {latitude: 20, longitude: 20}, zoom: 1},
    );
    const frame = engine.getFrame();
    const renderCampMarker = jest.fn(camp => (
      <RN.Text key={camp.id}>{`custom-${camp.id}`}</RN.Text>
    ));

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CampMapLayer frame={frame} renderCampMarker={renderCampMarker} />,
      );
    });

    expect(renderCampMarker).toHaveBeenCalledTimes(3);
    for (const marker of frame.markers) {
      const wrapper = renderer.root.findByProps({
        testID: `camp-marker-${marker.id}`,
      });
      expect(wrapper.props.style.left).toBe(marker.left);
      expect(wrapper.props.style.top).toBe(marker.top);
      expect(wrapper.props.pointerEvents).toBe('none');
    }
    const texts = renderer.root
      .findAllByType(RN.Text)
      .map(node => node.props.children);
    expect(texts).toEqual(
      expect.arrayContaining(['custom-a', 'custom-b', 'custom-c']),
    );

    await act(async () => {
      renderer.unmount();
    });
  });
});
