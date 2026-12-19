export const zones = [
  [400, 274, 48],
  [191, 169, 33],
  [609, 169, 33],
  [191, 379, 33],
  [609, 379, 33],
]
export const radius = 275
export const moves = {
  hop: '깡충 점프',
  wave: '만세 인사',
  ears: '쫑긋 귀',
  plane: '비행기',
  spin: '한 바퀴',
}
export function constrain(a, pad = 11) {
  a.x = Math.min(778, Math.max(22, a.x))
  a.y = Math.min(488, Math.max(60, a.y))
  for (const [x, y, r] of zones) {
    const dx = a.x - x || 0.01,
      dy = a.y - y,
      d = Math.hypot(dx, dy)
    if (d < r + pad) {
      a.x = x + (dx * (r + pad)) / d
      a.y = y + (dy * (r + pad)) / d
    }
  }
  return a
}
