import {
  circleToRing,
  prepareShapeGeometry,
  splitPathAtAntimeridian,
  splitRingAtAntimeridian,
} from '../src/campMap/antimeridian';
import {projectShape, screenBounds} from '../src/campMap/CampMapShapes';

const SEAM_RECTANGLE = [
  {latitude: -20, longitude: 170},
  {latitude: -20, longitude: 179},
  {latitude: 20, longitude: 179},
  {latitude: 20, longitude: -179},
  {latitude: -20, longitude: -179},
];

describe('CampMapAntimeridian', () => {
  it('splits an open line at the seam and duplicates the crossing point on both sides', () => {
    const path = [
      {latitude: 0, longitude: 179},
      {latitude: 0, longitude: -179},
      {latitude: 1, longitude: -178},
    ];
    const pieces = splitPathAtAntimeridian(path);

    expect(pieces).toHaveLength(2);
    expect(pieces[0][0]).toEqual({latitude: 0, longitude: 179});
    expect(pieces[0][1].longitude).toBe(180);
    expect(pieces[0][1].latitude).toBeCloseTo(0, 10);

    expect(pieces[1][0].longitude).toBe(-180);
    expect(pieces[1][0].latitude).toBeCloseTo(0, 10);
    expect(pieces[1][1]).toEqual({latitude: 0, longitude: -179});
    expect(pieces[1][2]).toEqual({latitude: 1, longitude: -178});
  });

  it('leaves a non-crossing path intact', () => {
    const path = [
      {latitude: 69, longitude: 20},
      {latitude: 70, longitude: 25},
      {latitude: 70.1, longitude: 28},
    ];
    const pieces = splitPathAtAntimeridian(path);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toEqual(path);
  });

  it('splits a closed ring crossing the seam into two seam-closed bands', () => {
    const rings = splitRingAtAntimeridian(SEAM_RECTANGLE);

    expect(rings).toHaveLength(2);
    const west = rings.find(ring => ring.every(point => point.longitude <= 0));
    const east = rings.find(ring => ring.every(point => point.longitude >= 0));
    expect(west).toBeDefined();
    expect(east).toBeDefined();

    expect(
      west.every(point => point.longitude >= -180 && point.longitude <= -170),
    ).toBe(true);
    expect(
      east.every(point => point.longitude >= 170 && point.longitude <= 180),
    ).toBe(true);

    // Each piece is closed along the antimeridian chord.
    expect(west.some(point => point.longitude === -180)).toBe(true);
    expect(east.some(point => point.longitude === 180)).toBe(true);
  });

  it('cuts a circle centered on the antimeridian into two compact arcs', () => {
    const center = {latitude: -16.7, longitude: 180};
    const ring = circleToRing(center, 50000, 72);
    expect(ring.length).toBe(72);

    const pieces = splitRingAtAntimeridian(ring);
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    for (const piece of pieces) {
      const longitudes = piece.map(point => point.longitude);
      const span = Math.max(...longitudes) - Math.min(...longitudes);
      // A 50 km circle is under 0.5° wide; the seam chord adds no longitude span.
      expect(span).toBeLessThan(2);
    }
  });

  it('projects a dateline-crossing circle as compact local pieces instead of a world-spanning ring', () => {
    const viewport = {
      width: 900,
      height: 700,
      center: {latitude: -16.7, longitude: 180},
      zoom: 8,
    };
    const shape = projectShape(
      {
        kind: 'circle',
        center: {latitude: -16.7, longitude: 180},
        radiusMeters: 40000,
        segments: 96,
      },
      viewport,
    );

    expect(shape.fillRings.length).toBeGreaterThanOrEqual(2);
    for (const ring of shape.fillRings) {
      const bounds = screenBounds([ring]);
      expect(bounds.width).toBeLessThan(220);
      expect(bounds.height).toBeLessThan(220);
    }

    // Every drawn segment must be a local sample step; no edge may leap across
    // the map the way the unsplit raw ring did.
    let maxEdge = 0;
    for (const piece of shape.outline) {
      for (let index = 1; index < piece.length; index += 1) {
        const edge = Math.hypot(
          piece[index].x - piece[index - 1].x,
          piece[index].y - piece[index - 1].y,
        );
        maxEdge = Math.max(maxEdge, edge);
      }
    }
    expect(maxEdge).toBeLessThan(40);
  });

  it('keeps a seam-crossing polygon compact in a world overview', () => {
    const viewport = {
      width: 1200,
      height: 800,
      center: {latitude: 0, longitude: 0},
      zoom: 0,
    };
    const shape = projectShape(
      {kind: 'polygon', points: SEAM_RECTANGLE},
      viewport,
    );
    expect(shape.fillRings).toHaveLength(2);
    for (const ring of shape.fillRings) {
      const bounds = screenBounds([ring]);
      // Each half is a 10°-wide band at the edge of the 256px world strip.
      expect(bounds.width).toBeLessThan(60);
    }
  });

  it('prepares line and polygon geometry through one seam-aware entry point', () => {
    const line = prepareShapeGeometry({
      kind: 'line',
      points: [
        {latitude: 0, longitude: 179},
        {latitude: 0, longitude: -179},
      ],
    });
    expect(line.outline.length).toBe(2);
    expect(line.fillRings).toEqual([]);

    const polygon = prepareShapeGeometry({
      kind: 'polygon',
      points: SEAM_RECTANGLE,
    });
    expect(polygon.fillRings.length).toBe(2);
    expect(polygon.outline.length).toBeGreaterThanOrEqual(2);
  });
});
