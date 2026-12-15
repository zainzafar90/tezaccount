export const SAME_CODE_GAP_MS = 1_500;

export interface LastSighting {
  code: string;
  at: number;
}

export function gateScan(last: LastSighting, code: string, now: number): { accept: boolean; last: LastSighting } {
  const stillInView = code === last.code && now - last.at < SAME_CODE_GAP_MS;

  return { accept: !stillInView, last: { code, at: now } };
}
