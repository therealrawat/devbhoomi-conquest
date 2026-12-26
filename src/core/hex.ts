// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import type { Coord, HexKey } from './types';

export const SQRT3 = Math.sqrt(3);

/**
 * Six pointy-top axial neighbor offsets in clockwise screen order
 * starting East: E, NE, NW, W, SW, SE (aligned with getEdgeCornersForDir).
 */
export const AXIAL_DIRS: readonly Coord[] = [
    { q: 1, r: 0 },   // 0: E
    { q: 1, r: -1 },  // 1: NE
    { q: 0, r: -1 },  // 2: NW
    { q: -1, r: 0 },  // 3: W
    { q: -1, r: 1 },  // 4: SW
    { q: 0, r: 1 },   // 5: SE
];

export const toHexKey = (q: number, r: number): HexKey => `${q},${r}`;

export const coordKey = (c: Coord): HexKey => `${c.q},${c.r}`;

export const parseHexKey = (key: HexKey): Coord => {
    const [qStr, rStr] = key.split(',');
    return { q: Number(qStr), r: Number(rStr) };
};

export const coordsEqual = (a: Coord, b: Coord): boolean => a.q === b.q && a.r === b.r;

export const offsetToAxial = (col: number, row: number): Coord => ({
    q: col - Math.floor(row / 2),
    r: row,
});

export const axialToOffset = (coord: Coord): { col: number; row: number } => ({
    col: coord.q + Math.floor(coord.r / 2),
    row: coord.r,
});

export function hexDistance(a: Coord, b: Coord): number {
    const dq = a.q - b.q;
    const dr = a.r - b.r;
    const ds = (a.q + a.r) - (b.q + b.r);
    return (Math.abs(dq) + Math.abs(ds) + Math.abs(dr)) / 2;
}

export function getHexNeighbors(coord: Coord): Coord[] {
    return AXIAL_DIRS.map((d) => ({ q: coord.q + d.q, r: coord.r + d.r }));
}

export function axialToPixel(coord: Coord, radius: number): { x: number; y: number } {
    return {
        x: radius * SQRT3 * (coord.q + coord.r / 2),
        y: radius * 1.5 * coord.r,
    };
}

export function pixelToAxial(x: number, y: number, radius: number): Coord {
    const qFrac = ((SQRT3 / 3) * x - (1 / 3) * y) / radius;
    const rFrac = ((2 / 3) * y) / radius;
    return cubeRound(qFrac, rFrac, -qFrac - rFrac);
}

function cubeRound(q: number, r: number, s: number): Coord {
    let rq = Math.round(q);
    let rr = Math.round(r);
    const rs = Math.round(s);

    const dq = Math.abs(rq - q);
    const dr = Math.abs(rr - r);
    const ds = Math.abs(rs - s);

    if (dq > dr && dq > ds) {
        rq = -rr - rs;
    } else if (dr > ds) {
        rr = -rq - rs;
    }

    return {
        q: rq === 0 ? 0 : rq,
        r: rr === 0 ? 0 : rr,
    };
}

/**
 * Returns the 6 corner points of a pointy-top hex centered at (cx, cy).
 * Index 0 starts at -30° (top-right) and steps +60° clockwise in screen space.
 */
export function getHexCorners(
    cx: number,
    cy: number,
    radius: number
): Array<{ x: number; y: number }> {
    const corners: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 180) * (60 * i - 30);
        corners.push({
            x: cx + radius * Math.cos(angle),
            y: cy + radius * Math.sin(angle),
        });
    }
    return corners;
}

/**
 * Maps an AXIAL_DIRS index (0..5) to the two corner indices [c1, c2]
 * of the hex edge directly facing that neighbor.
 */
export function getEdgeCornersForDir(dirIndex: number): [number, number] {
    const c1 = (6 - (dirIndex % 6)) % 6;
    const c2 = (c1 + 1) % 6;
    return [c1, c2];
}

export function getEdgeSegment(
    coord: Coord,
    dirIndex: number,
    radius: number
): [{ x: number; y: number }, { x: number; y: number }] {
    const center = axialToPixel(coord, radius);
    const corners = getHexCorners(center.x, center.y, radius);
    const [c1, c2] = getEdgeCornersForDir(dirIndex);
    return [corners[c1], corners[c2]];
}

export function getHexRing(center: Coord, ringRadius: number): Coord[] {
    if (ringRadius === 0) return [{ ...center }];
    const results: Coord[] = [];
    // Start at SW corner scaled by ringRadius and walk the 6 sides.
    let curr: Coord = {
        q: center.q + AXIAL_DIRS[4].q * ringRadius,
        r: center.r + AXIAL_DIRS[4].r * ringRadius,
    };
    for (let side = 0; side < 6; side++) {
        for (let step = 0; step < ringRadius; step++) {
            results.push({ ...curr });
            curr = {
                q: curr.q + AXIAL_DIRS[side].q,
                r: curr.r + AXIAL_DIRS[side].r,
            };
        }
    }
    return results;
}

export interface ReachableResult {
    /** Stoppable destination keys mapped to their minimum movement cost. */
    costs: Map<HexKey, number>;
    /** Full traversal parent chain (includes pass-through tiles) for animating paths. */
    cameFrom: Map<HexKey, HexKey | null>;
}

/**
 * Dijkstra flood-fill returning all reachable hexes within `maxMove`.
 * `getMoveCost` returns `null` for impassable tiles (water, enemy units).
 * `canStopOn` allows passing through friendly units without ending on them.
 */
export function getReachableHexes(
    start: Coord,
    maxMove: number,
    getMoveCost: (coord: Coord) => number | null,
    canStopOn: (coord: Coord) => boolean
): ReachableResult {
    const startKey = coordKey(start);
    const bestCost = new Map<HexKey, number>([[startKey, 0]]);
    const cameFrom = new Map<HexKey, HexKey | null>([[startKey, null]]);
    const stoppable = new Map<HexKey, number>();

    const queue: Array<{ coord: Coord; cost: number }> = [{ coord: start, cost: 0 }];

    while (queue.length > 0) {
        // Small local frontier (maxMove <= 5), simple min-pop keeps zero extra deps.
        let bestIdx = 0;
        for (let i = 1; i < queue.length; i++) {
            if (queue[i].cost < queue[bestIdx].cost) bestIdx = i;
        }
        const current = queue.splice(bestIdx, 1)[0];
        const currKey = coordKey(current.coord);

        if (current.cost > (bestCost.get(currKey) ?? Infinity)) continue;

        if (currKey !== startKey && canStopOn(current.coord)) {
            stoppable.set(currKey, current.cost);
        }

        for (const next of getHexNeighbors(current.coord)) {
            const stepCost = getMoveCost(next);
            if (stepCost === null) continue;

            const nextCost = current.cost + stepCost;
            if (nextCost > maxMove) continue;

            const nextKey = coordKey(next);
            if (nextCost < (bestCost.get(nextKey) ?? Infinity)) {
                bestCost.set(nextKey, nextCost);
                cameFrom.set(nextKey, currKey);
                queue.push({ coord: next, cost: nextCost });
            }
        }
    }

    return { costs: stoppable, cameFrom };
}

/** Reconstructs the movement path (excluding `start`, including `goal`). */
export function reconstructPath(
    cameFrom: Map<HexKey, HexKey | null>,
    goal: Coord
): Coord[] {
    const path: Coord[] = [];
    let key: HexKey | null = coordKey(goal);
    if (!cameFrom.has(key)) return path;

    while (key !== null) {
        const parent: HexKey | null = cameFrom.get(key) ?? null;
        if (parent === null) break; // stop before start
        path.push(parseHexKey(key));
        key = parent;
    }

    path.reverse();
    return path;
}

export interface PathResult {
    path: Coord[]; // excludes start, includes goal
    cost: number;
}

/**
 * A* pathfinder using axial hex distance (admissible because min terrain cost >= 1).
 */
export function findPath(
    start: Coord,
    goal: Coord,
    getMoveCost: (coord: Coord) => number | null,
    canStopOn: (coord: Coord) => boolean,
    maxCost = Infinity
): PathResult | null {
    const startKey = coordKey(start);
    const goalKey = coordKey(goal);
    if (startKey === goalKey) return { path: [], cost: 0 };
    if (!canStopOn(goal) || getMoveCost(goal) === null) return null;

    const gScore = new Map<HexKey, number>([[startKey, 0]]);
    const fScore = new Map<HexKey, number>([[startKey, hexDistance(start, goal)]]);
    const cameFrom = new Map<HexKey, HexKey | null>([[startKey, null]]);
    const openSet = new Set<HexKey>([startKey]);
    const openList: Coord[] = [{ ...start }];

    while (openList.length > 0) {
        let bestIdx = 0;
        let bestF = fScore.get(coordKey(openList[0])) ?? Infinity;
        for (let i = 1; i < openList.length; i++) {
            const f = fScore.get(coordKey(openList[i])) ?? Infinity;
            if (f < bestF) {
                bestF = f;
                bestIdx = i;
            }
        }

        const current = openList.splice(bestIdx, 1)[0];
        const currKey = coordKey(current);
        openSet.delete(currKey);

        if (currKey === goalKey) {
            return {
                path: reconstructPath(cameFrom, goal),
                cost: gScore.get(goalKey) ?? 0,
            };
        }

        const currG = gScore.get(currKey) ?? Infinity;
        for (const next of getHexNeighbors(current)) {
            const stepCost = getMoveCost(next);
            if (stepCost === null) continue;

            const tentativeG = currG + stepCost;
            if (tentativeG > maxCost) continue;

            const nextKey = coordKey(next);
            if (tentativeG < (gScore.get(nextKey) ?? Infinity)) {
                cameFrom.set(nextKey, currKey);
                gScore.set(nextKey, tentativeG);
                fScore.set(nextKey, tentativeG + hexDistance(next, goal));
                if (!openSet.has(nextKey)) {
                    openSet.add(nextKey);
                    openList.push(next);
                }
            }
        }
    }

    return null;
}