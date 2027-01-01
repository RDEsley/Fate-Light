const refreshAfterMs = 60 * 60 * 1000;

/** O último acesso gravado já tem mais de uma hora (ou nunca foi gravado)? */
export function isLastSeenStale(lastSeenAt: string | null, now: number) {
  if (!lastSeenAt) return true;
  return now - Date.parse(lastSeenAt) >= refreshAfterMs;
}
