import { port } from './layout.js'
// Flat orbital deck. Wall rectangles use the same units as the mall.
export const fieldWidth = 128, fieldDepth = 80
export const stationWalls = [...port.edges]
function block(kind, x, z, w, d, paint) {
  stationWalls.push({
    kind,
    x: 400 + 20 * x,
    y: 274 + 20 * z,
    w: w * 10,
    d: d * 10,
    paint,
  })
}
export const lanes = []
export function onLane(x, y) {
  return lanes.some(
    (l) => Math.abs(x - l.x) <= l.w / 2 && Math.abs(y - l.z) <= l.d / 2,
  )
}
export function speedFactor(a) {
  return a.station && onLane((a.x - 400) / 20, (a.y - 274) / 20) ? 1.5 : 1
}
export function stationArea(x, z) {
  if (onLane(x, z)) return '가속 통로 ⚡'
  if (Math.abs(x) < 11) return Math.abs(z) < 13 ? '로켓 발사대' : '관제실'
  if (Math.abs(z) < 12) return x < 0 ? '달빛 전망대' : '별빛 전망대'
  if (x < 0) return z < 0 ? '우주 온실' : '로봇 정비실'
  return z < 0 ? '화물 창고' : '에너지 연구실'
}
block('rocket', 0, 0, 6, 6)
for (const s of [-1, 1]) {
  block('solar', s*55, -7, 7, 2, 0x43caff)
  block('bot', s*55, 7, 4, 3, 0xff9644)
  block('bulkhead',s*7,s*32,1,8,0x26ddcc)
  block('tank',s*15,s*36,4,4,0x46dbd3)
  block('console', 0, s * 22, 10, 3, 0x72cfff)
  block('tank', s * 17, 0, 4, 4, 0x60ecd5)
  block('console', s * 33, 0, 4, 9, 0xa98aff)
  block('globe', s * 54, 0, 5, 5, 0x64c3ff)
  for (const k of [-1, 1]) {
    const tint =
      s < 0 ? (k < 0 ? 0x25ca92 : 0xff8a46) : k < 0 ? 0xad81fa : 0x29cdee
    lanes.push({ x: s * 26, z: k * 9, w: 32, d: 4 })
    // Two staggered entrances, plus a route around the back of each module.
    block('bulkhead', s * 19, k * 14, 12, 1, tint)
    block('bulkhead', s * 40, k * 14, 12, 1, tint)
    block('bulkhead', s * 12, k * 18, 1, 8, tint)
    block('bulkhead', s * 46, k * 20, 1, 12, tint)
    block('bulkhead', s * 24, k * 31, 12, 1, tint)
    block('cargo', s * 39, k * 27, 5, 4, tint)
    block(
      s < 0 ? (k < 0 ? 'tree' : 'bot') : k < 0 ? 'cargo' : 'tank',
      s * 30,
      k * 20,
      5,
      5,
      tint,
    )
  }
}
