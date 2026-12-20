export const DEFAULT_TIMESTAMP_OFFSET = -0.15
export const MIN_PAGE_TIMESTAMP = 0.1

export const clampPageTimestamp = (timestamp: number) => Math.max(MIN_PAGE_TIMESTAMP, timestamp)

export function captureTimestamp(time: number, offset: number, duration: number) {
  if (!Number.isFinite(time)) return 0
  const adjusted = Math.max(0, time + (Number.isFinite(offset) ? offset : 0))
  return Number((Number.isFinite(duration) && duration > 0 ? Math.min(duration, adjusted) : adjusted).toFixed(2))
}
