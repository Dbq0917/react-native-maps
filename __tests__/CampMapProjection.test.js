import {
  CampMapProjector,
  latitudeToWorldY,
  longitudeToWorldX,
  normalizeLongitude,
  regionFromViewport,
  viewportFromRegion,
  worldYToLatitude,
  worldXToLongitude,
} from '../src/campMap/projection';
import {generateCamps, LAPLAND_CAMPS} from '../src/campMap/campData';

const VIEWPORT = {
  width: 390,
  height: 844,
  center: {latitude: 69.5, longitude: 25},
  zoom: 4,
};

/** Independent Web Mercator reference written straight from the definition. */
function referenceProject(latitude, longitude, viewport) {
  const worldSize = 256 * 2 ** viewport.zoom;
  const latRad =
    (Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI) / 180;
  const wx = (longitude + 180) / 360;
  const wy = (1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2;
  const centerLatRad = (viewport.center.latitude * Math.PI) / 180;
  const cwx = (viewport.center.longitude + 180) / 360;
  const cwy = (1 - Math.asinh(Math.tan(centerLatRad)) / Math.PI) / 2;
  let dx = wx - cwx;
  dx -= Math.round(dx);
  return {
    x: viewport.width / 2 + dx * worldSize,
    y: viewport.height / 2 + (wy - cwy) * worldSize,
  };
}

describe('CampMapProjection', () => {
  it('uses the Web Mercator reference values at the equator and at 70°N', () => {
    expect(longitudeToWorldX(0)).toBeCloseTo(0.5, 12);
    expect(latitudeToWorldY(0)).toBeCloseTo(0.5, 12);
    // Cross-check the implementation against the equivalent asinh definition.
    const expectedY70 =
      (1 - Math.asinh(Math.tan((70 * Math.PI) / 180)) / Math.PI) / 2;
    expect(latitudeToWorldY(70)).toBeCloseTo(expectedY70, 12);
    expect(latitudeToWorldY(70)).toBeGreaterThan(0.2237);
    expect(latitudeToWorldY(70)).toBeLessThan(0.2239);
    expect(worldYToLatitude(latitudeToWorldY(70))).toBeCloseTo(70, 10);
    expect(worldXToLongitude(longitudeToWorldX(123.45))).toBeCloseTo(
      123.45,
      12,
    );
  });

  it('wraps longitudes into [-180, 180)', () => {
    expect(normalizeLongitude(190)).toBeCloseTo(-170, 12);
    expect(normalizeLongitude(-190)).toBeCloseTo(170, 12);
    expect(normalizeLongitude(360)).toBeCloseTo(0, 12);
    expect(normalizeLongitude(180)).toBeCloseTo(-180, 12);
  });

  it('keeps the same longitude pixel width at 70°N as at the equator', () => {
    // This is the Lapland regression: the buggy latitude-dependent x scale
    // stretched a 10° longitude gap by roughly half a screen at 70°N.
    const laplandViewport = {
      width: 390,
      height: 844,
      center: {latitude: 70, longitude: 25},
      zoom: 4,
    };
    const lapProjector = new CampMapProjector(laplandViewport);
    const lapWest = lapProjector.project({latitude: 70, longitude: 20});
    const lapEast = lapProjector.project({latitude: 70, longitude: 30});
    const lapGap = Math.abs(lapEast.x - lapWest.x);

    const equatorViewport = {
      width: 390,
      height: 844,
      center: {latitude: 0, longitude: 0},
      zoom: 4,
    };
    const equatorProjector = new CampMapProjector(equatorViewport);
    const eqWest = equatorProjector.project({latitude: 0, longitude: -5});
    const eqEast = equatorProjector.project({latitude: 0, longitude: 5});
    const equatorGap = Math.abs(eqEast.x - eqWest.x);

    expect(lapGap).toBeCloseTo(equatorGap, 9);
    expect(lapGap).toBeCloseTo((10 / 360) * 256 * 2 ** 4, 6);
  });

  it('keeps every Lapland camp on screen when the camera centers Lapland', () => {
    const projector = new CampMapProjector(VIEWPORT);
    for (const camp of LAPLAND_CAMPS) {
      const screen = projector.project(camp);
      expect(screen.x).toBeGreaterThanOrEqual(0);
      expect(screen.x).toBeLessThanOrEqual(VIEWPORT.width);
      expect(screen.y).toBeGreaterThanOrEqual(0);
      expect(screen.y).toBeLessThanOrEqual(VIEWPORT.height);
    }
  });

  it('matches an independent Mercator reference for random coordinates', () => {
    const projector = new CampMapProjector(VIEWPORT);
    const samples = [
      {latitude: 70.102, longitude: 27.873},
      {latitude: 69.045, longitude: 20.787},
      {latitude: -16.85, longitude: 179.92},
      {latitude: -33.9, longitude: 151.2},
      {latitude: 40.7, longitude: -74.0},
      {latitude: 84.9, longitude: -179.9},
      {latitude: -84.9, longitude: 179.9},
    ];
    for (const sample of samples) {
      const actual = projector.project(sample);
      const expected = referenceProject(
        sample.latitude,
        sample.longitude,
        VIEWPORT,
      );
      expect(Math.abs(actual.x - expected.x)).toBeLessThan(1e-6);
      expect(Math.abs(actual.y - expected.y)).toBeLessThan(1e-6);
    }
  });

  it('round-trips screen coordinates back to geographic coordinates', () => {
    const projector = new CampMapProjector(VIEWPORT);
    const samples = [
      {latitude: 69.9, longitude: 27.0},
      {latitude: 0, longitude: 0},
      {latitude: -45, longitude: 120},
      {latitude: 60, longitude: -150},
    ];
    for (const coordinate of samples) {
      const screen = projector.project(coordinate);
      const back = projector.unproject(screen);
      expect(back.latitude).toBeCloseTo(coordinate.latitude, 8);
      expect(back.longitude).toBeCloseTo(coordinate.longitude, 8);
    }
  });

  it('projects the two sides of the antimeridian next to each other when centered on it', () => {
    const seamViewport = {
      width: 800,
      height: 600,
      center: {latitude: -16.7, longitude: 180},
      zoom: 6,
    };
    const projector = new CampMapProjector(seamViewport);
    const east = projector.project({latitude: -16.7, longitude: 179.9});
    const west = projector.project({latitude: -16.7, longitude: -179.9});
    const expectedGap = (0.2 / 360) * 256 * 2 ** seamViewport.zoom;
    expect(Math.abs(east.x - west.x)).toBeCloseTo(expectedGap, 6);
    expect((east.x + west.x) / 2).toBeCloseTo(seamViewport.width / 2, 6);
  });

  it('places the seam at both world edges in a whole-world overview', () => {
    const worldViewport = {
      width: 1024,
      height: 600,
      center: {latitude: 0, longitude: 0},
      zoom: 0,
    };
    const projector = new CampMapProjector(worldViewport);
    const positiveSeam = projector.project({latitude: 0, longitude: 179.9});
    const negativeSeam = projector.project({latitude: 0, longitude: -179.9});
    // The 256px world strip is centered in the 1024px viewport; the 0.1° inset
    // places the points about 0.07px inside the strip edges.
    expect(positiveSeam.x).toBeGreaterThan(639.5);
    expect(positiveSeam.x).toBeLessThan(640.5);
    expect(negativeSeam.x).toBeGreaterThan(383.5);
    expect(negativeSeam.x).toBeLessThan(384.5);
  });

  it('converts between Region and viewport without changing the longitude span', () => {
    const region = {
      latitude: 69.65,
      longitude: 25,
      latitudeDelta: 0.5,
      longitudeDelta: 1,
    };
    const viewport = viewportFromRegion(region, 390, 844);
    const restored = regionFromViewport(viewport);
    expect(restored.longitudeDelta).toBeCloseTo(1, 6);
    expect(restored.longitude).toBeCloseTo(25, 10);
    expect(restored.latitude).toBeCloseTo(69.65, 10);
    expect(Number.isFinite(viewport.zoom)).toBe(true);
  });

  it('converts 500 camps through the typed-array frame path in under 4ms per frame', () => {
    const camps = generateCamps(500);
    const engine = new CampMapProjector({
      width: 1200,
      height: 800,
      center: {latitude: 20, longitude: 10},
      zoom: 3,
    });
    const worldX = new Float64Array(camps.length);
    const worldY = new Float64Array(camps.length);
    camps.forEach((camp, index) => {
      worldX[index] = (camp.longitude + 180) / 360;
      const lat = Math.max(-85.0511, Math.min(85.0511, camp.latitude));
      const latRad = (lat * Math.PI) / 180;
      worldY[index] =
        (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;
    });
    const outX = new Float64Array(camps.length);
    const outY = new Float64Array(camps.length);

    for (let warmup = 0; warmup < 20; warmup += 1) {
      engine.projectWorldArrays(worldX, worldY, camps.length, outX, outY);
    }
    const timings = [];
    for (let frame = 0; frame < 200; frame += 1) {
      const started = process.hrtime.bigint();
      engine.projectWorldArrays(worldX, worldY, camps.length, outX, outY);
      timings.push(Number(process.hrtime.bigint() - started) / 1_000_000);
    }
    timings.sort((a, b) => a - b);
    const median = timings[Math.floor(timings.length / 2)];
    const p95 = timings[Math.floor(timings.length * 0.95)];
    console.log(
      `[camp-map perf] 500 camps projection median=${median.toFixed(
        3,
      )}ms p95=${p95.toFixed(3)}ms`,
    );
    expect(median).toBeLessThan(4);
  });
});
