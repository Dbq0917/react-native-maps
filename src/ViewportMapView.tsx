import React from 'react';
import MapView, {type MapViewProps} from './MapView';
import type {Details} from './MapView.types';
import type {Region} from './sharedTypes';
import {useMapViewport, type UseMapViewportOptions} from './useMapViewport';

export type ViewportMapViewProps = MapViewProps & {
  /**
   * Shared viewport configuration. Maps using the same `key`, even on
   * different screens, follow each other and restore the last position.
   */
  viewport: UseMapViewportOptions;
};

/**
 * MapView bound to a shared, persisted viewport.
 *
 * The wrapper keeps the native map controlled by the store: dragging one
 * instance updates every other instance with the same key, and returning to
 * a screen reuses the previous region instead of the default one.
 */
export const ViewportMapView = React.forwardRef<MapView, ViewportMapViewProps>(
  function ViewportMapViewInner(
    {viewport, onRegionChange, onRegionChangeComplete, ...mapProps},
    ref,
  ) {
    const binding = useMapViewport(viewport);
    const {
      onRegionChange: updateViewport,
      onRegionChangeComplete: commitViewport,
    } = binding;

    const handleRegionChange = React.useCallback(
      (region: Region, details: Details) => {
        updateViewport(region);
        onRegionChange?.(region, details);
      },
      [onRegionChange, updateViewport],
    );

    const handleRegionChangeComplete = React.useCallback(
      (region: Region, details: Details) => {
        commitViewport(region);
        onRegionChangeComplete?.(region, details);
      },
      [commitViewport, onRegionChangeComplete],
    );

    return (
      <MapView
        {...mapProps}
        ref={ref}
        region={binding.region}
        onRegionChange={handleRegionChange}
        onRegionChangeComplete={handleRegionChangeComplete}
      />
    );
  },
);

ViewportMapView.displayName = 'ViewportMapView';
