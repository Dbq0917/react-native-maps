export {
  CampMapProjector,
  clamp,
  clampLatitude,
  normalizeLongitude,
  longitudeToWorldX,
  latitudeToWorldY,
  worldXToLongitude,
  worldYToLatitude,
  lngLatToWorld,
  worldToLngLat,
  worldPixelsAtZoom,
  unwrapLongitude,
  viewportFromRegion,
  regionFromViewport,
  projectLngLats,
  MERCATOR_MAX_LATITUDE,
  EARTH_RADIUS_METERS,
  WORLD_TILE_SIZE,
} from './projection';
export type {MapViewport, WorldPoint} from './projection';

export {
  ANTIMERIDIAN_LONGITUDE,
  EARTH_RADIUS_METERS as ANTIMERIDIAN_EARTH_RADIUS_METERS,
  edgeCrossesAntimeridian,
  splitPathAtAntimeridian,
  splitRingAtAntimeridian,
  circleToRing,
  circleToRingDegrees,
  prepareShapeGeometry,
} from './antimeridian';

export {clusterScreenPoints, spiderfyCluster, zoomToSpread} from './clustering';
export type {
  ScreenPoint,
  ClusterableItem,
  CampCluster,
  ClusterOptions,
  ClusterResult,
  SpiderfyOptions,
} from './clustering';

export {
  CampMapLayoutEngine,
  DEFAULT_CAMP_MARKER_STYLE,
  resolveLayoutOptions,
} from './CampMapLayout';
export type {
  Camp,
  CampMarkerStyle,
  CampMapLayoutOptions,
  ResolvedCampMapLayoutOptions,
  MarkerLayout,
  CampFrame,
  CampPick,
} from './CampMapLayout';

export {projectPath, projectShape, screenBounds} from './CampMapShapes';
export type {
  ScreenShapePiece,
  ScreenShape,
  CampShapeInput,
} from './CampMapShapes';

export {
  LAPLAND_CAMPS,
  DATELINE_CAMPS,
  DENSE_CLUSTER_CAMPS,
  SCENARIO_CAMPS,
  mulberry32,
  generateCamps,
} from './campData';

export {useCampMap} from './useCampMap';
export type {UseCampMapOptions, UseCampMapResult} from './useCampMap';

export {CampMapLayer, default as CampMapLayerDefault} from './CampMapLayer';
export type {CampMapLayerProps} from './CampMapLayer';

export {CampMapView, default as CampMapViewDefault} from './CampMapView';
export type {CampMapViewProps} from './CampMapView';
