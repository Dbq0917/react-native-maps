import type {LatLng, Point, Region} from '../sharedTypes';

/**
 * Shared coordinate pipeline for the camp map layer.
 *
 * Every screen position in the camp UI (marker layout, the click hit test and
 * any caller-computed coordinates) must go through {@link CampMapProjector}.
 * There is intentionally no second lat/lng -> pixel implementation anywhere in
 * the camp map modules: the previous bug came from three divergent formulas
 * (custom screen math, marker placement and hit testing) that drifted by more
 * than ten pixels.
 *
 * The projection is Web Mercator (EPSG:3857), the same projection used by
 * Google Maps and Apple MapKit behind react-native-maps. In Mercator space the
 * x axis is linear in longitude, so a longitude difference has the same pixel
 * width at every latitude. The old linear mapping that multiplied the
 * longitude scale by a latitude-dependent factor stretched high-latitude
 * longitude gaps (Lapland at ~70°N drifted by almost half a screen).
 */

export const MERCATOR_MAX_LATITUDE = 85.0511287798066;
export const EARTH_RADIUS_METERS = 6378137;
export const WORLD_TILE_SIZE = 256;

/**
 * A camera viewport in CSS pixels. `center` is the geographic point shown at
 * the middle of the view and `zoom` is the fractional Web Mercator zoom level
 * (the world is `WORLD_TILE_SIZE * 2 ** zoom` pixels wide).
 */
export type MapViewport = {
  width: number;
  height: number;
  center: LatLng;
  zoom: number;
};

/** Normalized Mercator world coordinates; both axes run from 0 to 1, y down. */
export type WorldPoint = Point;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Clamps a latitude to the valid Web Mercator domain. */
export const clampLatitude = (latitude: number): number =>
  clamp(latitude, -MERCATOR_MAX_LATITUDE, MERCATOR_MAX_LATITUDE);

/**
 * Wraps any longitude into the half-open range `[-180, 180)`.
 * `180` and `-180` (the same antimeridian) both normalize to `-180`.
 */
export function normalizeLongitude(longitude: number): number {
  const wrapped = ((((longitude + 180) % 360) + 360) % 360) - 180;
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

/** Longitude (degrees) -> normalized Mercator x in `[0, 1]`. */
export function longitudeToWorldX(longitude: number): number {
  return (longitude + 180) / 360;
}

/** Latitude (degrees) -> normalized Mercator y in `[0, 1]`, origin top-left. */
export function latitudeToWorldY(latitude: number): number {
  const latRad = (clampLatitude(latitude) * Math.PI) / 180;
  // y = (1 - ln(tan φ + sec φ) / π) / 2 = (1 - asinh(tan φ) / π) / 2
  const mercator = Math.log(Math.tan(latRad) + 1 / Math.cos(latRad));
  return (1 - mercator / Math.PI) / 2;
}

/** Normalized Mercator x -> longitude (degrees). */
export function worldXToLongitude(worldX: number): number {
  return worldX * 360 - 180;
}

/** Normalized Mercator y -> latitude (degrees). Input is clamped to `[0, 1]`. */
export function worldYToLatitude(worldY: number): number {
  const y = clamp(worldY, 0, 1);
  const latRad = 2 * Math.atan(Math.exp(Math.PI * (1 - 2 * y))) - Math.PI / 2;
  return (latRad * 180) / Math.PI;
}

/** Converts a geographic coordinate to normalized world coordinates. */
export function lngLatToWorld(coords: LatLng): WorldPoint {
  return {
    x: longitudeToWorldX(coords.longitude),
    y: latitudeToWorldY(coords.latitude),
  };
}

/** Converts normalized world coordinates back to a geographic coordinate. */
export function worldToLngLat(world: WorldPoint): LatLng {
  return {
    longitude: normalizeLongitude(worldXToLongitude(world.x)),
    latitude: worldYToLatitude(world.y),
  };
}

/** World size in CSS pixels at the given (possibly fractional) zoom. */
export function worldPixelsAtZoom(zoom: number): number {
  return WORLD_TILE_SIZE * 2 ** zoom;
}

/**
 * Shifts `longitude` by whole multiples of 360° so that it is as close as
 * possible to `referenceLongitude`. This is the building block for
 * antimeridian-safe chains and screen wrapping.
 */
export function unwrapLongitude(
  longitude: number,
  referenceLongitude: number,
): number {
  return longitude + 360 * Math.round((referenceLongitude - longitude) / 360);
}

/**
 * Builds a {@link MapViewport} from a react-native-maps `Region`.
 *
 * `longitudeDelta` is the longitude span visible across `width` pixels, which
 * fixes the zoom because the Mercator world is `256 * 2**zoom` pixels wide.
 */
export function viewportFromRegion(
  region: Region,
  width: number,
  height: number,
): MapViewport {
  const safeDelta = region.longitudeDelta > 0 ? region.longitudeDelta : 360;
  const zoom = Math.log2((360 * width) / (safeDelta * WORLD_TILE_SIZE));
  return {
    width,
    height,
    center: {latitude: region.latitude, longitude: region.longitude},
    zoom: Number.isFinite(zoom) ? zoom : 0,
  };
}

/**
 * Converts a viewport back to a react-native-maps `Region`. The latitude span
 * is derived from the Mercator y scale so list/detail screens can share it.
 */
export function regionFromViewport(viewport: MapViewport): Region {
  const worldSize = worldPixelsAtZoom(viewport.zoom);
  const centerWorldY = latitudeToWorldY(viewport.center.latitude);
  const halfHeightWorld = viewport.height / worldSize / 2;
  const north = worldYToLatitude(centerWorldY - halfHeightWorld);
  const south = worldYToLatitude(centerWorldY + halfHeightWorld);
  return {
    latitude: viewport.center.latitude,
    longitude: viewport.center.longitude,
    latitudeDelta: Math.abs(north - south),
    longitudeDelta: (360 * viewport.width) / worldSize,
  };
}

/**
 * The single coordinate authority used by layout, rendering and hit testing.
 *
 * Screen x wraps around the viewport center with the shortest 360° delta, so a
 * camp at 179°E while the camera is centered on 180° lands just to the east of
 * center together with the camp at -179°W. Without this wrap those two camps
 * would project to opposite edges of the screen (or outside it).
 */
export class CampMapProjector {
  readonly viewport: MapViewport;
  readonly worldSize: number;
  readonly centerWorld: WorldPoint;

  constructor(viewport: MapViewport) {
    this.viewport = viewport;
    this.worldSize = worldPixelsAtZoom(viewport.zoom);
    this.centerWorld = lngLatToWorld(viewport.center);
  }

  /** Normalized world coordinates -> screen pixels relative to the viewport. */
  projectWorld(world: WorldPoint): Point {
    let deltaX = world.x - this.centerWorld.x;
    deltaX -= Math.round(deltaX);
    return {
      x: this.viewport.width / 2 + deltaX * this.worldSize,
      y:
        this.viewport.height / 2 +
        (world.y - this.centerWorld.y) * this.worldSize,
    };
  }

  /**
   * Affine screen transform in a continuous world frame with NO per-point
   * wrapping. Used for already-split path pieces whose longitude frame was
   * chosen as a whole (see `projectPieceContinuously`), so a seam closure edge
   * never gets flipped to the opposite world edge.
   */
  projectWorldAffine(world: WorldPoint): Point {
    return {
      x:
        this.viewport.width / 2 +
        (world.x - this.centerWorld.x) * this.worldSize,
      y:
        this.viewport.height / 2 +
        (world.y - this.centerWorld.y) * this.worldSize,
    };
  }

  /** Geographic coordinate -> screen pixels. */
  project(coords: LatLng): Point {
    return this.projectWorld(lngLatToWorld(coords));
  }

  /** Screen pixels -> geographic coordinate (inverse of {@link project}). */
  unproject(point: Point): LatLng {
    const worldX =
      this.centerWorld.x + (point.x - this.viewport.width / 2) / this.worldSize;
    const worldY =
      this.centerWorld.y +
      (point.y - this.viewport.height / 2) / this.worldSize;
    return {
      longitude: normalizeLongitude(worldXToLongitude(worldX)),
      latitude: worldYToLatitude(worldY),
    };
  }

  /**
   * Tight per-frame hot path: transforms precomputed normalized world arrays
   * into screen arrays with one affine expression per point. Allocation-free
   * when `outX`/`outY` are supplied and reused between frames.
   */
  projectWorldArrays(
    worldX: Float64Array,
    worldY: Float64Array,
    count: number,
    outX: Float64Array,
    outY: Float64Array,
  ): void {
    const {width, height} = this.viewport;
    const {x: centerX, y: centerY} = this.centerWorld;
    const scale = this.worldSize;
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    for (let i = 0; i < count; i += 1) {
      let deltaX = worldX[i] - centerX;
      deltaX -= Math.round(deltaX);
      outX[i] = halfWidth + deltaX * scale;
      outY[i] = halfHeight + (worldY[i] - centerY) * scale;
    }
  }
}

/** Projects a list of coordinates with a fresh projector (convenience API). */
export function projectLngLats(
  coords: readonly LatLng[],
  viewport: MapViewport,
): Point[] {
  const projector = new CampMapProjector(viewport);
  return coords.map(coord => projector.project(coord));
}
