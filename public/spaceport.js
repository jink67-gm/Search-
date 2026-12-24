import { port } from './layout.js'
import * as T from 'three'
import { stationWalls, lanes, fieldWidth, fieldDepth } from './station.js'
export function spaceport(scene, part) {
  const gold = 0xffb117
  const p = part(scene)
  const { box, ball, cyl } = p
  const navy = 0x222956,
    steel = 0x5565a1,
    white = 0xe4edff
  const mint = 0x58ffdf,
    coral = 0xff5746
  // The sky moves with the camera so the planet stays beyond the observation rail.
  const sky = new T.Group()
  p.g.add(sky)
  p.g.userData.sky = sky
  const stars = new T.BufferGeometry()
  const xyz = []
  for (let i = 1; i <= 1800; i++) {
    const angle = i * 2.39996,
      y = (i % 97) / 97 - 0.15
    const radius = 116 * Math.sqrt(1 - y * y)
    xyz.push(radius * Math.cos(angle), y * 116, radius * Math.sin(angle))
  }
  stars.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  sky.add(
    new T.Points(
      stars,
      new T.PointsMaterial({ color: 0xe6f5ff, size: 0.42, fog: false }),
    ),
  )
  function planet(x, y, z, r, color, ringColor) {
    const globe = new T.Group()
    sky.add(globe)
    globe.position.set(x, y, z)
    globe.rotation.z = 0.32
    globe.add(
      new T.Mesh(
        new T.SphereGeometry(r, 40, 28),
        new T.MeshLambertMaterial({ color, fog: false }),
      ),
    )
    if (ringColor) {
      for (const [a, b] of [
        [1.21, 1.49],
        [1.55, 1.61],
      ]) {
        const ring = new T.Mesh(
          new T.RingGeometry(r * a, r * b, 72),
          new T.MeshBasicMaterial({
            color: ringColor,
            side: T.DoubleSide,
            fog: false,
          }),
        )
        ring.rotation.x = 1.22
        globe.add(ring)
      }
    }
  }
  planet(-42, 15, -82, 12, 0xb78bff, 0xffcb8f)
  planet(45, 12, -91, 6, 0x59c8eb)
  planet(54, 27, 76, 21, 0x437be5, 0x87ddfe)
  planet(-88, 16, 33, 11, 0xff905b)

  for (const [n,s,l,r] of port.rows) box(navy,(l+r)/2,-0.25,(n+s)/2,r-l,0.4,s-n)
  for (let x = 2-fieldWidth/2; x < fieldWidth/2; x += 4)
    for (let z = 2-fieldDepth/2; z < fieldDepth/2; z += 4) {
      if (!port.contains(x,z)) continue
      const tile = Math.abs(z) < 12 || Math.abs(x) < 10 ? 0x899ac7 : 0x6678aa
      box(tile, x, -0.08, z, 3.955, 0.16, 3.955)
      if (Math.abs(x) % 8 === 2)
        box(white, x, 0.006, z - 1.72, 0.36, 0.012, 0.06)
    }
  for (const l of lanes) {
    box(0x097d92, l.x, 0.014, l.z, l.w, 0.026, l.d)
    for (const s of [-1, 1]) {
      box(mint, l.x, 0.035, l.z + s * 1.87, l.w, 0.024, 0.16)
      for (let i = -14; i <= 14; i += 3.5)
        box(mint, l.x + i, 0.036, l.z + s * 0.54, 0.34, 0.02, 1.42).y =
          -s * Math.sign(l.x) * 0.65
    }
  }
  for (const b of stationWalls) {
    const x = (b.x - 400) / 20,
      z = (b.y - 274) / 20,
      w = b.w / 10,
      d = b.d / 10,
      tint = b.paint
    switch (b.kind) {
      case 'solar':
        for (const side of [-1,1]) box(steel,x+side*2,1.4,z,0.55,2.8,1.8)
        box(navy,x,3,z,w,3,d)
        for (let j=-3;j<=3;j++) for (const s of [-1,1])
          for (let i=-1;i<=1;i++) box(i ? 0x3d62bf : tint,x+j,3+i*0.9,z+s,0.91,0.8,0.09)
        break
      case 'rail':
        box(navy, x, 0.61, z, w, 1.22, d)
        box(mint, x, 1.24, z, w, 0.1, d)
        for (
          let i = -Math.floor((w + d) / 12);
          i <= Math.floor((w + d) / 12);
          i++
        ) {
          const u = x + (w > 1 ? i * 5.8 : 0),
            v = z + (d > 1 ? i * 5.8 : 0)
          box(steel, u, 1.1, v, 0.8, 2.2, 0.8)
          box(white, u, 2.23, v, 0.65, 0.14, 0.65)
        }
        break
      case 'bulkhead':
        box(navy, x, 3.5, z, w, 7, d)
        box(white, x, 3.35, z, w + 0.1, 5.6, d + 0.1)
        for (const y of [1.05, 5.9])
          box(tint, x, y, z, w + 0.16, 0.64, d + 0.16)
        for (
          let i = -Math.floor((w + d) / 4);
          i <= Math.floor((w + d) / 4);
          i++
        ) {
          const u = x + (w > 1 ? i * 1.85 : 0),
            v = z + (d > 1 ? i * 1.85 : 0)
          box(
            navy,
            u,
            3.58,
            v,
            w > 1 ? 1.35 : 1.19,
            1.42,
            d > 1 ? 1.35 : 1.19,
            0.14,
          )
          box(steel, u, 3.58, v, w > 1 ? 1.11 : 1.21, 1.16, d > 1 ? 1.11 : 1.21)
        }
        box(tint, x, 6.87, z, w + 0.25, 0.18, d + 0.25)
        break
      case 'rocket':
        for (const [r, h, col] of [
          [6.8, 0.025, navy],
          [6.55, 0.04, white],
          [6.43, 0.05, steel],
          [4.6, 0.06, gold],
          [4.4, 0.07, navy],
        ])
          cyl(col, x, h / 2, z, r, h, 1, 64)
        cyl(steel, x, 0.54, z, 3, 1, 0.9, 32)
        cyl(mint, x, 1.13, z, 2.53, 0.26)
        cyl(navy, x, 1.65, z, 1.72, 1.1, 0.75)
        cyl(white, x, 4.75, z, 1.75, 5.6, 1, 40)
        cyl(coral, x, 2.5, z, 1.78, 0.55, 1, 40)
        cyl(coral, x, 8.9, z, 1.76, 2.75, 0.04, 40)
        ball(gold, x, 10.27, z, 0.15)
        for (const s of [-1, 1]) {
          cyl(gold, x, 5.65, z + s * 1.7, 0.91, 0.19, 1, 32).x = Math.PI / 2
          cyl(navy, x, 5.65, z + s * 1.82, 0.73, 0.12, 1, 32).x = Math.PI / 2
          ball(0x80e9ff, x - 0.22, 5.91, z + s * 1.89, 0.19)
          cyl(coral, x + 2.08 * s, 2.62, z, 0.68, 2.9, 0.5)
          ball(coral, x + 2.08 * s, 4.02, z, 0.34)
          cyl(navy, x + 2.08 * s, 1.27, z, 0.74, 0.46)
        }
        break
      case 'cargo':
        box(navy, x, 1.93, z, w, 3.86, d, 0.18)
        box(tint, x, 1.95, z, w + 0.05, 3.21, d + 0.05, 0.14)
        for (const s of [-1, 1]) {
          box(white, x + s * w * 0.32, 1.94, z, 0.3, 3.9, d + 0.13)
          box(white, x, 1.94, z + s * d * 0.32, w + 0.13, 3.9, 0.3)
          box(navy, x, 2, z + s * (d / 2 + 0.06), 1.18, 1.18, 0.09).z =
            Math.PI / 4
          box(white, x, 2, z + s * (d / 2 + 0.12), 0.56, 0.56, 0.06).z =
            Math.PI / 4
        }
        break
      case 'console':
        box(navy, x, 1.95, z, w, 3.9, d, 0.22)
        box(tint, x, 3.55, z, w + 0.09, 0.28, d + 0.09)
        for (const s of [-1, 1])
          for (let j = -1; j <= 1; j++) {
            const u = x + (w > d ? j * 3 : s * 2),
              v = z + (w > d ? s * 1.5 : j * 2.7)
            box(steel, u, 2, v, w > d ? 2.55 : 0.15, 2, w > d ? 0.15 : 2.25)
            for (let i = 0; i < 3; i++)
              box(
                i === 1 ? gold : mint,
                u,
                1.5 + i * 0.48,
                v,
                w > d ? 1.8 : 0.2,
                0.12,
                w > d ? 0.2 : 1.55,
              )
          }
        break
      default:
        cyl(navy, x, 0.58, z, w / 2, 1.16, 1, 24)
        cyl(tint, x, 1.19, z, w / 2, 0.16, 1, 24)
        if (b.kind === 'tree') {
          cyl(0x785743, x, 2, z, 0.53, 2)
          for (let j = 0; j < 6; j++)
            ball(
              j % 2 ? 0x34d6a2 : 0x69e379,
              x + Math.cos(j) * 1.1,
              3 + j * 0.42,
              z + Math.sin(j) * 1.1,
              1.3,
            )
        } else if (b.kind === 'bot') {
          box(tint, x, 3.1, z, 4.6, 3.8, 4.6, 0.54)
          for (const s of [-1, 1]) {
            box(navy, x, 3.1, z + 2.28 * s, 3.6, 1.7, 0.22, 0.1)
            for (const k of [-1, 1])
              ball(mint, x + 0.82 * k, 3.1, z + 2.4 * s, 0.29, 0.5, 0.1)
          }
          cyl(steel, x, 5.6, z, 0.1, 1.6)
          ball(gold, x, 6.4, z, 0.44)
        } else if (b.kind === 'globe') {
          ball(tint, x, 3.58, z, 2.23, 2.23, 2.23, 24)
          cyl(gold, x, 3.58, z, 2.5, 0.16, 1, 32).z = 0.38
        } else {
          cyl(steel, x, 3, z, w * 0.43, 3.6)
          for (const y of [1.75, 2.6, 3.45, 4.3])
            cyl(tint, x, y, z, w * 0.46, 0.41)
          cyl(navy, x, 4.96, z, w / 2, 0.54)
          ball(mint, x, 5.2, z, w * 0.32, 0.68, w * 0.32)
        }
    }
  }
  p.bake()
  return p.g
}
