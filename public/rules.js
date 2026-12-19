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
export const radius = 440
export const moves = {
  hop: '깡충 점프',
  wave: '만세 인사',
  ears: '쫑긋 귀',
  plane: '비행기',
  spin: '한 바퀴',
}
export function constrain(a, pad = 18) {
  a.x = Math.min(1058, Math.max(-258, a.x))
  a.y = Math.min(652, Math.max(-104, a.y))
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

// Positions are in server units (20 per metre). Camera sits over the right shoulder.
export function aimCamera(h, yaw) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  return { x: h.x + 90 * s + 24 * c, y: h.y + 90 * c - 24 * s, dx: -s, dy: -c }
}
export function scan(h, actors, yaw, pitch) {
  const cam = aimCamera(h, yaw)
  const slope = Math.tan(pitch)
  let distance = Math.min(radius + 90, 70 / slope),
    target = null,
    blocked = false
  function intersect(x, y, r, height, obj) {
    const a = x - cam.x,
      b = y - cam.y
    const forward = a * cam.dx + b * cam.dy,
      side = a * cam.dy - b * cam.dx
    if (Math.abs(side) > r) return
    const chord = Math.sqrt(r * r - side * side)
    const near = Math.max(forward - chord, (70 - height) / slope, 0)
    if (near > forward + chord || near >= distance) return
    distance = near
    target = obj
    blocked = !obj
  }
  for (const [x, y, r, height] of zones) intersect(x, y, r, height ?? 30, null)
  for (const a of actors)
    if (!a.caught && (a.x - h.x) * cam.dx + (a.y - h.y) * cam.dy > 0)
      intersect(a.x, a.y, 17, 54, a)
  return {
    target,
    blocked,
    x: cam.x + cam.dx * distance,
    y: cam.y + cam.dy * distance,
    height: (70 - slope * distance) / 20,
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
