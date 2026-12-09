# Camp Map Coordinate Pipeline

The `campMap` modules keep camp projection, marker layout, tap hit testing,
antimeridian geometry and clustering on one coordinate pipeline. They are useful
when a screen renders hundreds of custom camp markers and the app needs
synchronous JS-side coordinates during dragging.

## Quick Start

```tsx
import {CampMapView, type Camp} from 'react-native-maps';

const CAMPS: Camp[] = [
  {
    id: 'lap-utsjoki',
    name: 'Utsjoki River Camp',
    latitude: 69.907,
    longitude: 27.027,
  },
  {
    id: 'dl-fiji-1',
    name: 'Taveuni Dateline Camp',
    latitude: -16.85,
    longitude: 179.92,
  },
];

export function CampMapScreen() {
  return (
    <CampMapView
      camps={CAMPS}
      initialRegion={{
        latitude: 69.65,
        longitude: 20.5,
        latitudeDelta: 0.8,
        longitudeDelta: 0.6,
      }}
      layout={{
        clusterDistance: 46,
        marker: {width: 40, height: 40, anchorX: 20, anchorY: 40, hitSlop: 6},
      }}
      onSelectCamp={camp => console.log('selected', camp.id)}
      onClusterPress={cluster => console.log('cluster', cluster.count)}
    />
  );
}
```

`CampMapView` measures its container, converts `onRegionChange` regions to
viewports, renders `frame.markers`, and sends native `MapView.onPress`
coordinates through `CampMapLayoutEngine.pickAt`. The overlay is touch
transparent so the map keeps its drag gestures. Cluster taps expand members
into a spider ring by default; set `autoExpandCluster={false}` to handle the
press yourself, for example to zoom into the clump.

## Manual Usage

```tsx
import {CampMapLayer, useCampMap, viewportFromRegion} from 'react-native-maps';

function CampOverlay({camps, region, width, height, onMapPress}) {
  const viewport = viewportFromRegion(region, width, height);
  const {frame, handleTapPoint} = useCampMap({camps, viewport});

  return (
    <CampMapLayer
      frame={frame}
      pointerEvents="none"
      onTapPoint={(x, y) => handleTapPoint(x, y)}
    />
  );
}
```

With a custom `MapView`, forward `event.nativeEvent.position` from
`MapView.onPress` to `handleTapPoint`. If `CampMapLayer` is used as a standalone
interactive layer, omit `pointerEvents` and use its `onTapPoint` callback.

## Projection

`CampMapProjector` uses Web Mercator (EPSG:3857), matching Google Maps and
Apple MapKit. Mercator x is linear in longitude, so the same longitude
difference has the same pixel width at every latitude; latitude uses the
Mercator y formula and has an inverse.

Key exports:

- `viewportFromRegion(region, width, height)` and `regionFromViewport(viewport)`.
- `longitudeToWorldX`, `latitudeToWorldY`, inverse world-to-lng/lat helpers.
- `normalizeLongitude` (`[-180, 180)`) and `unwrapLongitude`.
- `CampMapProjector.project`, `unproject`, `projectWorldAffine`.
- `projectWorldArrays`: reused typed arrays for the 500-camp per-frame path.

Latitudes are clamped to the Web Mercator limit near `±85.0511°`; camps near
Lapland at `70°N` are unaffected.

## Antimeridian Shapes

A crossing circle or polygon must not connect `179.9°` directly to `-179.9°`.
The geometry helpers cut paths and closed rings at the seam and insert exact
intersections at `±180°`:

- `splitPathAtAntimeridian` for lines.
- `splitRingAtAntimeridian` for polygons and circle outlines.
- `circleToRing` and `circleToRingDegrees`.
- `prepareShapeGeometry`, `projectShape` and `screenBounds`.

Project the resulting pieces with the same projector used for markers, then
draw them with SVG, Canvas, `MapPolygon`, or `MapPolyline`.

## Clustering and Hit Testing

`clusterScreenPoints` groups projected screen anchors using a running centroid,
so grouping follows visible overlap. Cluster ids stay stable during a pure pan
at the same zoom. `spiderfyCluster` arranges expanded members on a ring so
each marker has a non-overlapping hit area.

`CampMapLayoutEngine` produces `MarkerLayout` boxes used by both rendering and
`pickAt`. Camp taps use the rendered icon rectangle plus `hitSlop`; cluster
taps use the cluster circle plus `clusterHitSlop`. Overlapping targets resolve
by `zIndex` and then nearest anchor. Configure `marker.anchorX` and
`marker.anchorY` to match the icon; a bottom-centered pin tip usually uses
`anchorX: width / 2` and `anchorY: height`.

## Performance and Boundaries

The camp tests warm up and time 500-coordinate typed-array projection. The
projection regression asserts a median below `4 ms`; the full frame test also
includes clustering and layout construction and uses a contention-tolerant
guard while logging its measured median. Update only the viewport on region
changes and reuse the engine rather than creating another projection formula.

This pipeline is for standard north-up, zero-pitch 2D maps. For rotated or
tilted cameras, or exact native marker frames, use `MapView.pointForCoordinate`,
`MapView.getMarkersFrames`, or native `<Marker />` components.

## Tests

```bash
npx jest \
  __tests__/CampMapProjection.test.js \
  __tests__/CampMapAntimeridian.test.js \
  __tests__/CampMapClustering.test.js \
  __tests__/CampMapLayout.test.js \
  __tests__/CampMapLayer.test.js \
  __tests__/useCampMap.test.js \
  __tests__/CampMapView.test.js
```
