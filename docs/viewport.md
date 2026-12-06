# Map viewport persistence

`MapViewportStore` keeps the camera position and zoom for a logical place
(for example, a campsite) and shares it between every `MapView` mounted for
that place. Use `ViewportMapView` for the shortest integration, or
`useMapViewport` if you need to render a plain `MapView`.

```tsx
import {ViewportMapView} from 'react-native-maps';
import AsyncStorage from '@react-native-async-storage/async-storage';

function CampsiteMap({campsiteId}: {campsiteId: string}) {
  return (
    <ViewportMapView
      viewport={{
        key: `campsite:${campsiteId}`,
        storage: AsyncStorage,
        defaultRegion: {
          latitude: 44.1,
          longitude: -72.5,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        },
      }}
    />
  );
}
```

Passing the same `key` on the list screen and the detail screen gives both
maps the same store, so moving one moves the other. The store lives above
individual screen renders, so returning from a detail screen restores the
last viewport immediately. When `storage` is configured, the region is also
available after the app process is killed and restarted.

## Storage compatibility

Records are written as:

```json
{
  "version": 2,
  "latitude": 44.1,
  "longitude": -72.5,
  "latitudeDelta": 0.05,
  "longitudeDelta": 0.05,
  "updatedAt": 1700000000000
}
```

Older records that contain only `latitude` and `longitude` (or `lat`/`lng`)
are still accepted. Missing or invalid spans use `DEFAULT_LATITUDE_DELTA`
and `DEFAULT_LONGITUDE_DELTA` instead of collapsing to a zero-sized
viewport, and a migrated record is rewritten in the current format when
storage is available.

Use `setDefaultViewportStorage(storage)` to configure the adapter once for the
whole app, or pass `storage` to each call. `MemoryViewportStorage` is available
for tests and non-persistent environments.

## Storage pressure

Reading and writing are best effort. If storage is full, unavailable, or
returns malformed data, the store keeps the map's current/default region,
reports the error through `onPersistenceError`, and retries writes with
exponential backoff. A failed write never rejects into the screen render path,
so the map and the controls below it remain usable until storage recovers.
