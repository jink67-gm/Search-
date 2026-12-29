import { port } from './layout.js'
import { stationWalls, fieldWidth, fieldDepth } from './station.js'
// Same floor plan for collision, visibility, map and meshes. Twenty units per metre.
export const halfWidth = fieldWidth/2
export const halfDepth = fieldDepth/2
export const halls = []
export const walls = []
function wall(x, z, w, d, paint = 0x4577a2, kind = 'wall') {
  walls.push({
    x: x * 20 + 400,
    y: z * 20 + 274,
    w: w * 10,
    d: d * 10,
    paint,
    kind,
  })
}
// Asymmetric mall. The raised west wing has two sloping access routes.
export function elevation(x) {
  return Math.min(4, Math.max(0, (-20 - x) / 3))
}
const ivy = 0x008781,
  berry = 0xc34264,
  night = 0x364887,
  honey = 0xe88a24
for (const s of [-1, 1]) {
  wall(0, halfDepth * s, halfWidth * 2 + 1, 1)
  wall(halfWidth * s, 0, 1, halfDepth * 2)
  wall(-26, (14 + halfDepth) / 2 * s, 12, halfDepth - 14, night, 'ramp')
  wall(-26, 14 * s, 12, 0.5, night, 'ramp')
}
wall(-26, 0, 12, 12, night, 'ramp')
function shop(name, left, right, s, depth, door, paint) {
  depth += 2
  halls.push({ name, x: door, side: s, depth, paint, left, right })
  wall((left + door - 4) / 2, s * depth, door - left - 4, 1, paint, 'front')
  wall((right + door + 4) / 2, s * depth, right - door - 4, 1, paint, 'front')
}
shop('별빛 서점', -halfWidth, -32, -1, 13, -41, night)
shop('정원 카페', -halfWidth, -32, 1, 10, -44, ivy)
shop('로켓 완구', -20, 6, -1, 16, -7, berry)
shop('파도 수족관', 6, 32, -1, 13, 19, 0x0878ad)
shop('게임 센터', 32, halfWidth, -1, 7, 41, 0x814cbb)
shop('달빛 극장', -20, 13, 1, 17, -9, night)
shop('구름 빵집', 13, 34, 1, 12, 26, honey)
shop('꽃집', 34, halfWidth, 1, 14, 44, ivy)
// Breaks in demising walls create shortcuts behind the storefronts.
for (const [x, s, start] of [
  [6, -1, 13],
  [32, -1, 7],
  [13, 1, 12],
  [34, 1, 12],
]) {
  wall(x, (s * (start + 24)) / 2, 1, 20 - start)
  wall(x, s * 32, 1, 10)
}
// Service openings into the main concourse.
for (const h of halls) {
  const z = h.side * h.depth
  const b = walls.find(
    (b) => b.kind === 'front' && b.y === 274 + 20 * z && b.x > 400 + 20 * h.x,
  )
  if (b && b.w > 85) {
    b.w -= 42
    b.x -= 42
  }
}
function fixture(x, z, w, d, paint, kind = 'shelf') {
  wall(x, z, w, d, paint, kind)
}
// Bookshelves, island counters, screening booths and back rooms
fixture(-47, -23, 6, 1.6, night)
fixture(-39, 21, 8, 2, ivy, 'stall')
fixture(-42, 1, 4, 4, ivy, 'tree')
fixture(-12, -25, 8, 2, berry)
fixture(-1, -22, 2, 8, honey, 'aquarium')
fixture(15, -23, 9, 3, 0x157da6, 'aquarium')
fixture(42, -25, 9, 2, night, 'arcade')
fixture(-10, 25, 10, 1.5, night)
fixture(5, 26, 4, 5, berry, 'stall')
fixture(21, 22, 8, 2, honey, 'stall')
fixture(46, 24, 4, 4, ivy, 'tree')
// Recessed ticket windows and fitting rooms make the shop backs turn corners.
for (const side of [-1,1]) {
  wall(63,side*24,2,20,night)
  wall(-50,side*17,1,7,berry)
  wall(46,side*30,1,4,ivy)
  wall(42,side*28,7,1,ivy)
}
fixture(-36,-30,4,3,ivy,'tree')
fixture(56,16,3,2,berry,'arcade')
// Central landmark, food island and structural piers define three loops.
fixture(0, 0, 5, 5, night, 'clock')
fixture(22, 2, 9, 5, berry, 'stall')
fixture(41, 4, 5, 4, ivy, 'tree')
fixture(-13, 3, 4, 4, ivy, 'tree')
for (const [x, z] of [
  [-14, -9],
  [8, -8],
  [31, -4],
  [-47, 5],
])
  fixture(x, z, 1.9, 1.9, night, 'pier')
// Metres, quarter turns and a vignette. Face into an aisle or a shop entrance.
// The two ramps and main east-west corridor stay clear.
export const furnitureSites = [
  [-58,-33,0,'reading'], [-45,-35.2,0,'study'], [-56,-24,1,'study'],
  [-36.2,5,2,'reading'], [-37,-22,0,'lounge'],
  [-57,33,2,'garden'], [-44,34,2,'cafe'], [-54,25,1,'cafe'], [-37,29,3,'garden'],
  [-14,-34,0,'travel'], [-1,-33,3,'bath'], [-7,-30,0,'travel'],
  [12,-34,0,'music'], [24,-33,3,'cinema'], [25,-23,3,'music'],
  [39,-34,0,'play'], [54,-34,0,'nursery'], [54,-24,3,'play'],
  [37,-17,1,'study'], [52,-14,0,'nursery'],
  [-13,34,2,'cinema'], [-2,33,2,'lounge'], [8,34,2,'home'],
  [21,33,2,'bath'], [28,26,3,'home'], [28,19,3,'bath'],
  [40,34,2,'garden'], [54,34,2,'cafe'], [54,25,3,'garden'], [39,21,1,'garden'],
  [-57,-10,1,'reading'], [-45,-6,0,'travel'], [-57,6,1,'lounge'],
  [-10,-4,0,'play'], [0,-10,0,'home'], [15,-6,0,'music'], [24,-7,3,'travel'],
  [42,-4,0,'cinema'], [55,-3,3,'nursery'], [53,7,3,'cafe'],
  [-11,12,2,'lounge'], [11,6,2,'study'], [23,9,2,'bath'], [34,9,2,'home'],
]
export const showroomNames = ['책과 문구','가든 카페','여행 준비','소리와 영상','장난감 나라','거실 가구','생활 소품','초록 정원']
export function area(x, y, showroom = false) {
  const u = (x - 400) / 20,
    z = (y - 274) / 20
  const hall = halls.findIndex(h => u >= h.left && u <= h.right && h.side*z >= h.depth)
  if (hall >= 0) return showroom ? showroomNames[hall] : halls[hall].name
  if (showroom) return u < -32 ? '2층 전시장' : u < -20 ? '연결 경사로' : '소품 백화점'
  return (
    (u < -32
      ? '2층 정원'
      : u < -20
        ? '연결 경사로'
        : u > 16
          ? '푸드 코트'
          : '시계 광장')
  )
}
export function inside(a, pad = 18) {
  const dx = halfWidth * 20 - 10 - pad
  const dy = halfDepth * 20 - 10 - pad
  a.x = Math.max(400 - dx, Math.min(400 + dx, a.x))
  a.y = Math.max(274 - dy, Math.min(274 + dy, a.y))
  if (a.station) port.keep(a,pad)
  return pushOutside(a, pad, a.station ? stationWalls : walls)
}
export function pushOutside(a, pad, obstacles) {
  for (let i = 0; i < 3; i++)
    for (const b of obstacles) {
      const dx = a.x - b.x,
        dy = a.y - b.y
      const px = b.w + pad - Math.abs(dx),
        py = b.d + pad - Math.abs(dy)
      if (px <= 0 || py <= 0) continue
      if (px < py) a.x += Math.sign(dx || 1) * px
      else a.y += Math.sign(dy || 1) * py
    }
  return a
}
// Ray against solid wall rectangles, in units of the supplied direction.
export function clearance(a, dx, dy, max = 1, pad = 0, obstacles = a.station ? stationWalls : walls) {
  let limit = max
  for (const b of obstacles) {
    const x = b.x - a.x,
      y = b.y - a.y,
      w = b.w + pad,
      d = b.d + pad
    const x1 = (x - w) / (dx || 1e-10),
      x2 = (x + w) / (dx || 1e-10),
      y1 = (y - d) / (dy || 1e-10),
      y2 = (y + d) / (dy || 1e-10)
    const enter = Math.max(0, Math.min(x1, x2), Math.min(y1, y2))
    if (enter <= Math.min(Math.max(x1, x2), Math.max(y1, y2)))
      limit = Math.min(limit, enter)
  }
  return limit
}
export const visible = (a, b) => clearance(a, b.x - a.x, b.y - a.y) === 1

// Render visibility is deliberately wider than the scan and radar ray.
// Only floor-to-ceiling walls can cover every part of a jumping robot.
const stationCover = stationWalls.filter(b => b.kind === 'bulkhead')
const solidWalls = walls.filter((b) =>
  ['front', 'wall', 'ramp'].includes(b.kind),
)
const cameraMargin = 150 // 6.5 m spectator camera plus movement between frames
const robotMargin = 60 // outstretched arms, leaning and interpolation

// Project the two bounding boxes onto the wall's centre plane. Every possible
// camera-to-robot ray must cross inside that wall before we drop the model.
function covers(a, b, across, along, halfLength) {
  if (Math.abs(a) <= cameraMargin || Math.abs(b) <= robotMargin || a * b >= 0)
    return false
  const near = Math.abs(a) - cameraMargin
  const far = Math.abs(a) + cameraMargin
  const first = near / (near + Math.abs(b) + robotMargin)
  const last = far / (far + Math.abs(b) - robotMargin)
  for (const t of [first, last]) {
    const centre = across * (1 - t) + along * t
    const spread = cameraMargin * (1 - t) + robotMargin * t
    if (Math.abs(centre) + spread >= halfLength) return false
  }
  return true
}
export function fullyOccluded(camera, robot) {
  return (camera.station ? stationCover : solidWalls).some((wall) => {
    const ax = camera.x - wall.x,
      ay = camera.y - wall.y
    const bx = robot.x - wall.x,
      by = robot.y - wall.y
    return wall.w > wall.d
      ? covers(ay, by, ax, bx, wall.w)
      : covers(ax, bx, ay, by, wall.d)
  })
}
