import type {Point} from '../sharedTypes';

/**
 * Screen-space camp clustering and spiderfy expansion.
 *
 * Clustering runs on the exact screen anchors produced by
 * {@link CampMapProjector}, so two camps are grouped exactly when their icons
 * overlap on screen — the geographic clustering of the old implementation
 * grouped camps that were visually apart (and vice versa). Cluster markers are
 * rendered from the same {@link Cluster} objects used by hit testing.
 */

export type ScreenPoint = Point;

export type ClusterableItem = {
  id: string;
  x: number;
  y: number;
};

export type CampCluster<T extends ClusterableItem = ClusterableItem> = {
  /** Stable id derived from the first member; survives pure panning. */
  id: string;
  /** Screen centroid of the member anchors (cluster marker position). */
  x: number;
  y: number;
  count: number;
  memberIds: string[];
  members: T[];
};

export type ClusterOptions = {
  /**
   * Maximum screen distance (CSS px) between a camp anchor and a cluster
   * centroid for the camp to join. Defaults to 46, roughly one marker touch
   * target, so overlapping icons always land in the same cluster.
   */
  distance?: number;
  /** Smallest group rendered as a cluster; smaller groups stay standalone. */
  minClusterSize?: number;
};

export type ClusterResult<T extends ClusterableItem> = {
  clusters: CampCluster<T>[];
  /** camp id -> cluster id for grouped camps only. */
  clusterOf: Map<string, string>;
};

type MutableCluster<T extends ClusterableItem> = CampCluster<T> & {
  sumX: number;
  sumY: number;
};

const DEFAULT_CLUSTER_DISTANCE = 46;
const DEFAULT_MIN_CLUSTER_SIZE = 2;

/**
 * Greedy screen-space clustering with running centroids. Input order is
 * preserved for determinism; at a fixed zoom panning is a pure translation so
 * distances (and therefore grouping and cluster ids) stay stable while
 * dragging.
 */
export function clusterScreenPoints<T extends ClusterableItem>(
  items: readonly T[],
  options: ClusterOptions = {},
): ClusterResult<T> {
  const distance = options.distance ?? DEFAULT_CLUSTER_DISTANCE;
  const minClusterSize = options.minClusterSize ?? DEFAULT_MIN_CLUSTER_SIZE;
  const distanceSquared = distance * distance;

  const mutableClusters: MutableCluster<T>[] = [];

  for (const item of items) {
    let bestCluster: MutableCluster<T> | null = null;
    let bestDistanceSquared = distanceSquared;

    for (const cluster of mutableClusters) {
      const dx = item.x - cluster.x;
      const dy = item.y - cluster.y;
      const candidateDistanceSquared = dx * dx + dy * dy;
      if (candidateDistanceSquared <= bestDistanceSquared) {
        bestDistanceSquared = candidateDistanceSquared;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.members.push(item);
      bestCluster.memberIds.push(item.id);
      bestCluster.count += 1;
      bestCluster.sumX += item.x;
      bestCluster.sumY += item.y;
      bestCluster.x = bestCluster.sumX / bestCluster.count;
      bestCluster.y = bestCluster.sumY / bestCluster.count;
    } else {
      mutableClusters.push({
        id: `cluster-${item.id}`,
        x: item.x,
        y: item.y,
        count: 1,
        memberIds: [item.id],
        members: [item],
        sumX: item.x,
        sumY: item.y,
      });
    }
  }

  const clusterOf = new Map<string, string>();
  const clusters: CampCluster<T>[] = [];

  for (const mutable of mutableClusters) {
    if (mutable.count < minClusterSize) {
      continue;
    }
    const cluster: CampCluster<T> = {
      id: mutable.id,
      x: mutable.x,
      y: mutable.y,
      count: mutable.count,
      memberIds: mutable.memberIds,
      members: mutable.members,
    };
    clusters.push(cluster);
    for (const memberId of cluster.memberIds) {
      clusterOf.set(memberId, cluster.id);
    }
  }

  return {clusters, clusterOf};
}

export type SpiderfyOptions = {
  /**
   * Minimum center-to-center spacing between spidered markers in px. Defaults
   * to 44 so adjacent icons and their hit areas do not overlap.
   */
  spacing?: number;
  /** Fixed ring radius; when omitted it is derived from member count/spacing. */
  radius?: number;
  /** First angle in radians; defaults to straight up (-π/2). */
  startAngle?: number;
  /** Clockwise placement when true (default). */
  clockwise?: boolean;
};

/**
 * Arranges cluster members on a ring around the cluster center with enough
 * angular spacing that every marker (and its hit box) is individually
 * reachable. Returns a map from member id to its spidered screen anchor.
 */
export function spiderfyCluster(
  cluster: CampCluster,
  center: Point = {x: cluster.x, y: cluster.y},
  options: SpiderfyOptions = {},
): Map<string, Point> {
  const spacing = options.spacing ?? 44;
  const count = cluster.members.length;
  const startAngle = options.startAngle ?? -Math.PI / 2;
  const direction = options.clockwise === false ? -1 : 1;
  const radius =
    options.radius ??
    (count <= 1 ? 0 : spacing / (2 * Math.sin(Math.PI / count)));

  const positions = new Map<string, Point>();
  if (count === 1) {
    positions.set(cluster.memberIds[0], {x: center.x, y: center.y});
    return positions;
  }

  for (let index = 0; index < count; index += 1) {
    const angle = startAngle + direction * ((index / count) * 2 * Math.PI);
    positions.set(cluster.memberIds[index], {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    });
  }
  return positions;
}

/**
 * Suggests a zoom level at which the clustered geographic spread becomes wider
 * than the clustering distance, so a tap on a cluster can zoom into the clump
 * instead of (or in addition to) spiderfying it.
 */
export function zoomToSpread(
  cluster: CampCluster,
  currentZoom: number,
  clusterDistance: number,
): number {
  if (cluster.members.length < 2) {
    return currentZoom;
  }
  let maxDistance = 0;
  for (let i = 0; i < cluster.members.length; i += 1) {
    for (let j = i + 1; j < cluster.members.length; j += 1) {
      const dx = cluster.members[i].x - cluster.members[j].x;
      const dy = cluster.members[i].y - cluster.members[j].y;
      maxDistance = Math.max(maxDistance, Math.hypot(dx, dy));
    }
  }
  if (maxDistance <= 0) {
    return currentZoom + 2;
  }
  // Screen distance scales linearly with 2**zoom; need spread >= ~2 * distance.
  const requiredScale = (clusterDistance * 2) / maxDistance;
  const nextZoom = currentZoom + Math.log2(requiredScale);
  return Number.isFinite(nextZoom)
    ? Math.max(currentZoom, nextZoom)
    : currentZoom;
}
