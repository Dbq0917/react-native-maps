import React from 'react';
import {
  CampMapLayoutEngine,
  type Camp,
  type CampFrame,
  type CampMapLayoutOptions,
  type CampPick,
} from './CampMapLayout';
import type {CampCluster} from './clustering';
import type {MapViewport} from './projection';

export type UseCampMapOptions = {
  camps: readonly Camp[];
  /** Current camera; pass a new object after each region change. */
  viewport: MapViewport;
  /** Layout/clustering tuning forwarded to the engine. */
  layout?: CampMapLayoutOptions;
  /** Initially selected camp id (controlled via the returned `selectCamp`). */
  selectedCampId?: string | null;
  /**
   * Tapping a cluster expands it into spidered individual markers by default.
   * Set false to handle cluster presses yourself (for example zooming in).
   */
  autoExpandCluster?: boolean;
  onSelectCamp?: (camp: Camp) => void;
  onClusterPress?: (cluster: CampCluster) => void;
};

export type UseCampMapResult = {
  frame: CampFrame;
  engine: CampMapLayoutEngine;
  selectedCampId: string | null;
  setViewport: (viewport: MapViewport) => void;
  selectCamp: (campId: string | null) => void;
  expandCluster: (clusterId: string | null) => void;
  toggleCluster: (clusterId: string) => void;
  /**
   * Resolves a tap in layer-local pixel coordinates through the engine's
   * single hit-test path and applies selection/cluster expansion.
   */
  handleTapPoint: (x: number, y: number) => CampPick | null;
};

/**
 * Binds the {@link CampMapLayoutEngine} to React state. The returned `frame`
 * is the only thing the layer renders; `handleTapPoint` is the only hit-test
 * entry point, so marker position and tap resolution can never diverge.
 */
export function useCampMap(options: UseCampMapOptions): UseCampMapResult {
  const {
    camps,
    viewport,
    layout,
    selectedCampId: controlledSelectedId,
    autoExpandCluster = true,
    onSelectCamp,
    onClusterPress,
  } = options;

  const engineRef = React.useRef<CampMapLayoutEngine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = new CampMapLayoutEngine(camps, layout, viewport);
  }
  const engine = engineRef.current;

  const [frame, setFrame] = React.useState<CampFrame>(() => engine.getFrame());
  const [selectedCampId, setSelectedCampId] = React.useState<string | null>(
    controlledSelectedId ?? null,
  );

  const callbacksRef = React.useRef({onSelectCamp, onClusterPress});
  callbacksRef.current = {onSelectCamp, onClusterPress};
  const autoExpandRef = React.useRef(autoExpandCluster);
  autoExpandRef.current = autoExpandCluster;

  React.useEffect(() => {
    setFrame(engine.setCamps(camps));
  }, [engine, camps]);

  React.useEffect(() => {
    setFrame(engine.setViewport(viewport));
  }, [engine, viewport]);

  React.useEffect(() => {
    if (controlledSelectedId !== undefined) {
      setSelectedCampId(controlledSelectedId);
      setFrame(engine.setSelectedCamp(controlledSelectedId));
    }
  }, [engine, controlledSelectedId]);

  const setViewportFrame = React.useCallback(
    (nextViewport: MapViewport) => {
      setFrame(engine.setViewport(nextViewport));
    },
    [engine],
  );

  const selectCamp = React.useCallback(
    (campId: string | null) => {
      setSelectedCampId(campId);
      setFrame(engine.setSelectedCamp(campId));
    },
    [engine],
  );

  const expandCluster = React.useCallback(
    (clusterId: string | null) => {
      setFrame(engine.expandCluster(clusterId));
    },
    [engine],
  );

  const toggleCluster = React.useCallback(
    (clusterId: string) => {
      setFrame(engine.toggleCluster(clusterId));
    },
    [engine],
  );

  const handleTapPoint = React.useCallback(
    (x: number, y: number): CampPick | null => {
      const pick = engine.pickAt(x, y);
      if (!pick) {
        return null;
      }
      if (pick.kind === 'camp') {
        setSelectedCampId(pick.campId);
        setFrame(engine.setSelectedCamp(pick.campId));
        callbacksRef.current.onSelectCamp?.(pick.camp);
      } else {
        if (autoExpandRef.current) {
          setFrame(engine.expandCluster(pick.clusterId));
        } else {
          setFrame(engine.getFrame());
        }
        callbacksRef.current.onClusterPress?.(pick.cluster);
      }
      return pick;
    },
    [engine],
  );

  return {
    frame,
    engine,
    selectedCampId,
    setViewport: setViewportFrame,
    selectCamp,
    expandCluster,
    toggleCluster,
    handleTapPoint,
  };
}
