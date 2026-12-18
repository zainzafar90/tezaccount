const SLOW_NETS = new Set(['slow-2g', '2g', '3g']);

export function isSlowOrMeteredConnection(): boolean {
  const conn = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }).connection
    : undefined;

  if (conn && (conn.saveData || (conn.effectiveType && SLOW_NETS.has(conn.effectiveType)) || (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.5))) {
    return true;
  }

  /* Fallback when Network Information API is unavailable */
  const navEntry = typeof performance !== 'undefined'
    ? (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
    : undefined;

  return Boolean(navEntry && navEntry.domInteractive > 2500);
}
