import type {LatLng, Point} from '../sharedTypes';
import {CampMapProjector, type MapViewport} from './projection';
import {
  clusterScreenPoints,
  spiderfyCluster,
  type CampCluster,
  type ClusterableItem,
} from './clustering';

/**
 * The single layout + hit-test pipeline for camp markers.
 *
 * A frame is produced by projecting every camp with one
 * {@link CampMapProjector}, clustering the resulting screen anchors, and
 * turning the result into {@link MarkerLayout} objects. The React layer renders
 * exactly those layouts and {@link CampMapLayoutEngine.pickAt} hit-tests the
 * very same boxes/circles. There is no separate "click coordinate" calculation:
 * the point the user sees and the point the picker resolves are the same data.
 */

export type Camp = LatLng & {
  id: string;
  name?: string;
};

export type CampMarkerStyle = {
  /** Rendered icon box width in CSS px. */
  width: number;
  /** Rendered icon box height in CSS px. */
  height: number;
  /** Anchor x inside the box that sits on the geographic coordinate. */
  anchorX: number;
  /** Anchor y inside the box that sits on the geographic coordinate. */
  anchorY: number;
  /** Extra touch tolerance around the icon box in px. */
  hitSlop: number;
};

export const DEFAULT_CAMP_MARKER_STYLE: CampMarkerStyle = {
  width: 40,
  height: 40,
  anchorX: 20,
  anchorY: 20,
  hitSlop: 6,
};

export type CampMapLayoutOptions = {
  /** Marker box/anchor geometry used for both rendering and hit testing. */
  marker?: Partial<CampMarkerStyle>;
  /** Screen px distance for screen-space clustering. Defaults to 46. */
  clusterDistance?: number;
  /** Groups smaller than this stay as individual markers. Defaults to 2. */
  minClusterSize?: number;
  /** Base cluster marker diameter in px. Defaults to 42. */
  clusterDiameter?: number;
  /** Maximum cluster marker diameter as counts grow. Defaults to 64. */
  clusterMaxDiameter?: number;
  /** Extra hit tolerance around cluster circles in px. Defaults to 8. */
  clusterHitSlop?: number;
  /** Minimum spacing between spidered member markers in px. Defaults to 44. */
  spiderSpacing?: number;
  /** Fixed spider ring radius; defaults to a radius derived from count. */
  spiderRadius?: number;
  /** Viewport cull padding in px. Defaults to 48. */
  cullPadding?: number;
  /** Set false to disable clustering entirely. Defaults to true. */
  clusteringEnabled?: boolean;
};

export type ResolvedCampMapLayoutOptions = Required<
  Omit<CampMapLayoutOptions, 'marker'>
> & {marker: CampMarkerStyle};

export function resolveLayoutOptions(
  options: CampMapLayoutOptions = {},
): ResolvedCampMapLayoutOptions {
  return {
    marker: {...DEFAULT_CAMP_MARKER_STYLE, ...options.marker},
    clusterDistance: options.clusterDistance ?? 46,
    minClusterSize: options.minClusterSize ?? 2,
    clusterDiameter: options.clusterDiameter ?? 42,
    clusterMaxDiameter: options.clusterMaxDiameter ?? 64,
    clusterHitSlop: options.clusterHitSlop ?? 8,
    spiderSpacing: options.spiderSpacing ?? 44,
    spiderRadius: options.spiderRadius ?? 0,
    cullPadding: options.cullPadding ?? 48,
    clusteringEnabled: options.clusteringEnabled !== false,
  };
}

export type MarkerLayout = {
  /** Unique React key: `camp:<id>` or `cluster:<id>`. */
  key: string;
  kind: 'camp' | 'cluster';
  /** Camp id for camp markers; cluster id for cluster markers. */
  id: string;
  camp?: Camp;
  cluster?: CampCluster;
  /** Anchor used for positioning and center-based hit ranking. */
  x: number;
  y: number;
  /** Raw projected geographic anchor (spider members move away from it). */
  baseX: number;
  baseY: number;
  /** Rendered box top-left and size; the layer places the icon here. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Anchor offset inside the box. */
  anchorX: number;
  anchorY: number;
  zIndex: number;
  visible: boolean;
  clusterId?: string;
  clusterCount?: number;
  spidered?: boolean;
};

export type CampFrame = {
  viewport: MapViewport;
  markers: MarkerLayout[];
  clusters: CampCluster[];
  expandedClusterId: string | null;
  selectedCampId: string | null;
  /** Current screen anchor of every camp by id (pre-clustering, pre-spider). */
  screenPositions: Map<string, Point>;
};

export type CampPick =
  | {kind: 'camp'; campId: string; camp: Camp; marker: MarkerLayout}
  | {
      kind: 'cluster';
      clusterId: string;
      cluster: CampCluster;
      marker: MarkerLayout;
    };

type PreparedCamps = {
  camps: Camp[];
  indexById: Map<string, number>;
  worldX: Float64Array;
  worldY: Float64Array;
};

function prepareCamps(camps: readonly Camp[]): PreparedCamps {
  const indexById = new Map<string, number>();
  const worldX = new Float64Array(camps.length);
  const worldY = new Float64Array(camps.length);
  camps.forEach((camp, index) => {
    indexById.set(camp.id, index);
    // Local import-free formulas keep the prepared arrays identical to the
    // projector's canonical Mercator math.
    worldX[index] = (camp.longitude + 180) / 360;
    const lat = Math.max(
      -85.0511287798066,
      Math.min(85.0511287798066, camp.latitude),
    );
    const latRad = (lat * Math.PI) / 180;
    worldY[index] =
      (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;
  });
  return {camps: [...camps], indexById, worldX, worldY};
}

function clusterDiameterForCount(
  count: number,
  base: number,
  max: number,
): number {
  return Math.min(max, base + Math.min(count - 2, 12) * 1.6);
}

/**
 * Produces camp frames and resolves taps against them.
 *
 * Typical drag loop: call {@link setViewport} on every region change; the
 * returned frame is what the layer renders. The projection pass over 500
 * camps is a single typed-array affine loop and stays well under the 4 ms
 * per-frame budget.
 */
export class CampMapLayoutEngine {
  private prepared: PreparedCamps;
  private readonly options: ResolvedCampMapLayoutOptions;
  private viewport: MapViewport;
  private frame: CampFrame | null = null;
  private expandedClusterId: string | null = null;
  private selectedCampId: string | null = null;

  constructor(
    camps: readonly Camp[],
    options: CampMapLayoutOptions = {},
    viewport?: MapViewport,
  ) {
    this.prepared = prepareCamps(camps);
    this.options = resolveLayoutOptions(options);
    this.viewport = viewport ?? {
      width: 375,
      height: 667,
      center: {latitude: 0, longitude: 0},
      zoom: 1,
    };
  }

  get campCount(): number {
    return this.prepared.camps.length;
  }

  get currentViewport(): MapViewport {
    return this.viewport;
  }

  setCamps(camps: readonly Camp[]): CampFrame {
    this.prepared = prepareCamps(camps);
    this.expandedClusterId = null;
    return this.recompute();
  }

  setViewport(viewport: MapViewport): CampFrame {
    this.viewport = viewport;
    return this.recompute();
  }

  setSelectedCamp(campId: string | null): CampFrame {
    this.selectedCampId = campId;
    return this.recompute();
  }

  getSelectedCampId(): string | null {
    return this.selectedCampId;
  }

  getExpandedClusterId(): string | null {
    return this.expandedClusterId;
  }

  expandCluster(clusterId: string | null): CampFrame {
    this.expandedClusterId = clusterId;
    return this.recompute();
  }

  toggleCluster(clusterId: string): CampFrame {
    this.expandedClusterId =
      this.expandedClusterId === clusterId ? null : clusterId;
    return this.recompute();
  }

  getFrame(): CampFrame {
    return this.frame ?? this.recompute();
  }

  /** Projects one camp with the current camera using the canonical projector. */
  projectCamp(campId: string): Point | null {
    const camp = this.prepared.camps.find(item => item.id === campId);
    if (!camp) {
      return null;
    }
    return new CampMapProjector(this.viewport).project(camp);
  }

  /**
   * Hot conversion pass used by the drag frame loop. Returns reused typed
   * arrays with the current screen anchors for every camp.
   */
  projectAllToScreen(): {x: Float64Array; y: Float64Array} {
    const count = this.prepared.camps.length;
    const outX = new Float64Array(count);
    const outY = new Float64Array(count);
    new CampMapProjector(this.viewport).projectWorldArrays(
      this.prepared.worldX,
      this.prepared.worldY,
      count,
      outX,
      outY,
    );
    return {x: outX, y: outY};
  }

  private recompute(): CampFrame {
    const {camps, worldX, worldY} = this.prepared;
    const count = camps.length;
    const projector = new CampMapProjector(this.viewport);
    const screenX = new Float64Array(count);
    const screenY = new Float64Array(count);
    projector.projectWorldArrays(worldX, worldY, count, screenX, screenY);

    const items: ClusterableItem[] = new Array(count);
    const screenPositions = new Map<string, Point>();
    for (let index = 0; index < count; index += 1) {
      const point = {x: screenX[index], y: screenY[index]};
      items[index] = {id: camps[index].id, x: point.x, y: point.y};
      screenPositions.set(camps[index].id, point);
    }

    const clustering = this.options.clusteringEnabled
      ? clusterScreenPoints(items, {
          distance: this.options.clusterDistance,
          minClusterSize: this.options.minClusterSize,
        })
      : {clusters: [] as CampCluster[], clusterOf: new Map<string, string>()};

    const clusterById = new Map(
      clustering.clusters.map(cluster => [cluster.id, cluster]),
    );

    // A zoom/pan update can dissolve the expanded cluster; drop stale expansion.
    if (this.expandedClusterId && !clusterById.has(this.expandedClusterId)) {
      this.expandedClusterId = null;
    }
    const expandedCluster = this.expandedClusterId
      ? clusterById.get(this.expandedClusterId) ?? null
      : null;
    const spiderPositions = expandedCluster
      ? spiderfyCluster(
          expandedCluster,
          {
            x: expandedCluster.x,
            y: expandedCluster.y,
          },
          {
            spacing: this.options.spiderSpacing,
            ...(this.options.spiderRadius > 0
              ? {radius: this.options.spiderRadius}
              : {}),
          },
        )
      : null;
    const expandedMemberIds = new Set(expandedCluster?.memberIds ?? []);

    const markers: MarkerLayout[] = [];
    const padding = this.options.cullPadding;
    const isVisible = (x: number, y: number): boolean =>
      x >= -padding &&
      x <= this.viewport.width + padding &&
      y >= -padding &&
      y <= this.viewport.height + padding;

    for (const cluster of clustering.clusters) {
      if (cluster.id === this.expandedClusterId) {
        continue;
      }
      const diameter = clusterDiameterForCount(
        cluster.count,
        this.options.clusterDiameter,
        this.options.clusterMaxDiameter,
      );
      markers.push({
        key: `cluster:${cluster.id}`,
        kind: 'cluster',
        id: cluster.id,
        cluster,
        x: cluster.x,
        y: cluster.y,
        baseX: cluster.x,
        baseY: cluster.y,
        left: cluster.x - diameter / 2,
        top: cluster.y - diameter / 2,
        width: diameter,
        height: diameter,
        anchorX: diameter / 2,
        anchorY: diameter / 2,
        zIndex: 100 + cluster.count,
        visible: isVisible(cluster.x, cluster.y),
        clusterCount: cluster.count,
      });
    }

    const markerStyle = this.options.marker;
    for (let index = 0; index < count; index += 1) {
      const camp = camps[index];
      const clusterId = clustering.clusterOf.get(camp.id);
      if (clusterId && !expandedMemberIds.has(camp.id)) {
        continue;
      }

      let x = screenX[index];
      let y = screenY[index];
      let spidered = false;
      if (
        expandedCluster &&
        expandedMemberIds.has(camp.id) &&
        spiderPositions
      ) {
        const spiderPoint = spiderPositions.get(camp.id);
        if (spiderPoint) {
          x = spiderPoint.x;
          y = spiderPoint.y;
          spidered = true;
        }
      }

      const selected = this.selectedCampId === camp.id;
      markers.push({
        key: `camp:${camp.id}`,
        kind: 'camp',
        id: camp.id,
        camp,
        x,
        y,
        baseX: screenX[index],
        baseY: screenY[index],
        left: x - markerStyle.anchorX,
        top: y - markerStyle.anchorY,
        width: markerStyle.width,
        height: markerStyle.height,
        anchorX: markerStyle.anchorX,
        anchorY: markerStyle.anchorY,
        zIndex: selected ? 500 : spidered ? 200 : 10,
        visible: isVisible(x, y),
        clusterId,
        spidered,
      });
    }

    const frame: CampFrame = {
      viewport: this.viewport,
      markers,
      clusters: clustering.clusters,
      expandedClusterId: this.expandedClusterId,
      selectedCampId: this.selectedCampId,
      screenPositions,
    };
    this.frame = frame;
    return frame;
  }

  /**
   * Resolves a tap in viewport pixel coordinates against the current frame.
   * Camp markers use their rendered box (plus `hitSlop`); cluster markers use
   * their circle. Overlapping candidates resolve to the highest zIndex and
   * then the nearest hit center, matching paint order.
   */
  pickAt(tapX: number, tapY: number): CampPick | null {
    const frame = this.getFrame();
    let winner: MarkerLayout | null = null;
    let winnerScore = Number.POSITIVE_INFINITY;

    for (const marker of frame.markers) {
      if (!marker.visible) {
        continue;
      }

      let hit = false;
      if (marker.kind === 'cluster') {
        const radius = marker.width / 2 + this.options.clusterHitSlop;
        hit = Math.hypot(tapX - marker.x, tapY - marker.y) <= radius;
      } else {
        const slop = this.options.marker.hitSlop;
        hit =
          tapX >= marker.left - slop &&
          tapX <= marker.left + marker.width + slop &&
          tapY >= marker.top - slop &&
          tapY <= marker.top + marker.height + slop;
      }

      if (!hit) {
        continue;
      }

      // Among overlapping hit areas, prefer the topmost painted marker and
      // then the marker whose geographic registration anchor is closest to the
      // tap. The anchor is the point the layout is built around, so a tap on a
      // pin tip always resolves to that pin even when icon boxes overlap.
      const distanceToAnchor = Math.hypot(tapX - marker.x, tapY - marker.y);
      const score = -marker.zIndex * 1_000_000 + distanceToAnchor;
      if (score < winnerScore) {
        winnerScore = score;
        winner = marker;
      }
    }

    if (!winner) {
      return null;
    }
    if (winner.kind === 'cluster' && winner.cluster) {
      return {
        kind: 'cluster',
        clusterId: winner.id,
        cluster: winner.cluster,
        marker: winner,
      };
    }
    if (winner.camp) {
      return {
        kind: 'camp',
        campId: winner.id,
        camp: winner.camp,
        marker: winner,
      };
    }
    return null;
  }
}
