import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import type {GestureResponderEvent, StyleProp, ViewStyle} from 'react-native';
import type {Camp, CampFrame, MarkerLayout} from './CampMapLayout';
import type {CampCluster} from './clustering';

export type CampMapLayerProps = {
  /** Frame returned by `useCampMap` or `CampMapLayoutEngine.getFrame`. */
  frame: CampFrame;
  /**
   * Called with tap coordinates relative to the layer. Wire this to
   * `useCampMap().handleTapPoint` so hit testing uses the engine layout.
   */
  onTapPoint?: (x: number, y: number) => void;
  /** Custom camp icon; receives the exact layout box/anchor. */
  renderCampMarker?: (camp: Camp, layout: MarkerLayout) => React.ReactNode;
  /** Custom cluster marker; receives the exact layout box. */
  renderClusterMarker?: (
    cluster: CampCluster,
    layout: MarkerLayout,
  ) => React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * Touch policy for the overlay root. `CampMapView` uses `"none"` so map
   * gestures and native press events remain owned by the underlying MapView;
   * standalone layers can leave this unset and use `onTapPoint`.
   */
  pointerEvents?: React.ComponentProps<typeof Pressable>['pointerEvents'];
};

function DefaultCampMarker({layout}: {layout: MarkerLayout}) {
  const dotSize = 18;
  return <View style={campDotStyle(layout, dotSize)} />;
}

function DefaultClusterMarker({layout}: {layout: MarkerLayout}) {
  return (
    <View style={clusterCircleStyle(layout)}>
      <Text style={styles.clusterText} numberOfLines={1}>
        {layout.clusterCount}
      </Text>
    </View>
  );
}

function campDotStyle(layout: MarkerLayout, dotSize: number): ViewStyle {
  return {
    ...styles.campDot,
    width: dotSize,
    height: dotSize,
    borderRadius: dotSize / 2,
    left: layout.anchorX - dotSize / 2,
    top: layout.anchorY - dotSize / 2,
    borderColor: layout.zIndex >= 500 ? '#f97316' : '#ffffff',
  };
}

function clusterCircleStyle(layout: MarkerLayout): ViewStyle {
  return {
    ...styles.clusterCircle,
    width: layout.width,
    height: layout.height,
    borderRadius: layout.width / 2,
  };
}

function markerWrapperStyle(marker: MarkerLayout): ViewStyle {
  return {
    position: 'absolute',
    left: marker.left,
    top: marker.top,
    width: marker.width,
    height: marker.height,
  };
}

/**
 * Renders a {@link CampFrame} as absolutely positioned markers.
 *
 * Marker wrappers are `pointerEvents="none"` and the single root Pressable
 * reports every tap in layer coordinates; the parent feeds those coordinates
 * back through the engine's `pickAt`. Rendering and hit testing therefore share
 * one layout object and cannot drift by pixels.
 */
export function CampMapLayer({
  frame,
  onTapPoint,
  renderCampMarker,
  renderClusterMarker,
  style,
  testID = 'camp-map-layer',
  pointerEvents,
}: CampMapLayerProps) {
  const handlePress = (event: GestureResponderEvent) => {
    if (!onTapPoint) {
      return;
    }
    const nativeEvent = event.nativeEvent as {
      locationX?: number;
      locationY?: number;
      pageX: number;
      pageY: number;
    };
    const x =
      typeof nativeEvent.locationX === 'number'
        ? nativeEvent.locationX
        : nativeEvent.pageX;
    const y =
      typeof nativeEvent.locationY === 'number'
        ? nativeEvent.locationY
        : nativeEvent.pageY;
    onTapPoint(x, y);
  };

  return (
    <Pressable
      testID={testID}
      pointerEvents={pointerEvents}
      style={[styles.layer, style]}
      onPress={handlePress}>
      {frame.markers
        .filter(marker => marker.visible)
        .map(marker => (
          <View
            key={marker.key}
            testID={`camp-marker-${marker.id}`}
            pointerEvents="none"
            style={markerWrapperStyle(marker)}>
            {marker.kind === 'cluster' && marker.cluster ? (
              renderClusterMarker ? (
                renderClusterMarker(marker.cluster, marker)
              ) : (
                <DefaultClusterMarker layout={marker} />
              )
            ) : marker.camp ? (
              renderCampMarker ? (
                renderCampMarker(marker.camp, marker)
              ) : (
                <DefaultCampMarker layout={marker} />
              )
            ) : null}
          </View>
        ))}
    </Pressable>
  );
}

CampMapLayer.displayName = 'CampMapLayer';

const styles = StyleSheet.create({
  layer: {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  campDot: {
    position: 'absolute',
    backgroundColor: '#2563eb',
    borderWidth: 2,
    shadowColor: '#000000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.35,
    shadowRadius: 2,
    elevation: 2,
  },
  clusterCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f59e0b',
    borderWidth: 2,
    borderColor: '#ffffff',
    shadowColor: '#000000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.35,
    shadowRadius: 3,
    elevation: 3,
  },
  clusterText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
});

export default CampMapLayer;
