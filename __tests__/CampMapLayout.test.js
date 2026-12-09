import {CampMapLayoutEngine} from '../src/campMap/CampMapLayout';
import {
  DENSE_CLUSTER_CAMPS,
  LAPLAND_CAMPS,
  generateCamps,
} from '../src/campMap/campData';

const LAPLAND_VIEWPORT = {
  width: 390,
  height: 844,
  center: {latitude: 69.7, longitude: 24.5},
  zoom: 5,
};

const SPARSE_CAMPS = [
  {id: 'oslo', name: 'Oslo', latitude: 59.9139, longitude: 10.7522},
  {id: 'rovaniemi', name: 'Rovaniemi', latitude: 66.5039, longitude: 25.7294},
  {id: 'kilpisjarvi', name: 'Kilpisjärvi', latitude: 69.045, longitude: 20.787},
  {id: 'tokyo', name: 'Tokyo', latitude: 35.6762, longitude: 139.6503},
  {id: 'sydney', name: 'Sydney', latitude: -33.8688, longitude: 151.2093},
  {id: 'newyork', name: 'New York', latitude: 40.7128, longitude: -74.006},
  {id: 'saopaulo', name: 'São Paulo', latitude: -23.5505, longitude: -46.6333},
  {id: 'nairobi', name: 'Nairobi', latitude: -1.2921, longitude: 36.8219},
  {id: 'reykjavik', name: 'Reykjavík', latitude: 64.1466, longitude: -21.9426},
  {id: 'anchorage', name: 'Anchorage', latitude: 61.2181, longitude: -149.9003},
];

describe('CampMapLayoutEngine', () => {
  it('projects every Lapland camp on screen with the canonical Mercator pipeline', () => {
    const engine = new CampMapLayoutEngine(
      LAPLAND_CAMPS,
      {
        clusteringEnabled: false,
        marker: {width: 36, height: 40, anchorX: 18, anchorY: 40},
      },
      LAPLAND_VIEWPORT,
    );
    const frame = engine.getFrame();

    expect(frame.markers).toHaveLength(LAPLAND_CAMPS.length);
    for (const marker of frame.markers) {
      expect(marker.visible).toBe(true);
      // The box is positioned exactly from the anchor.
      expect(marker.left).toBeCloseTo(marker.x - marker.anchorX, 9);
      expect(marker.top).toBeCloseTo(marker.y - marker.anchorY, 9);
      // The engine's own projection agrees with the layout anchor.
      expect(engine.projectCamp(marker.id)).toEqual({x: marker.x, y: marker.y});
    }
  });

  it('clusters overlapping Lapland camps and makes every high-latitude camp selectable', () => {
    const engine = new CampMapLayoutEngine(
      LAPLAND_CAMPS,
      undefined,
      LAPLAND_VIEWPORT,
    );
    let frame = engine.getFrame();

    // The Kilpisjärvi/Saana pair (~2.5px apart at this zoom) and the
    // Utsjoki/Nuorgam/Tana group must become cluster markers.
    expect(frame.clusters.length).toBeGreaterThanOrEqual(2);
    const clusterMemberIds = frame.clusters.flatMap(
      cluster => cluster.memberIds,
    );
    expect(clusterMemberIds).toContain('lap-kilpisjarvi');
    expect(clusterMemberIds).toContain('lap-saana');
    expect(clusterMemberIds).toContain('lap-nuorgam');

    // Every rendered marker's center resolves to its own cluster or camp.
    for (const marker of frame.markers) {
      const pick = engine.pickAt(
        marker.left + marker.width / 2,
        marker.top + marker.height / 2,
      );
      expect(pick).not.toBeNull();
      if (marker.kind === 'cluster') {
        expect(pick?.kind).toBe('cluster');
        if (pick.kind === 'cluster') {
          expect(pick.clusterId).toBe(marker.id);
        }
      } else {
        expect(pick?.kind).toBe('camp');
        if (pick.kind === 'camp') {
          expect(pick.campId).toBe(marker.id);
        }
      }
    }

    // Expanding each Lapland cluster spiders its members apart; every member
    // icon is then hit-testable at its own box center.
    for (const cluster of frame.clusters) {
      frame = engine.expandCluster(cluster.id);
      const spiderMarkers = frame.markers.filter(
        marker => marker.kind === 'camp' && marker.clusterId === cluster.id,
      );
      expect(spiderMarkers).toHaveLength(cluster.count);
      for (const marker of spiderMarkers) {
        const pick = engine.pickAt(
          marker.left + marker.width / 2,
          marker.top + marker.height / 2,
        );
        expect(pick?.kind === 'camp' && pick.campId === marker.id).toBe(true);
      }
      engine.expandCluster(null);
    }
  });

  it('keeps three coordinate sources identical: projector, layout and picker', () => {
    const viewport = {
      width: 1200,
      height: 800,
      center: {latitude: 20, longitude: 10},
      zoom: 2,
    };
    const engine = new CampMapLayoutEngine(
      SPARSE_CAMPS,
      {clusteringEnabled: false},
      viewport,
    );
    const frame = engine.getFrame();

    for (const marker of frame.markers) {
      const projected = engine.projectCamp(marker.id);
      expect(projected).toEqual({x: marker.x, y: marker.y});
      expect(frame.screenPositions.get(marker.id)).toEqual({
        x: marker.x,
        y: marker.y,
      });

      // Independent hand-computed Mercator screen coordinate.
      const camp = SPARSE_CAMPS.find(item => item.id === marker.id);
      const worldSize = 256 * 2 ** viewport.zoom;
      const latRad = (camp.latitude * Math.PI) / 180;
      const wy = (1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2;
      const cLatRad = (viewport.center.latitude * Math.PI) / 180;
      const cwy = (1 - Math.asinh(Math.tan(cLatRad)) / Math.PI) / 2;
      const expectedY = viewport.height / 2 + (wy - cwy) * worldSize;
      expect(marker.y).toBeCloseTo(expectedY, 6);

      const pick = engine.pickAt(
        marker.left + marker.width / 2,
        marker.top + marker.height / 2,
      );
      expect(pick?.kind === 'camp' && pick.campId === marker.id).toBe(true);
    }
  });

  it('shows a dense clump as one cluster and lets every camp be selected after expansion', () => {
    const viewport = {
      width: 390,
      height: 844,
      center: {latitude: 69.65, longitude: 18.95},
      zoom: 12,
    };
    const engine = new CampMapLayoutEngine(
      DENSE_CLUSTER_CAMPS,
      undefined,
      viewport,
    );
    let frame = engine.getFrame();

    expect(frame.clusters).toHaveLength(1);
    const cluster = frame.clusters[0];
    expect(cluster.count).toBe(12);
    const clusterMarkers = frame.markers.filter(
      marker => marker.kind === 'cluster',
    );
    const campMarkers = frame.markers.filter(marker => marker.kind === 'camp');
    expect(clusterMarkers).toHaveLength(1);
    expect(campMarkers).toHaveLength(0);

    // Tapping the cluster circle selects the cluster (the UI then expands).
    const clusterPick = engine.pickAt(cluster.x, cluster.y);
    expect(clusterPick?.kind).toBe('cluster');
    if (clusterPick.kind === 'cluster') {
      expect(clusterPick.clusterId).toBe(cluster.id);
    }
    const edgePick = engine.pickAt(
      cluster.x + clusterMarkers[0].width / 2 + 4,
      cluster.y,
    );
    expect(edgePick?.kind).toBe('cluster');

    // Expand into a spider: one marker per camp, no cluster marker.
    frame = engine.expandCluster(cluster.id);
    expect(frame.expandedClusterId).toBe(cluster.id);
    expect(
      frame.markers.filter(marker => marker.kind === 'cluster'),
    ).toHaveLength(0);
    const spiderMarkers = frame.markers.filter(
      marker => marker.kind === 'camp',
    );
    expect(spiderMarkers).toHaveLength(12);

    // Every spidered icon is visually distinct and its hit resolves to itself.
    const positions = new Set();
    for (const marker of spiderMarkers) {
      positions.add(`${marker.x.toFixed(2)},${marker.y.toFixed(2)}`);
      const pick = engine.pickAt(
        marker.left + marker.width / 2,
        marker.top + marker.height / 2,
      );
      expect(pick?.kind).toBe('camp');
      if (pick.kind === 'camp') {
        expect(pick.campId).toBe(marker.id);
      }
    }
    expect(positions.size).toBe(12);
  });

  it('dissolves the cluster into individual markers when zoomed in enough', () => {
    const viewport = {
      width: 390,
      height: 844,
      center: {latitude: 69.65, longitude: 18.95},
      zoom: 16,
    };
    const engine = new CampMapLayoutEngine(
      DENSE_CLUSTER_CAMPS,
      undefined,
      viewport,
    );
    const frame = engine.getFrame();

    expect(frame.clusters).toHaveLength(0);
    const campMarkers = frame.markers.filter(marker => marker.kind === 'camp');
    expect(campMarkers).toHaveLength(12);
    for (const marker of campMarkers) {
      const pick = engine.pickAt(
        marker.left + marker.width / 2,
        marker.top + marker.height / 2,
      );
      expect(pick?.kind === 'camp' && pick.campId === marker.id).toBe(true);
    }
  });

  it('clears a stale expansion when a viewport change dissolves the cluster', () => {
    const engine = new CampMapLayoutEngine(DENSE_CLUSTER_CAMPS, undefined, {
      width: 390,
      height: 844,
      center: {latitude: 69.65, longitude: 18.95},
      zoom: 12,
    });
    const clustered = engine.getFrame();
    const clusterId = clustered.clusters[0].id;
    engine.expandCluster(clusterId);
    expect(engine.getFrame().expandedClusterId).toBe(clusterId);

    const zoomedFrame = engine.setViewport({
      width: 390,
      height: 844,
      center: {latitude: 69.65, longitude: 18.95},
      zoom: 16,
    });
    expect(zoomedFrame.expandedClusterId).toBeNull();
    expect(zoomedFrame.clusters).toHaveLength(0);
  });

  it('returns no pick for empty map areas', () => {
    const engine = new CampMapLayoutEngine(
      SPARSE_CAMPS,
      {clusteringEnabled: false},
      {
        width: 1200,
        height: 800,
        center: {latitude: 20, longitude: 10},
        zoom: 2,
      },
    );
    expect(engine.pickAt(5, 5)).toBeNull();
    expect(engine.pickAt(1195, 795)).toBeNull();
  });

  it('translates marker positions with the camera during a pan', () => {
    const engine = new CampMapLayoutEngine(
      SPARSE_CAMPS,
      {clusteringEnabled: false},
      {
        width: 1200,
        height: 800,
        center: {latitude: 20, longitude: 10},
        zoom: 2,
      },
    );
    const before = engine
      .getFrame()
      .markers.find(marker => marker.id === 'nairobi');
    const afterFrame = engine.setViewport({
      width: 1200,
      height: 800,
      center: {latitude: 20, longitude: 12},
      zoom: 2,
    });
    const after = afterFrame.markers.find(marker => marker.id === 'nairobi');
    const worldSize = 256 * 2 ** 2;
    // Center moved 2° east: everything shifts left by 2/360 * worldSize.
    expect(after.x - before.x).toBeCloseTo(-(2 / 360) * worldSize, 6);
    expect(after.y - before.y).toBeCloseTo(0, 9);
  });

  it('builds a 500-camp frame (projection + clustering) with low per-frame cost', () => {
    const camps = generateCamps(500);
    const engine = new CampMapLayoutEngine(camps, undefined, {
      width: 1200,
      height: 800,
      center: {latitude: 20, longitude: 10},
      zoom: 3,
    });
    for (let warmup = 0; warmup < 10; warmup += 1) {
      engine.setViewport({
        width: 1200,
        height: 800,
        center: {latitude: 20 + warmup * 0.01, longitude: 10 + warmup * 0.01},
        zoom: 3,
      });
    }
    const timings = [];
    for (let frame = 0; frame < 100; frame += 1) {
      const started = process.hrtime.bigint();
      const result = engine.setViewport({
        width: 1200,
        height: 800,
        center: {latitude: 20 + frame * 0.001, longitude: 10 + frame * 0.001},
        zoom: 3,
      });
      timings.push(Number(process.hrtime.bigint() - started) / 1_000_000);
      expect(result.markers.length).toBeGreaterThan(0);
    }
    timings.sort((a, b) => a - b);
    const median = timings[Math.floor(timings.length / 2)];
    console.log(
      `[camp-map frame] 500 camps full frame median=${median.toFixed(3)}ms`,
    );
    // The strict 4 ms drag conversion budget is enforced in
    // CampMapProjection.test.js on the typed-array projection pass. This whole
    // frame also clusters and builds layouts; use a contention-tolerant guard.
    expect(median).toBeLessThan(12);
  });
});
