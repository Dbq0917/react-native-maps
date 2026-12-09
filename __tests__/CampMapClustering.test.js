import {clusterScreenPoints, spiderfyCluster} from '../src/campMap/clustering';
import {DENSE_CLUSTER_CAMPS, generateCamps} from '../src/campMap/campData';
import {CampMapProjector} from '../src/campMap/projection';

function projectCamps(camps, viewport) {
  const projector = new CampMapProjector(viewport);
  return camps.map(camp => {
    const point = projector.project(camp);
    return {id: camp.id, x: point.x, y: point.y};
  });
}

describe('CampMapClustering', () => {
  it('groups a dozen overlapping camps into one cluster with full membership', () => {
    const viewport = {
      width: 390,
      height: 844,
      center: {latitude: 69.65, longitude: 18.95},
      zoom: 12,
    };
    const points = projectCamps(DENSE_CLUSTER_CAMPS, viewport);
    const result = clusterScreenPoints(points, {distance: 46});

    expect(result.clusters).toHaveLength(1);
    const cluster = result.clusters[0];
    expect(cluster.count).toBe(12);
    expect(cluster.memberIds).toHaveLength(12);
    expect(result.clusterOf.size).toBe(12);
    // Cluster anchor is the screen centroid of the members.
    const meanX =
      points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const meanY =
      points.reduce((sum, point) => sum + point.y, 0) / points.length;
    expect(cluster.x).toBeCloseTo(meanX, 6);
    expect(cluster.y).toBeCloseTo(meanY, 6);
  });

  it('keeps geographically separated camps as standalone points', () => {
    const points = [
      {id: 'oslo', x: 100, y: 100},
      {id: 'tokyo', x: 900, y: 300},
      {id: 'sydney', x: 1200, y: 700},
    ];
    const result = clusterScreenPoints(points, {distance: 46});
    expect(result.clusters).toEqual([]);
    expect(result.clusterOf.size).toBe(0);
  });

  it('keeps cluster ids stable while panning at the same zoom', () => {
    const base = {width: 800, height: 600, zoom: 12};
    const viewportA = {...base, center: {latitude: 69.65, longitude: 18.95}};
    const viewportB = {...base, center: {latitude: 69.7, longitude: 19.1}};
    const resultA = clusterScreenPoints(
      projectCamps(DENSE_CLUSTER_CAMPS, viewportA),
    );
    const resultB = clusterScreenPoints(
      projectCamps(DENSE_CLUSTER_CAMPS, viewportB),
    );
    expect(resultA.clusters.map(cluster => cluster.id)).toEqual(
      resultB.clusters.map(cluster => cluster.id),
    );
    // Panning is a pure translation: relative geometry is unchanged.
    expect(resultA.clusters[0].count).toBe(resultB.clusters[0].count);
  });

  it('spiderfies members with non-overlapping spacing around the cluster center', () => {
    const points = projectCamps(DENSE_CLUSTER_CAMPS, {
      width: 390,
      height: 844,
      center: {latitude: 69.65, longitude: 18.95},
      zoom: 12,
    });
    const {clusters} = clusterScreenPoints(points, {distance: 46});
    const cluster = clusters[0];
    const positions = spiderfyCluster(cluster, {x: 200, y: 400}, {spacing: 44});

    expect(positions.size).toBe(12);
    const placed = [...positions.values()];
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const distance = Math.hypot(
          placed[i].x - placed[j].x,
          placed[i].y - placed[j].y,
        );
        expect(distance).toBeGreaterThanOrEqual(44 - 1e-9);
      }
    }
    // All members sit on the ring around the requested center.
    for (const position of placed) {
      expect(Math.hypot(position.x - 200, position.y - 400)).toBeCloseTo(
        44 / (2 * Math.sin(Math.PI / 12)),
        6,
      );
    }
  });

  it('handles a 500-camp clustering pass quickly', () => {
    const camps = generateCamps(500);
    const points = projectCamps(camps, {
      width: 1200,
      height: 800,
      center: {latitude: 20, longitude: 10},
      zoom: 3,
    });
    for (let warmup = 0; warmup < 20; warmup += 1) {
      clusterScreenPoints(points, {distance: 46});
    }
    const timings = [];
    let result;
    for (let run = 0; run < 100; run += 1) {
      const started = process.hrtime.bigint();
      result = clusterScreenPoints(points, {distance: 46});
      timings.push(Number(process.hrtime.bigint() - started) / 1_000_000);
    }
    timings.sort((a, b) => a - b);
    const median = timings[Math.floor(timings.length / 2)];
    console.log(
      `[camp-map cluster] 500 camps clustering median=${median.toFixed(
        3,
      )}ms, clusters=${result.clusters.length}`,
    );
    // The strict 4 ms drag budget is measured on the projection conversion and
    // the full frame; this O(n) clustering guard stays generous under load.
    expect(median).toBeLessThan(10);
  });
});
