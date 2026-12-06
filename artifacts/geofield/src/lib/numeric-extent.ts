/** Iteration avoids JavaScript's argument-count limit on large collections. */
export function numericExtent(values: Iterable<number>): [number, number] {
  let min = Infinity, max = -Infinity;
  for (const value of values) { min = Math.min(min, value); max = Math.max(max, value); }
  return [min, max];
}

export function coordinateBounds(points: Iterable<readonly [number, number]>): [[number, number], [number, number]] {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const [lng, lat] of points) {
    west = Math.min(west, lng); east = Math.max(east, lng);
    south = Math.min(south, lat); north = Math.max(north, lat);
  }
  return [[west, south], [east, north]];
}
