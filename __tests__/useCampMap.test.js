import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {useCampMap} from '../src/campMap/useCampMap';
import {DENSE_CLUSTER_CAMPS} from '../src/campMap/campData';

const VIEWPORT = {
  width: 390,
  height: 844,
  center: {latitude: 69.65, longitude: 18.95},
  zoom: 12,
};

function Harness({options, probe}) {
  probe.current = useCampMap(options);
  return null;
}

describe('useCampMap', () => {
  it('expands a cluster on tap and selects the exact spidered camp', async () => {
    const onSelectCamp = jest.fn();
    const onClusterPress = jest.fn();
    const probe = {current: null};
    const options = {
      camps: DENSE_CLUSTER_CAMPS,
      viewport: VIEWPORT,
      onSelectCamp,
      onClusterPress,
    };

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <Harness options={options} probe={probe} />,
      );
    });

    expect(probe.current.frame.clusters).toHaveLength(1);
    const cluster = probe.current.frame.clusters[0];

    let pick;
    await act(async () => {
      pick = probe.current.handleTapPoint(cluster.x, cluster.y);
    });

    expect(pick.kind).toBe('cluster');
    expect(onClusterPress).toHaveBeenCalledWith(cluster);
    expect(probe.current.frame.expandedClusterId).toBe(cluster.id);
    expect(
      probe.current.frame.markers.filter(marker => marker.kind === 'camp'),
    ).toHaveLength(12);

    const memberMarker = probe.current.frame.markers.find(
      marker => marker.kind === 'camp',
    );
    await act(async () => {
      probe.current.handleTapPoint(
        memberMarker.left + memberMarker.width / 2,
        memberMarker.top + memberMarker.height / 2,
      );
    });

    expect(onSelectCamp).toHaveBeenCalledTimes(1);
    expect(onSelectCamp.mock.calls[0][0].id).toBe(memberMarker.id);
    expect(probe.current.selectedCampId).toBe(memberMarker.id);
    expect(probe.current.frame.selectedCampId).toBe(memberMarker.id);

    await act(async () => {
      renderer.unmount();
    });
  });

  it('updates the frame when the viewport changes during a drag', async () => {
    const probe = {current: null};
    const options = {camps: DENSE_CLUSTER_CAMPS, viewport: VIEWPORT};

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <Harness options={options} probe={probe} />,
      );
    });

    const before = probe.current.frame.screenPositions.get('dense-01');
    const nextViewport = {
      ...VIEWPORT,
      center: {latitude: 69.65, longitude: 19.1},
    };
    await act(async () => {
      probe.current.setViewport(nextViewport);
    });
    const after = probe.current.frame.screenPositions.get('dense-01');
    const worldSize = 256 * 2 ** VIEWPORT.zoom;
    expect(after.x - before.x).toBeCloseTo(
      -((19.1 - 18.95) / 360) * worldSize,
      6,
    );

    await act(async () => {
      renderer.unmount();
    });
  });
});
