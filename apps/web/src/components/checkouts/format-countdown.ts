export function formatCountdown(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return '—';
  const diff = new Date(expiresAt).getTime() - nowMs;
  if (diff <= 0) return 'Expired (pending release)';
  return `${Math.ceil(diff / 1000)}s left`;
}
