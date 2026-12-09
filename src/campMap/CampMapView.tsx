import React from 'react';
import {StyleSheet, View} from 'react-native';
import type {LayoutChangeEvent, StyleProp, ViewStyle} from 'react-native';
import MapView, {type MapViewProps} from '../MapView';
import type {MapPressEvent} from '../MapView.types';
import type {Region} from '../sharedTypes';
import {CampMapLayer} from './CampMapLayer';
import type {CampMapLayoutOptions, Camp} from './CampMapLayout';
import type {CampCluster} from './clustering';
import {useCampMap} from './useCampMap';
import {viewportFromRegion, type MapViewport} from './projection';
import type {CampMapLayerProps} from './CampMapLayer';

export type CampMapViewProps = {
  /** Camps rendered and hit-tested through the shared coordinate pipeline. */
  camps: readonly Camp[];
  /** Initial native map region (uncontrolled camera). */
  initialRegion?: Region;
  /** Fallback viewport size before the first onLayout. Defaults to 390x844. */
  initialSize?: {width: number; height: number};
  /** Layout/clustering tuning. */
  layout?: CampMapLayoutOptions;
  autoExpandCluster?: boolean;
  onSelectCamp?: (camp: Camp) => void;
  onClusterPress?: (cluster: CampCluster) => void;
  renderCampMarker?: CampMapLayerProps['renderCampMarker'];
  renderClusterMarker?: CampMapLayerProps['renderClusterMarker'];
  /** Style for the underlying react-native-maps MapView. */
  mapStyle?: StyleProp<ViewStyle>;
  /** Style for the container that holds both the map and the camp overlay. */
  style?: StyleProp<ViewStyle>;
  /** Extra props forwarded to the native MapView (camera stays uncontrolled). */
  mapProps?: Omit<MapViewProps, 'region' | 'onRegionChange' | 'style'>;
  testID?: string;
};

const DEFAULT_SIZE = {width: 390, height: 844};

function initialViewport(
  region: Region | undefined,
  size: {width: number; height: number},
): MapViewport {
  if (region) {
    return viewportFromRegion(region, size.width, size.height);
  }
  return {
    width: size.width,
    height: size.height,
    center: {latitude: 0, longitude: 0},
    zoom: 1,
  };
}

/**
 * Drop-in camp map: a react-native-maps {@link MapView} with the camp overlay
 * driven by the shared projection/layout engine.
 *
 * Region events from the native camera are converted to the engine viewport
 * with {@link viewportFromRegion}; the overlay renders `frame.markers` and all
 * taps resolve through `useCampMap().handleTapPoint`. Because marker placement
 * and hit testing consume the same frame, the icon the user taps is always the
 * camp that gets selected, including at 70°N, across the antimeridian and in
 * clustered clumps.
 */
export function CampMapView({
  camps,
  initialRegion,
  initialSize = DEFAULT_SIZE,
  layout,
  autoExpandCluster = true,
  onSelectCamp,
  onClusterPress,
  renderCampMarker,
  renderClusterMarker,
  mapStyle,
  style,
  mapProps,
  testID = 'camp-map-view',
}: CampMapViewProps) {
  const [size, setSize] = React.useState(initialSize);
  const sizeRef = React.useRef(size);
  sizeRef.current = size;
  const regionRef = React.useRef<Region | null>(initialRegion ?? null);
  const [viewport, setViewport] = React.useState<MapViewport>(() =>
    initialViewport(initialRegion, initialSize),
  );

  const {frame, handleTapPoint} = useCampMap({
    camps,
    viewport,
    layout,
    autoExpandCluster,
    onSelectCamp,
    onClusterPress,
  });

  const handleMapPress = React.useCallback(
    (event: MapPressEvent) => {
      const {position} = event.nativeEvent;
      if (position) {
        handleTapPoint(position.x, position.y);
      }
      mapProps?.onPress?.(event);
    },
    [handleTapPoint, mapProps],
  );

  const handleLayout = React.useCallback((event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    if (width === sizeRef.current.width && height === sizeRef.current.height) {
      return;
    }
    const nextSize = {width, height};
    sizeRef.current = nextSize;
    setSize(nextSize);
    setViewport(previous =>
      regionRef.current
        ? viewportFromRegion(regionRef.current, width, height)
        : {...previous, width, height},
    );
  }, []);

  const handleRegionChange = React.useCallback((region: Region) => {
    regionRef.current = region;
    const currentSize = sizeRef.current;
    setViewport(
      viewportFromRegion(region, currentSize.width, currentSize.height),
    );
  }, []);

  return (
    <View
      style={[styles.container, style]}
      onLayout={handleLayout}
      testID={testID}>
      <MapView
        {...mapProps}
        initialRegion={initialRegion}
        onRegionChange={handleRegionChange}
        onPress={handleMapPress}
        style={[StyleSheet.absoluteFill, mapStyle]}
      />
      <CampMapLayer
        frame={frame}
        onTapPoint={handleTapPoint}
        renderCampMarker={renderCampMarker}
        renderClusterMarker={renderClusterMarker}
        pointerEvents="none"
      />
    </View>
  );
}

CampMapView.displayName = 'CampMapView';

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    flex: 1,
    overflow: 'hidden',
  },
});

export default CampMapView;
