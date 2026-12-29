import { candy, moon, plaza } from './layout.js'
import { fieldWidth, fieldDepth } from './station.js'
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
export const pads = [[160, -86], [640, 634]]
export const padRadius = 65
// Leave both cross-island paths and the approaches to the buttons clear.
export const rescueHoldMs = 5000
export const island = [
  [400, 274, 62, 103],
  ...[-1, 1].flatMap(s => [[8,-30], [48,5]].map(([x,z]) =>
    [400+s*x*20, 274+s*z*20, 48, 64, 'cake'])),
]

// Metres around the tower. Water blocks walking, but not the camera or scan.
export const gardenWidth = fieldWidth, gardenDepth = fieldDepth
export const bridges = [-16, 0, 16]
const rect = ([x, z, w, d, kind]) => ({
  x: 400 + x*20, y: 274 + z*20, w: w*10, d: d*10, kind,
})
// The same footprints drive rendering, walking, camera collision and scans.
export const townWalls = [[-17,-3,5,4,'post'], [17,3,5,4,'post']].map(rect)
export const candyWalls = [
  ...[-1,1].flatMap(s => [
    [s*8,-8,4,4,'turret'],[s*8,8,4,4,'turret'],
    [s*36,s*6,3,10,'biscuit'],
    [s*20,-s*25,3,6,'biscuit'],
  ]),
  [-51,-29,11,8,'house'], [-28,-29,12,4,'chocolate'],
  [26,-29,10,8,'house'], [51,-30,6,6,'gift'],
  [-30,-5,5,11,'wafer'], [-16,3,6,6,'gift'],
  [-22,-11,9,3,'wafer'], [17,-3,7,5,'gift'],
  [30,6,5,12,'chocolate'], [22,11,8,3,'wafer'],
  [-51,29,6,6,'gift'], [-28,30,10,8,'house'],
  [28,29,11,4,'wafer'], [52,29,11,8,'house'],
].map(rect)
export const gardenWalls = [
  [-8,30,9,5,'inn'], [15,32,10,6,'inn'], [49,10,7,5,'inn'],
  [-47,20,7,5,'inn'], [-14,12,2,9,'screen'], [-10,16,6,1,'screen'],
  [14,6,9,2,'screen'], [18,10,1,6,'screen'],
  [-54,-17,2,20], [-34,-10,2,10],
  [-45,-2,14,2], [-55,13,2,16],
  [-29,15,11,2], [-40,28,16,2],
  [9,-15,2,8],
  [-22,-23,7,3,'stall'], [-10,-25,7,3,'stall'],
  [3,-22,7,3,'stall'], [16,-25,7,3,'stall'],
  [-16,-16,6,3,'stall'],
  [21,-17,6,3,'stall'], [1,24,7,3,'stall'],
  [51,-6,12,2], [52,17,12,2],
].map(rect)
const banks = [-24, ...bridges.flatMap((z) => [z-3, z+3]), 24]
export const water = [0,2,4,6].map(i =>
  rect([34, (banks[i]+banks[i+1])/2, 8, banks[i+1]-banks[i], 'water']))
export const gardenBarriers = [...gardenWalls, ...water]
export const festival = [
  [0,0,3.6,'tower'], [-18,1,2.5,'market'], [18,-2,2.5,'market'],
  [-20,9,2,'drum'],
  [25,7,2.1,'market'], [-3,14,2.2,'market'],
  [-25,-7,2,'bamboo'], [-40,-12,2,'bamboo'], [-31,-25,2,'bamboo'],
  [-43,-26,2,'bamboo'], [-47,9,1.9,'bamboo'],
  [-19,23,2.6,'market'], [-10,23,2,'cherry'], [10,25,2,'drum'],
  [24,25,2.2,'cherry'], [25,-7,2,'cherry'], [24,-30,1.8,'drum'],
  [44,-23,2.4,'cherry'], [55,-25,1.9,'cherry'], [44,4,2.4,'rabbit'],
  [54,29,1.8,'cherry'], [36,28.5,1.7,'cherry'],
  [3,9,1.6,'cherry'], [-13,-8,1.6,'cherry'],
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
export const jumpMs = 720
export const jumpCooldownMs = jumpMs + 180
// Metres above the floor, shared by scans and the animated body.
export function jumpLift(body, now) {
  if (body?.jumpStart == null) return 0
  const t = (now - body.jumpStart) / jumpMs
  return t > 0 && t < 1 ? 4 * 1.35 * t * (1-t) : 0
}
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
const forms = {
  armchair: '안락의자 변신',
  dresser: '서랍장 변신',
  bookshelf: '책장 변신',
  planter: '화분 변신',
  suitcase: '여행 가방 변신',
  radio: '라디오 변신',
  teaTable: '찻잔 테이블 변신',
  bedside: '시계 협탁 변신',
  mug: '미니 머그컵 변신',
  toycar: '장난감 자동차 변신',
  giftbox: '꼬마 선물 변신',
  pencil: '왕연필 변신',
  sundae: '삼단 아이스크림 변신',
  brush: '대왕 칫솔 변신',
  lamp: '장스탠드 변신',
  tv: '옛날 텔레비전 변신',
  speaker: '스피커 변신',
  cactus: '선인장 변신',
  rubberduck: '고무 오리 변신',
  stool: '쿠션 의자 변신',
  clock: '자명종 변신',
  backpack: '책가방 변신',
}
export const disguises = Object.keys(forms)
export const sizeScales = { grow: 1.5, shrink: 0.6 }
export const sizeMotions = Object.keys(sizeScales)
export const formHeight = {
  teaTable: 1.86, bedside: 2.32, lamp: 3.77, tv: 2.48, speaker: 2.78, cactus: 3.21,
  rubberduck: 1.34, stool: 1.33, clock: 1.66, backpack: 1.78,
  armchair: 2.1, dresser: 2.22, bookshelf: 2.5, planter: 2.7, suitcase: 2.45, radio: 2.08,
  mug: 0.75, toycar: 0.7, giftbox: 1.12, pencil: 5, sundae: 4.6, brush: 4.9,
}
export const moves = {
  grow: '쑥쑥 커지기',
  shrink: '쏙 작아지기',
  ...forms,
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
export const regularMotions = Object.keys(moves).filter((m) => !sizeMotions.includes(m) && !propMotions.includes(m) && !disguises.includes(m))

function terrain(plan, walls) {
  return {plan, walls:[...walls,...plan.edges]}
}
const coast = terrain(candy,candyWalls), park = terrain(moon,gardenWalls), town = terrain(plaza,townWalls)
function terrainFor(cover) {
  return cover === festival ? park : cover === island ? coast : town
}
export function constrain(a, pad = 18) {
  if (a.furniture) pushOutside(a, pad, a.furniture)
  if (a.indoor) return inside(a, pad)
  const {plan} = terrainFor(outdoorZones(a))
  plan.keep(a,pad)
  pushOutside(a,pad,a.festival ? gardenBarriers : a.rescue ? candyWalls : townWalls)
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

export function islandCamera(x, y, dx, dy, cover = island, margin = 7) {
  const length = Math.hypot(dx, dy)
  if (!length) return 1
  const {walls} = terrainFor(cover)
  let limit = clearance({x,y}, dx, dy, 1, margin, walls)*length
  for (const [cx, cy, r] of cover) {
    const along = ((cx - x) * dx + (cy - y) * dy) / length
    const side = ((cx - x) * dy - (cy - y) * dx) / length
    if (along <= 0 || Math.abs(side) >= r + margin) continue
    const near = along - Math.sqrt((r + margin) ** 2 - side ** 2)
    limit = Math.min(limit, Math.max(0, near))
  }
  return limit / length
}

// Sample both sides of the orbit so the camera retracts before rounding a
// corner. The centre ray remains a hard limit. Shared by renderer and scans.
const orbitRays = Array.from({length: 6}, (_, i) => {
  const angle = (i + 1) * 0.09
  return [Math.sin(angle), Math.cos(angle), (i + 1) / 7]
})
export function orbitLimit(h, x, y) {
  const trace = (dx,dy) => h.indoor ? clearance(h,dx,dy,1,6)
    : islandCamera(h.x,h.y,dx,dy,outdoorZones(h))
  let limit = trace(x,y)
  for (const [s,c,cost] of orbitRays) {
    if (cost >= limit) break
    limit = Math.min(limit, cost + trace(x*c+y*s,y*c-x*s), cost + trace(x*c-y*s,y*c+x*s))
  }
  return limit
}

// Positions are in server units (20 per metre). Camera sits over the right shoulder.
export function aimCamera(h, yaw) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const x = 90 * s + 24 * c,
    y = 90 * c - 24 * s
  const f = orbitLimit(h, x, y)
  return { station: h.station, x: h.x + x * f, y: h.y + y * f, dx: -s, dy: -c, f }
}
export function scan(h, actors, yaw, pitch, now = Date.now(), cam = aimCamera(h, yaw)) {
  const slope = Math.tan(pitch)
  const floor = (x) => (h.indoor && !h.station ? 20 * elevation((x - 400) / 20) : 0)
  const eye = 70 + floor(h.x) + 20 * jumpLift(h,now)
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
    const base = floor(x) + 20 * jumpLift(obj,now)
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
  if (!h.indoor) {
    const end = clearance(cam, cam.dx, cam.dy, distance, 0, terrainFor(outdoorZones(h)).walls)
    if (end < distance) {
      blocked = true
      distance = end
    }
  }
  for (const a of h.furniture ? actors.concat(h.furniture) : actors)
    if (
      (!h.indoor || visible(h, a)) &&
      !a.caught &&
      (a.x - h.x) * cam.dx + (a.y - h.y) * cam.dy > 0
    ) {
      const height = a.form ? formHeight[a.form] * 20 : a.size ? 65 * a.size : 54
      const radius = a.form && (height < 24 || height > 96) ? 14 : 17 * (a.size ?? 1)
      intersect(a.x, a.y, Math.max(14, radius), Math.max(19, height), a)
    }
  return {
    target,
    blocked,
    x: cam.x + cam.dx * distance,
    y: cam.y + cam.dy * distance,
    height: (eye - slope * distance) / 20,
  }
}

// Sweep each axis independently so glancing blows slide along solid surfaces.
// A tiny tolerance keeps parallel motion possible when already touching a wall.
export function moveBody(a, dx, dy) {
  if (a.indoor) {
    a.x += dx
    a.y += dy
    return
  }
  const cover = outdoorZones(a)
  function travel(u, v) {
    const t = islandCamera(a.x, a.y, u, v, cover, 17.99)
    return a.festival ? clearance(a, u, v, t, 17.99, water) : t
  }
  if (dx) a.x += dx * travel(dx, 0)
  if (dy) a.y += dy * travel(0, dy)
  constrain(a)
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
        // Detectives cannot test a disguise by pushing it.
        const fixedA = a.anchored || (a.propMode && b.id < 0)
        const fixedB = b.anchored || (b.propMode && a.id < 0)
        if (fixedA && fixedB) continue
        const k = (36 - d) / d * (fixedA || fixedB ? 1 : 0.5)
        if (!fixedA) moveBody(a, dx*k, dy*k)
        if (!fixedB) moveBody(b, -dx*k, -dy*k)
        moved = true
      }
    }
    for (const a of bodies) constrain(a)
    if (!moved) break
  }
}
