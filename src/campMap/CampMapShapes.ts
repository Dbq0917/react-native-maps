import type {LatLng, Point} from '../sharedTypes';
import {prepareShapeGeometry} from './antimeridian';
import {
  CampMapProjector,
  lngLatToWorld,
  unwrapLongitude,
  type MapViewport,
} from './projection';

/**
 * Screen-space shape preparation for camp circles, lines and polygons.
 *
 * Geometry is first cut at the antimeridian by {@link prepareShapeGeometry}
 * and every resulting vertex is then projected with the same
 * {@link CampMapProjector} that places camp markers. Renderers (SVG paths,
 * react-native-svg, MapPolygon overlays or a custom canvas) can draw the
 * returned pieces directly; no component is allowed to re-project raw
 * longitudes itself.
 */

export type ScreenShapePiece = Point[];

export type ScreenShape = {
  /** Screen polyline pieces for outlines (already seam-split). */
  outline: ScreenShapePiece[];
  /** Screen closed-ring pieces for fills (already seam-split/closed). */
  fillRings: ScreenShapePiece[];
};

export type CampShapeInput = {
  kind: 'circle' | 'line' | 'polygon';
  center?: LatLng;
  radiusMeters?: number;
  points?: readonly LatLng[];
  segments?: number;
};

export function projectPath(
  path: readonly LatLng[],
  projector: CampMapProjector,
): ScreenShapePiece {
  return path.map(point => projector.project(point));
}

/**
 * Projects one seam-split piece as a continuous chain.
 *
 * The piece is first unwrapped into one longitude frame (so its segments stay
 * local), then the ENTIRE piece is shifted by whole worlds until its midpoint
 * is nearest the camera center. This is the path-aware counterpart of the
 * per-point wrap used for single markers: it keeps a seam-closed ring on the
 * correct edge of a whole-world overview and joins the two halves at the
 * screen center when the camera is centered on the dateline.
 */
export function projectPieceContinuously(
  piece: readonly LatLng[],
  viewport: MapViewport,
): ScreenShapePiece {
  if (piece.length === 0) {
    return [];
  }
  const projector = new CampMapProjector(viewport);
  const unwrappedLongitudes: number[] = [piece[0].longitude];
  for (let index = 1; index < piece.length; index += 1) {
    unwrappedLongitudes.push(
      unwrapLongitude(piece[index].longitude, unwrappedLongitudes[index - 1]),
    );
  }
  const midpoint =
    (Math.min(...unwrappedLongitudes) + Math.max(...unwrappedLongitudes)) / 2;
  const wholeWorldShift =
    Math.round((viewport.center.longitude - midpoint) / 360) * 360;

  return piece.map((point, index) => {
    const framedLongitude = unwrappedLongitudes[index] + wholeWorldShift;
    const world = lngLatToWorld({
      latitude: point.latitude,
      longitude: framedLongitude,
    });
    return projector.projectWorldAffine(world);
  });
}

export function projectShape(
  shape: CampShapeInput,
  viewport: MapViewport,
): ScreenShape {
  const geometry = prepareShapeGeometry(shape);
  return {
    outline: geometry.outline.map(piece =>
      projectPieceContinuously(piece, viewport),
    ),
    fillRings: geometry.fillRings.map(ring =>
      projectPieceContinuously(ring, viewport),
    ),
  };
}

/**
 * Bounding box of screen pieces. Used by tests and renderers to verify that a
 * dateline-crossing shape stays compact instead of spanning the whole map.
 */
export function screenBounds(pieces: readonly ScreenShapePiece[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const piece of pieces) {
    for (const point of piece) {
      if (point.x < minX) minX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.x > maxX) maxX = point.x;
      if (point.y > maxY) maxY = point.y;
    }
  }
  if (!Number.isFinite(minX)) {
    return {minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0};
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
