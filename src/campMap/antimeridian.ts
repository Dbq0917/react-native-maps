import type {LatLng} from '../sharedTypes';
import {normalizeLongitude, unwrapLongitude} from './projection';

/**
 * Antimeridian (±180°) geometry handling.
 *
 * A shape that crosses the antimeridian contains consecutive coordinates such
 * as `{longitude: 179.9}` followed by `{longitude: -179.9}`. A naive renderer
 * connects them with a straight segment across the whole longitude range, so a
 * circle around the dateline grows into a ring spanning the entire map and a
 * filled polygon covers half the world.
 *
 * The helpers below cut lines and closed rings at the seam and insert exact
 * intersection points at ±180°. When the resulting pieces are projected with
 * the seam-aware {@link CampMapProjector}, the two halves meet at the same
 * screen location and the crossing shape renders as one coherent whole.
 */

export const ANTIMERIDIAN_LONGITUDE = 180;
export const EARTH_RADIUS_METERS = 6378137;

/** True when the raw `[-180, 180]` edge jumps across the antimeridian. */
export function edgeCrossesAntimeridian(a: LatLng, b: LatLng): boolean {
  return Math.abs(a.longitude - b.longitude) > ANTIMERIDIAN_LONGITUDE;
}

function interpolateCrossingLatitude(a: LatLng, b: LatLng): number {
  const unwrappedB = unwrapLongitude(b.longitude, a.longitude);
  const boundary =
    a.longitude >= 0 ? ANTIMERIDIAN_LONGITUDE : -ANTIMERIDIAN_LONGITUDE;
  const denominator = unwrappedB - a.longitude;
  if (denominator === 0) {
    return (a.latitude + b.latitude) / 2;
  }
  const t = (boundary - a.longitude) / denominator;
  return a.latitude + (b.latitude - a.latitude) * t;
}

/**
 * Splits an open polyline at every antimeridian crossing. Each returned segment
 * is a continuous chain whose raw longitudes stay inside one side of the
 * seam; crossing points are duplicated with the `+180` and `-180`
 * representations so adjacent pieces share the exact same geographic point.
 */
export function splitPathAtAntimeridian(points: readonly LatLng[]): LatLng[][] {
  if (points.length === 0) {
    return [];
  }

  const normalized = points.map(point => ({
    latitude: point.latitude,
    longitude: normalizeLongitude(point.longitude),
  }));

  const segments: LatLng[][] = [[{...normalized[0]}]];

  for (let index = 1; index < normalized.length; index += 1) {
    const previous = normalized[index - 1];
    const current = normalized[index];
    const active = segments[segments.length - 1];

    if (edgeCrossesAntimeridian(previous, current)) {
      const crossingLatitude = interpolateCrossingLatitude(previous, current);
      const positiveBoundary: LatLng = {
        latitude: crossingLatitude,
        longitude: ANTIMERIDIAN_LONGITUDE,
      };
      const negativeBoundary: LatLng = {
        latitude: crossingLatitude,
        longitude: -ANTIMERIDIAN_LONGITUDE,
      };
      // Finish the piece on the side the edge left from.
      active.push(
        previous.longitude >= 0 ? positiveBoundary : negativeBoundary,
      );
      // Start the next piece on the opposite representation.
      segments.push([
        previous.longitude >= 0 ? negativeBoundary : positiveBoundary,
        {...current},
      ]);
    } else {
      active.push({...current});
    }
  }

  return segments.filter(segment => segment.length > 0);
}

/**
 * Splits a closed ring (circle outline, polygon boundary) into one or more
 * closed rings that never cross the seam. Every arc between two seam crossings
 * is closed along the antimeridian chord, so each returned ring is a valid
 * fillable polygon and the pieces together reconstruct the original shape.
 *
 * The input ring is treated cyclically: the edge from the last point back to
 * the first is checked as well.
 */
export function splitRingAtAntimeridian(ring: readonly LatLng[]): LatLng[][] {
  if (ring.length === 0) {
    return [];
  }
  if (ring.length < 3) {
    return [
      ring.map(point => ({
        latitude: point.latitude,
        longitude: normalizeLongitude(point.longitude),
      })),
    ];
  }

  const normalizedRing = ring.map(point => ({
    latitude: point.latitude,
    longitude: normalizeLongitude(point.longitude),
  }));

  const crosses = ring.some((point, index) =>
    edgeCrossesAntimeridian(
      normalizedRing[index],
      normalizedRing[(index + 1) % normalizedRing.length],
    ),
  );
  const hasSeamVertex = ring.some(
    point =>
      Math.abs(normalizeLongitude(point.longitude)) === ANTIMERIDIAN_LONGITUDE,
  );

  if (!crosses && !hasSeamVertex) {
    return [normalizedRing.map(point => ({...point}))];
  }

  // Build the cyclic node stream. Seam crossings become tagged nodes; ordinary
  // vertices keep their raw normalized longitudes.
  type Node = {latitude: number; longitude: number; seam: boolean};
  const nodes: Node[] = [];

  for (let index = 0; index < ring.length; index += 1) {
    const a = normalizedRing[index];
    const b = normalizedRing[(index + 1) % normalizedRing.length];
    nodes.push({latitude: a.latitude, longitude: a.longitude, seam: false});

    if (edgeCrossesAntimeridian(a, b)) {
      nodes.push({
        latitude: interpolateCrossingLatitude(a, b),
        longitude: ANTIMERIDIAN_LONGITUDE,
        seam: true,
      });
    } else if (Math.abs(b.longitude) === ANTIMERIDIAN_LONGITUDE) {
      nodes.push({latitude: b.latitude, longitude: b.longitude, seam: true});
    }
  }

  // Collect arcs between consecutive seam nodes in cyclic order.
  const seamIndices = nodes
    .map((node, index) => (node.seam ? index : -1))
    .filter(index => index >= 0);

  // A ring that only touches the seam at a vertex without crossing needs no
  // split (all edges stay on one side).
  if (seamIndices.length === 0) {
    return [ring.map(point => ({...point}))];
  }

  const pieces: LatLng[][] = [];
  for (let seamOrder = 0; seamOrder < seamIndices.length; seamOrder += 1) {
    const start = seamIndices[seamOrder];
    const end = seamIndices[(seamOrder + 1) % seamIndices.length];
    const arcNodes: Node[] = [];
    let cursor = start;
    arcNodes.push(nodes[cursor]);
    let guard = 0;
    while (cursor !== end && guard <= nodes.length + 1) {
      cursor = (cursor + 1) % nodes.length;
      arcNodes.push(nodes[cursor]);
      guard += 1;
    }

    const interior = arcNodes.slice(1, -1);
    if (interior.length === 0) {
      // Two seam nodes connected directly along the seam: the closing chord
      // itself, not an area piece.
      continue;
    }

    // Pick the seam representation that matches the side the arc lives on.
    const referenceLongitude =
      interior.find(node => Math.abs(node.longitude) < ANTIMERIDIAN_LONGITUDE)
        ?.longitude ??
      arcNodes[1]?.longitude ??
      0;
    const boundarySign = referenceLongitude >= 0 ? 1 : -1;
    const boundaryLongitude = boundarySign * ANTIMERIDIAN_LONGITUDE;

    const ringPiece: LatLng[] = arcNodes.map((node, nodeIndex) => {
      if (nodeIndex === 0 || nodeIndex === arcNodes.length - 1) {
        return {latitude: node.latitude, longitude: boundaryLongitude};
      }
      return {latitude: node.latitude, longitude: node.longitude};
    });
    pieces.push(ringPiece);
  }

  return pieces.length > 0
    ? pieces
    : [normalizedRing.map(point => ({...point}))];
}

/**
 * Samples a circle on the spherical Earth using the great-circle destination
 * formula. The returned ring is NOT closed (the last sample is one step before
 * the first); pass it to {@link splitRingAtAntimeridian} for fill rendering or
 * append the first point for an outline.
 */
export function circleToRing(
  center: LatLng,
  radiusMeters: number,
  segments = 64,
  radiusEarth: number = EARTH_RADIUS_METERS,
): LatLng[] {
  const radiusAngular = radiusMeters / radiusEarth;
  const centerLatRad = (center.latitude * Math.PI) / 180;
  const centerLngRad = (center.longitude * Math.PI) / 180;
  const ring: LatLng[] = [];

  for (let segment = 0; segment < segments; segment += 1) {
    const bearing = (segment / segments) * 2 * Math.PI;
    const sinCenterLat = Math.sin(centerLatRad);
    const cosCenterLat = Math.cos(centerLatRad);
    const sinRadius = Math.sin(radiusAngular);
    const cosRadius = Math.cos(radiusAngular);

    const latitudeRad = Math.asin(
      sinCenterLat * cosRadius + cosCenterLat * sinRadius * Math.cos(bearing),
    );
    const longitudeRad =
      centerLngRad +
      Math.atan2(
        Math.sin(bearing) * sinRadius * cosCenterLat,
        cosRadius - sinCenterLat * Math.sin(latitudeRad),
      );

    ring.push({
      latitude: (latitudeRad * 180) / Math.PI,
      longitude: (longitudeRad * 180) / Math.PI,
    });
  }

  return ring;
}

/** Convenience: circle radius expressed in degrees of latitude. */
export function circleToRingDegrees(
  center: LatLng,
  radiusDegrees: number,
  segments = 64,
): LatLng[] {
  return circleToRing(
    center,
    radiusDegrees * ((Math.PI / 180) * EARTH_RADIUS_METERS),
    segments,
  );
}

/**
 * Prepares any camp shape for rendering: returns the path pieces for an outline
 * and the closed rings for a fill, all cut at the antimeridian.
 */
export function prepareShapeGeometry(shape: {
  kind: 'circle' | 'line' | 'polygon';
  center?: LatLng;
  radiusMeters?: number;
  points?: readonly LatLng[];
  segments?: number;
}): {outline: LatLng[][]; fillRings: LatLng[][]} {
  let sourceRing: readonly LatLng[] = [];
  if (shape.kind === 'circle' && shape.center) {
    sourceRing = circleToRing(
      shape.center,
      shape.radiusMeters ?? 1000,
      shape.segments ?? 64,
    );
  } else if (shape.points) {
    sourceRing = shape.points;
  }

  if (shape.kind === 'line') {
    return {outline: splitPathAtAntimeridian(sourceRing), fillRings: []};
  }

  const closedForOutline =
    sourceRing.length > 0 ? [...sourceRing, sourceRing[0]] : sourceRing;
  return {
    outline: splitPathAtAntimeridian(closedForOutline),
    fillRings: splitRingAtAntimeridian(sourceRing),
  };
}
