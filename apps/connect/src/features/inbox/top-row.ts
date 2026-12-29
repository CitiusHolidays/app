const TOP = { kind: 'top' } as const;
export type TopRow = typeof TOP;

/**
 * `rows` under one that draws nothing and is always first. The list keeps its first row on screen where it is
 * when others arrive above it. At the top of the page that row is this one, so the page stays at its top when
 * messages arrive; further down, a reader keeps their place. No rows stay none, so nothing makes room for them.
 */
export const underTop = <T,>(rows: readonly T[]): (T | TopRow)[] => (rows.length > 0 ? [TOP, ...rows] : []);
