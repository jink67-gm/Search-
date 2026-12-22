import { pushOutside, elevation, inside, clearance, visible } from './museum.js'
export const zones = [
  [400, 274, 48, 64],
  ...[-1, 1].flatMap((side) => [
    [400 + side * 465, 274, 43, 62],
    [400 + side * 480, 42, 33],
    [400 + side * 480, 506, 33],
    [400 + side * 125, -5, 40, 62],
    [400 + side * 125, 553, 40, 62],
  ]),
  [191, 169, 33],
  [609, 169, 33],
  [191, 379, 33],
  [609, 379, 33],
]
// Candy island. All coordinates, including the two switches, use server units.
export const pads = [[400, 144], [400, 404]]
export const padRadius = 43
export const island = [
  [400, 274, 62, 103],
  ...[-1, 1].flatMap((side) => [
    [400 + side * 155, 274, 48, 64],
    [400 + side * 355, 274, 59, 70],
    [400 + side * 560, 274, 46, 64],
    ...[-1, 1].flatMap((end) => [
      // Staggered candy columns screen the two approaches and outer loops.
      [400 + side * 245, 274 + end * (side === end ? 94 : 108), 33, 66, 'stripe'],
      [400 + side * 135, 274 + end * 293, 32, 59, 'stripe'],
      [400 + side * 536, 274 + end * 124, 31, 66, 'stripe'],
      [400 + side * 108, 274 + end * 162, 37, 58],
      [400 + side * 260, 274 + end * 245, 53, 64],
      [400 + side * 410, 274 + end * 165, 39, 58],
      [400 + side * 557, 274 + end * 260, 49, 68],
    ]),
  ]),
  [400, -14, 51, 64], [400, 562, 51, 64],
]

// Metres around the tower. Water blocks walking, but not the camera or scan.
export const gardenWidth = 108, gardenDepth = 64
export const bridges = [-16, 0, 16]
const rect = ([x, z, w, d, kind]) => ({
  x: 400 + x*20, y: 274 + z*20, w: w*10, d: d*10, kind,
})
export const gardenWalls = [
  [-47,-14,2,17], [-38,-19,11,2], [-34,-10,2,10],
  [-42,-2,11,2], [-38,7,2,10], [-47,12,6,2],
  [-29,15,11,2], [-43,21,2,10], [-31,24,11,2],
  [-10,11,2,8], [9,-15,2,8], [17,18,9,2],
  [-22,-23,7,3,'stall'], [-10,-25,7,3,'stall'],
  [3,-22,7,3,'stall'], [16,-25,7,3,'stall'],
  [-16,-16,6,3,'stall'], [-4,-15,6,3,'stall'],
  [21,-17,6,3,'stall'], [1,24,7,3,'stall'],
  [45,-6,7,2], [48,13,2,8], [44,22,8,2],
].map(rect)
const banks = [-24, ...bridges.flatMap((z) => [z-3, z+3]), 24]
export const water = [0,2,4,6].map(i =>
  rect([34, (banks[i]+banks[i+1])/2, 8, banks[i+1]-banks[i], 'water']))
export const gardenBarriers = [...gardenWalls, ...water]
export const festival = [
  [0,0,3.6,'tower'], [-18,1,2.5,'market'], [18,-2,2.5,'market'],
  [-7,-6,1.8,'drum'], [10,4,2,'drum'], [-20,9,2,'drum'],
  [14,-10,1.6,'bamboo'], [25,7,2.1,'market'], [-3,14,2.2,'market'],
  [-25,-7,2,'bamboo'], [-40,-12,2,'bamboo'], [-31,-25,2,'bamboo'],
  [-43,-26,2,'bamboo'], [-29,3,2.1,'bamboo'], [-48,5,1.9,'bamboo'],
  [-19,23,2.6,'market'], [-10,23,2,'cherry'], [10,25,2,'drum'],
  [24,25,2.2,'cherry'], [25,-7,2,'cherry'], [25,-24,1.8,'drum'],
  [44,-23,2.4,'cherry'], [49,-14,1.9,'cherry'], [44,4,2.4,'rabbit'],
  [42,-12,1.6,'drum'], [50,27,1.8,'cherry'], [36,28.5,1.7,'cherry'],
  [3,9,1.6,'cherry'], [-13,-8,1.6,'cherry'], [1,-9,1.6,'drum'],
].map(([x,z,r,kind]) => [
  400+x*20, 274+z*20, Math.round(r*20),
  {tower: 148, market: 84, bamboo: 94, drum: 61, cherry: 53, rabbit: 106}[kind], kind,
])

export function festivalArea(x, y) {
  const u = (x-400)/20, z = (y-274)/20
  if (u >= 38) return '달토끼 정원'
  if (u >= 30 && Math.abs(z) <= 24) return '연꽃다리'
  if (u < -27) return '대숲 미로'
  if (z < -13) return '북문 야시장'
  if (z > 16) return '벚꽃 마당'
  return u > 21 ? '연못 산책길' : '달빛 누각'
}

export function outdoorZones(a) {
  return a.festival ? festival : a.rescue ? island : zones
}

export const radius = 440
export const motionDurationMs = 2250
export const bunnyJumpMs = 1000
export const bigMotionMs = 3600
export const rapidIntervalMs = 250
const props = {
  duck: '오리 튜브 허우적',
  pizza: '피자 배달 대참사',
  parcel: '택배 왔어요',
  ufo: '우주선에 끌려가요',
  snail: '초고속 달팽이',
  magnet: '자석에 대롱대롱',
}
export const propMotions = Object.keys(props)
export const moves = {
  ...props,
  sneeze: '에취!',
  peek: '눈치 살피기',
  shoe: '신발에 돌멩이',
  glitch: '로봇 버퍼링',
  takeL: 'L을 가져가',
  breakdance: '빙글빙글 바닥 윈드밀',
  frog: '개구리 폴짝',
  tornado: '회오리 만세',
  hop: '깡충 점프',
  wave: '만세 인사',
  ears: '쫑긋 귀',
  plane: '비행기',
  spin: '한 바퀴',
  penguin: '뒤뚱뒤뚱 펭귄',
  flap: '파닥파닥 아기 새',
  rocket: '로켓 발사',
  march: '장난감 병정',
  balance: '외발 균형 잡기',
  windmill: '빙글빙글 풍차 팔',
  star: '별 점프',
  sneak: '살금살금 까치발',
  jelly: '말랑말랑 젤리',
  cheer: '번갈아 응원',
  ski: '쌩쌩 스키',
  sleep: '꾸벅꾸벅 졸기',
}
export const regularMotions = Object.keys(moves).filter((m) => !propMotions.includes(m))

export function constrain(a, pad = 18) {
  if (a.indoor) return inside(a, pad)
  const w = a.festival ? gardenWidth * 10 - pad - 4 : 658
  const d = a.festival ? gardenDepth * 10 - pad - 4 : 378
  a.x = Math.min(400+w, Math.max(400-w, a.x))
  a.y = Math.min(274+d, Math.max(274-d, a.y))
  if (a.festival) pushOutside(a, pad, gardenBarriers)
  for (const [x, y, r] of outdoorZones(a)) {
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

// Fraction of a camera boom that fits before the first circular wall.
export function islandCamera(x, y, dx, dy, cover = island, margin = 7) {
  const length = Math.hypot(dx, dy)
  if (!length) return 1
  let limit = cover === festival ? clearance({x,y}, dx, dy, 1, margin, gardenWalls)*length : length
  for (const [cx, cy, r] of cover) {
    const along = ((cx - x) * dx + (cy - y) * dy) / length
    const side = ((cx - x) * dy - (cy - y) * dx) / length
    if (along <= 0 || Math.abs(side) >= r + margin) continue
    const near = along - Math.sqrt((r + margin) ** 2 - side ** 2)
    limit = Math.min(limit, Math.max(0, near))
  }
  return limit / length
}

// Positions are in server units (20 per metre). Camera sits over the right shoulder.
export function aimCamera(h, yaw) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const x = 90 * s + 24 * c,
    y = 90 * c - 24 * s
  const f = h.rescue || h.festival ? islandCamera(h.x, h.y, x, y, outdoorZones(h)) : h.indoor ? clearance(h, x, y, 1, 6) : 1
  return { station: h.station, x: h.x + x * f, y: h.y + y * f, dx: -s, dy: -c, f }
}
export function scan(h, actors, yaw, pitch) {
  const cam = aimCamera(h, yaw)
  const slope = Math.tan(pitch)
  const floor = (x) => (h.indoor && !h.station ? 20 * elevation((x - 400) / 20) : 0)
  const eye = 70 + floor(h.x)
  let distance = radius + 90 * cam.f,
    target = null,
    blocked = false
  function intersect(x, y, r, height, obj) {
    const a = x - cam.x,
      b = y - cam.y
    const forward = a * cam.dx + b * cam.dy,
      side = a * cam.dy - b * cam.dx
    if (Math.abs(side) > r) return
    const chord = Math.sqrt(r * r - side * side)
    const base = floor(x)
    const near = Math.max(forward - chord, 0)
    const far = Math.min(forward + chord, distance)
    if (eye - near * slope < base && eye - far * slope < base) return
    if (eye - near * slope > base + height && eye - far * slope > base + height)
      return
    if (near > forward + chord || near >= distance) return
    distance = near
    target = obj
    blocked = !obj
  }
  // Clip the ray against each linear section of the floor.
  const cuts = [0, distance]
  if (h.indoor && !h.station && cam.dx)
    for (const edge of [-240, 0]) {
      const d = (edge - cam.x) / cam.dx
      if (d > 0 && d < distance) cuts.push(d)
    }
  cuts.sort((a, b) => a - b)
  const gap = (d) => eye - d * slope - floor(cam.x + d * cam.dx)
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1],
      b = cuts[i]
    if (gap(b) <= 0) {
      distance = a + ((b - a) * gap(a)) / (gap(a) - gap(b))
      break
    }
  }
  if (h.indoor) {
    const end = clearance(cam, cam.dx, cam.dy, distance)
    blocked = end < distance
    distance = end
  } else
    for (const [x, y, r, height] of outdoorZones(h))
      intersect(x, y, r, height ?? 30, null)
  if (h.festival) {
    const end = clearance(cam, cam.dx, cam.dy, distance, 0, gardenWalls)
    if (end < distance) {
      blocked = true
      distance = end
    }
  }
  for (const a of actors)
    if (
      (!h.indoor || visible(h, a)) &&
      !a.caught &&
      (a.x - h.x) * cam.dx + (a.y - h.y) * cam.dy > 0
    )
      intersect(a.x, a.y, 17, 54, a)
  return {
    target,
    blocked,
    x: cam.x + cam.dx * distance,
    y: cam.y + cam.dy * distance,
    height: (eye - slope * distance) / 20,
  }
}

export function separate(bodies) {
  for (let pass = 0; pass < 8; pass++) {
    let moved = false
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]
        let dx = a.x - b.x,
          dy = a.y - b.y
        if (!dx && !dy) dx = 0.01
        const d = Math.hypot(dx, dy)
        if (d >= 35.99) continue
        const k = ((36 - d) / d) * 0.5
        a.x += dx * k
        a.y += dy * k
        b.x -= dx * k
        b.y -= dy * k
        moved = true
      }
    }
    for (const a of bodies) constrain(a)
    if (!moved) break
  }
}
