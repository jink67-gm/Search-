import { moon as gardenPlan, candy as candyPlan, plaza as townPlan } from './layout.js'
import { spaceport } from './spaceport.js'
import { stationWalls, lanes } from './station.js'
import { furnitureSites, showroomNames, elevation, walls, halls, visible, halfWidth, halfDepth } from './museum.js'
import * as T from 'three'
import { RoundedBoxGeometry } from './rounded.js'
import {
  gardenWidth, gardenDepth, bridges, townWalls, gardenWalls, candyWalls, water, constrain,
  zones, island, festival, pads, padRadius, orbitLimit,
  aimCamera,
  scan,
  moves,
  propMotions, disguises, formHeight, sizeScales,
  regularMotions,
  motionDurationMs,
  bunnyJumpMs, jumpLift,
  bigMotionMs,
  rapidIntervalMs,
} from './rules.js'
const motionSeconds = motionDurationMs / 1000
const X = (n) => (n - 400) / 20,
  Z = (n) => (n - 274) / 20
const dark = 0x203050,
  cream = 0xfff7e5,
  gold = 0xffb117,
  red = 0xfa3843,
  blue = 0x2886b8
const base = new T.MeshLambertMaterial({ vertexColors: true })
let lite = false
const geos = new Map()
function geom(key, make) {
  if (!geos.has(key)) geos.set(key, make())
  return geos.get(key)
}
// Bake local transforms into one vertex-coloured mesh per articulated part.
function part(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  const shapes = []
  function add(geo, color, x, y, z, w = 1, h = 1, d = 1) {
    const node = new T.Object3D()
    node.position.set(x, y, z)
    node.scale.set(w, h, d)
    shapes.push({ geo, node, color: new T.Color(color) })
    return node.rotation
  }
  function box(color, x, y, z, w, h, d, r = 0) {
    if (lite) r = 0
    if (r)
      return add(
        geom([w, h, d, r].join(), () => new RoundedBoxGeometry(w, h, d, 2, r)),
        color,
        x,
        y,
        z,
      )
    return add(
      geom('box', () => new T.BoxGeometry()),
      color,
      x,
      y,
      z,
      w,
      h,
      d,
    )
  }
  function ball(color, x, y, z, w, h = w, d = w, detail = 10) {
    if (lite) detail = Math.max(6, Math.round(detail * 0.46))
    return add(
      geom(
        'ball' + detail,
        () => new T.SphereGeometry(1, detail, Math.ceil(detail * 0.65)),
      ),
      color,
      x,
      y,
      z,
      w,
      h,
      d,
    )
  }
  function cyl(color, x, y, z, r, h, ratio = 1, n = 16) {
    if (lite) n = Math.min(n, 9)
    return add(
      geom('c' + ratio + '-' + n, () => new T.CylinderGeometry(ratio, 1, 1, n)),
      color,
      x,
      y,
      z,
      r,
      h,
      r,
    )
  }
  // Resize a section before baking so the whole shell still costs one draw.
  function fitSection(first, scale, offsetY) {
    for (const { node } of shapes.slice(first)) {
      node.position.multiplyScalar(scale)
      node.position.y += offsetY
      node.scale.multiplyScalar(scale)
    }
    return shapes.length
  }
  function bake() {
    const pos = [],
      normal = [],
      rgb = [],
      idx = [],
      v = new T.Vector3(),
      mat = new T.Matrix3()
    for (const { geo, node, color } of shapes) {
      const offset = pos.length / 3
      node.updateMatrix()
      mat.getNormalMatrix(node.matrix)
      const { position, normal: n } = geo.attributes
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(node.matrix)
        pos.push(v.x, v.y, v.z)
        v.fromBufferAttribute(n, i).applyMatrix3(mat).normalize()
        normal.push(v.x, v.y, v.z)
        rgb.push(color.r, color.g, color.b)
      }
      if (geo.index) for (const i of geo.index.array) idx.push(offset + i)
      else for (let i = 0; i < position.count; i++) idx.push(offset + i)
    }
    const geo = new T.BufferGeometry()
    for (const [name, array] of [
      ['position', pos],
      ['normal', normal],
      ['color', rgb],
    ])
      geo.setAttribute(name, new T.Float32BufferAttribute(array, 3))
    geo.setIndex(idx)
    const mesh = new T.Mesh(geo, base)
    mesh.receiveShadow = mesh.castShadow = true
    g.add(mesh)
    shapes.length = 0
    return g
  }
  return { g, box, ball, cyl, bake, fitSection }
}
const tex = document.createElement('canvas')
tex.width = tex.height = 64
const brush = tex.getContext('2d'),
  grad = brush.createRadialGradient(32, 32, 0, 32, 32, 32)
grad.addColorStop(0, '#241640b0')
grad.addColorStop(0.55, '#24164062')
grad.addColorStop(1, '#24164000')
brush.fillStyle = grad
brush.fillRect(0, 0, 64, 64)
const blob = new T.Mesh(
  new T.PlaneGeometry(1.9, 1.28),
  new T.MeshBasicMaterial({
    map: new T.CanvasTexture(tex),
    transparent: true,
    depthWrite: false,
  }),
)
blob.rotation.x = -Math.PI / 2
blob.position.y = 0.023
function robotHand(arm, side, articulated) {
  // Wrist bearing and a hard shell on each face of the palm.
  const metal = 0x526886
  arm.cyl(dark, 0, -0.625, 0, 0.106, 0.14)
  arm.box(dark, 0, -0.754, 0, 0.35, 0.222, 0.195, 0.052)
  arm.box(cream, 0, -0.751, -0.085, 0.315, 0.186, 0.08, 0.035)
  arm.box(metal, 0, -0.751, 0.09, 0.294, 0.16, 0.045, 0.022)
  arm.box(0x63ffec, 0, -0.75, 0.116, 0.16, 0.05, 0.012)
  // Raising each arm rotates its outer edge upward, so the thumb belongs there.
  arm.ball(dark, side * 0.17, -0.728, 0.04, 0.064)
  const fingers = part(arm.g, 0, -0.865, 0)
  fingers.g.name = 'fingers'
  // Only the signing hand needs separate hinges. Keep the same shells in every pose.
  const index = articulated ? part(arm.g, 0, -0.865, 0) : fingers
  const thumb = articulated ? part(arm.g, side * 0.17, -0.728, 0.04) : arm
  if (articulated) {
    index.g.name = 'index'
    thumb.g.name = 'thumb'
  }
  thumb.box(
    cream, side * (articulated ? 0.043 : 0.213),
    articulated ? -0.062 : -0.79, articulated ? 0.042 : 0.082,
    0.096, 0.163, 0.104, 0.032,
  ).z = side * 0.52
  if (articulated) thumb.bake()

  fingers.cyl(metal, 0, 0, 0, 0.044, 0.322, 1, 10).z = Math.PI / 2
  for (const k of [-1, 0, 1]) {
    const digit = k === side ? index : fingers
    const tip = k === 0 ? 0.083 : 0.061
    digit.box(cream, k * 0.123, -0.064, 0, 0.093, 0.106, 0.116, 0.023)
    digit.box(dark, k * 0.127, -0.13, 0.005, 0.075, 0.044, 0.087)
    digit.box(
      cream,
      k * 0.13,
      -0.147 - tip / 2,
      0.018,
      0.09,
      tip,
      0.106,
      0.024,
    ).x = -0.22
  }
  if (articulated) index.bake()
  fingers.bake()
}
function robot(detective) {
  const root = new T.Group(),
    suit = detective ? red : gold,
    trim = detective ? 0xbc2037 : 0xf37c11
  root.add(blob.clone())
  const body = part(root)
  const { box, ball, cyl } = body
  ball(suit, 0, 0.83, 0, 0.54, 0.62, 0.44, 18)
  cyl(trim, 0, 0.55, 0, 0.458, 0.12, 1.04)
  cyl(dark, 0, 1.17, 0, 0.49, 0.2)
  cyl(cream, 0, 1.22, 0, 0.53, 0.1)
  box(detective ? gold : trim, 0, 0.88, -0.388, 0.71, 0.82, 0.34, 0.16)
  box(suit, 0, 0.88, -0.48, 0.64, 0.69, 0.31, 0.12)
  box(dark, 0, 0.94, -0.646, 0.44, 0.29, 0.05, 0.024)
  for (let k = -1; k <= 1; k++)
    box(0x72ffec, k * 0.12, 0.94, -0.679, 0.073, 0.16, 0.025)
  box(cream, 0, 0.67, -0.635, 0.31, 0.04, 0.036)
  box(dark, 0, 0.86, 0.423, 0.4, 0.27, 0.07, 0.03)
  box(0x6dfadd, 0, 0.87, 0.467, 0.28, 0.09, 0.02)
  const headStart = body.fitSection(0, 0.87, 0.35)
  ball(suit, 0, 1.68, 0, 0.79, 0.68, 0.675, 24)
  ball(trim, 0, 1.63, 0.295, 0.737, 0.556, 0.466, 22)
  ball(cream, 0, 1.64, 0.36, 0.718, 0.526, 0.469, 28)
  ball(0x152640, 0, 1.64, 0.405, 0.659, 0.467, 0.465, 28)
  for (const s of [-1, 1]) {
    ball(0x89ffff, 0.236 * s, 1.66, 0.828, 0.069, 0.15, 0.037, 16)
    ball(cream, 0.236 * s, 1.716, 0.86, 0.046, 0.06, 0.018)
    cyl(trim, s * 0.734, 1.63, 0, 0.221, 0.136).z = Math.PI / 2
    cyl(cream, s * 0.802, 1.63, 0, 0.154, 0.05).z = Math.PI / 2
    box(trim, s * 0.205, 1.65, -0.643, 0.31, 0.06, 0.036, 0.014)
  }
  ball(0x869db9, -0.34, 1.91, 0.643, 0.111, 0.035, 0.028).z = 0.45
  ball(0x869db9, -0.471, 1.835, 0.627, 0.032, 0.03, 0.026)
  body.fitSection(headStart, 0.8, 0.564)
  if (detective) {
    cyl(dark, 0, 2.16, 0.06, 0.55, 0.12)
    ball(red, 0, 2.23, 0, 0.55, 0.27, 0.54, 20)
    ball(dark, 0, 2.14, 0.55, 0.54, 0.055, 0.32, 20)
    cyl(gold, 0, 2.31, 0.493, 0.118, 0.061, 1, 6).x = Math.PI / 2
  }
  for (const s of [-1, 1]) {
    const ear = part(body.g, s * (detective ? 0.322 : 0.27), 2.26, -0.08)
    ear.ball(suit, 0, 0.29, 0, 0.155, 0.474, 0.137, 16)
    ear.ball(
      detective ? 0xff9986 : 0xffe899,
      0,
      0.345,
      0.095,
      0.095,
      0.316,
      0.071,
    )
    ear.bake()
    const arm = part(body.g, s * 0.5, 1.235, 0)
    arm.ball(suit, 0, -0.105, 0, 0.19, 0.264, 0.19, 14)
    arm.cyl(dark, 0, -0.36, 0, 0.125, 0.23)
    const bends = !detective || s === 1
    const elbow = bends ? part(arm.g, 0, -0.36, 0) : null
    const forearm = bends ? part(elbow.g, 0, 0.36, 0) : arm
    if (bends) {
      elbow.g.name = 'elbow'
      elbow.ball(dark, 0, 0, 0, 0.133)
      elbow.bake()
    }
    forearm.cyl(suit, 0, -0.495, 0, 0.143, 0.2, 1.14)
    forearm.cyl(trim, 0, -0.568, 0, 0.149, 0.053)
    // Apply wrist twist along the arm before the shoulder swings.
    arm.g.rotation.order = 'XZY'
    robotHand(forearm, s, bends && s === -1)
    if (bends) forearm.bake()
    if (detective && s === -1) {
      arm.g.userData.hasScanner = true
      // The handle crosses the palm, parallel to the finger hinge.
      arm.cyl(dark, -0.08, -0.87, 0.14, 0.074, 0.68).z = Math.PI / 2
      for (const x of [-0.36, 0.22])
        arm.cyl(gold, x, -0.87, 0.14, 0.088, 0.085).z = Math.PI / 2
      const ring = geom('ring', () => new T.TorusGeometry(0.342, 0.057, 9, 32))
      const lens = new T.Mesh(ring, new T.MeshStandardMaterial({ color: gold }))
      lens.name = 'scanner'
      lens.position.set(-0.727, -0.87, 0.14)
      lens.rotation.x = Math.PI / 2
      arm.g.add(lens)
      const glass = new T.Mesh(
        new T.CircleGeometry(0.31, 32),
        new T.MeshBasicMaterial({
          color: 0x63dffe,
          transparent: true,
          opacity: 0.4,
          side: T.DoubleSide,
        }),
      )
      glass.position.copy(lens.position)
      glass.rotation.x = Math.PI / 2
      arm.g.add(glass)
    }
    arm.bake()
    const leg = part(body.g, s * 0.25, 0.8, 0)
    leg.cyl(dark, 0, -0.15, 0, 0.143, 0.3)
    leg.ball(dark, 0, -0.31, 0, 0.146)
    const shin = part(leg.g, 0, -0.31, 0)
    shin.cyl(dark, 0, -0.12, 0, 0.143, 0.24)
    shin.cyl(cream, 0, -0.109, 0, 0.175, 0.107)
    shin.box(detective ? dark : 0x124ba9, 0, -0.3, 0.078, 0.42, 0.33, 0.61, 0.13)
    shin.box(cream, 0, -0.43, 0.078, 0.438, 0.117, 0.63, 0.055)
    shin.bake()
    leg.bake()
  }
  body.bake()
  return root
}
const danceRotation = new T.Quaternion().setFromEuler(
  new T.Euler(0.2, 0, Math.PI - 0.06, 'XZY'),
)
const elbowRotation = new T.Quaternion()
// Each prop is a single shared mesh. Only robots performing the gag need a copy.
const propTemplates = new Map()
function makeProp(move) {
  const { box, ball, cyl, bake } = part(new T.Group())
  const orange = 0xff7623,
    mint = 0x53ffd9
  switch (move) {
    case 'duck':
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8
        ball(
          0xffdf32,
          Math.sin(a) * 0.86,
          0,
          Math.cos(a) * 0.86,
          0.35,
          0.29,
          0.35,
        )
      }
      ball(gold, 0, 0.37, 1, 0.4)
      ball(orange, 0, 0.31, 1.36, 0.29, 0.11, 0.23)
      for (const s of [-1, 1]) {
        ball(dark, s * 0.19, 0.45, 1.32, 0.052)
        ball(gold, s, 0, 0, 0.35, 0.18, 0.53)
      }
      break
    case 'pizza':
      cyl(0xcb6126, 0, 0, 0, 1.24, 0.17, 1, 32)
      cyl(0xffcf46, 0, 0.11, 0, 1.11, 0.08, 1, 32)
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4
        cyl(red, 0.77 * Math.sin(a), 0.16, 0.77 * Math.cos(a), 0.18, 0.04)
        box(
          0x21974e,
          0.39 * Math.cos(a),
          0.16,
          0.39 * Math.sin(a),
          0.18,
          0.04,
          0.09,
        ).y = a
      }
      break
    case 'parcel':
      box(0xdf924b, 0, 0.82, 0, 1.94, 1.64, 1.65, 0.09)
      for (const s of [-1, 1]) {
        box(0xffcc81, s * 0.58, 0.83, 0, 0.17, 1.68, 1.69)
        box(0xfdb96c, s * 1.12, 1.67, 0, 0.62, 0.06, 1.64).z = s * 0.24
        box(cream, 0, 0.82, s * 0.84, 0.83, 0.52, 0.035)
        for (const x of [-0.23, 0, 0.16, 0.27])
          box(dark, x, 0.82, s * 0.87, 0.06, 0.29, 0.03)
      }
      break
    case 'ufo':
      ball(0x8f60f8, 0, 0, 0, 1.04, 0.23, 1.04)
      ball(mint, 0, 0.13, 0, 0.56, 0.44, 0.56)
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5
        ball(
          i % 2 ? gold : cream,
          Math.cos(a) * 0.94,
          0,
          Math.sin(a) * 0.94,
          0.105,
        )
        ball(
          mint,
          Math.cos(a) * 0.65,
          -0.32 - (i % 3) * 0.22,
          Math.sin(a) * 0.65,
          0.055,
        )
      }
      break
    case 'snail':
      ball(0xe4743e, 0, 0, 0, 0.74, 0.9, 0.92)
      for (const s of [-1, 1])
        for (let i = 0; i < 24; i++) {
          const a = i * 0.43,
            r = 0.08 + i * 0.027
          ball(
            0xffd35b,
            s * 0.74 * Math.sqrt(1 - r * r),
            r * Math.sin(a),
            r * Math.cos(a),
            0.106,
          )
        }
      break
    case 'magnet':
      for (const s of [-1, 1]) {
        box(red, 0.65 * s, -0.3, 0, 0.43, 1.2, 0.53, 0.07)
        box(0x99dafe, 0.65 * s, -1, 0, 0.44, 0.36, 0.54, 0.05)
      }
      box(red, 0, 0.22, 0, 1.72, 0.45, 0.53, 0.12)
      break
  }
  return bake()
}
function propFor(model, move, ease) {
  if (model.prop && model.prop.name !== move) {
    model.remove(model.prop)
    model.prop = null
  }
  if (!propMotions.includes(move)) return
  if (!model.prop) {
    if (!propTemplates.has(move)) propTemplates.set(move, makeProp(move))
    model.prop = propTemplates.get(move).clone()
    model.prop.name = move
    model.add(model.prop)
  }
  model.prop.scale.setScalar(Math.max(0.001, ease))
  return model.prop
}

// Furniture shares the robot's origin, shadow, collision and scan target.
function makeDisguise(kind) {
  const {box, ball, cyl, bake, fitSection} = part(new T.Group())
  const wood = 0x9e5032, oak = 0xe39754, teal = 0x008788, coral = 0xe44a58
  if (['armchair','dresser','bookshelf'].includes(kind))
    for (const x of [-0.65,0.65]) for (const z of [-0.4,0.4])
      cyl(wood,x,0.16,z,0.085,0.32,1.45)
  switch (kind) {
    case 'armchair':
      box(0xb12e53,0,0.51,0,1.83,0.58,1.34,0.17)
      box(coral,0,1.16,-0.48,1.85,1.83,0.46,0.22).x = -0.09
      box(0xff796c,0,0.86,0.14,1.38,0.35,1.14,0.16)
      for (const s of [-1,1]) {
        box(coral,s*0.79,0.93,0.07,0.37,0.79,1.37,0.18)
        ball(0xb12e53,s*0.35,1.69,-0.29,0.062)
      }
      box(0xffce50,0.17,1.31,0.04,0.74,0.65,0.33,0.15).z = -0.18
      break
    case 'dresser':
      box(wood,0,1.14,0,1.76,1.84,1.16,0.07)
      box(oak,0,2.13,0,1.91,0.17,1.29,0.05)
      for (let i=0;i<3;i++) {
        const y=0.57+i*0.58
        box([teal,0x28b2ab,0x63d8c5][i],0,y,0.59,1.62,0.52,0.14,0.05)
        for (const s of [-1,1]) ball(gold,s*0.48,y,0.72,0.095)
      }
      break
    case 'bookshelf':
      box(wood,0,1.34,-0.39,1.76,2.28,0.14)
      for (const s of [-1,1]) box(oak,s*0.82,1.34,0,0.14,2.28,0.92)
      for (let i=0;i<=3;i++) {
        const y=0.27+i*0.72
        box(oak,0,y,0,1.83,0.13,0.98,0.035)
        if (i===3) break
        for (let j=0;j<6;j++) {
          const x=-0.59+j*0.235, h=0.4+((i*3+j*2)%5)*0.043
          box([coral,teal,gold,blue,0x8059af,cream][(i+j)%6],x,y+0.065+h/2,0.06,0.215,h,0.6,0.018)
          box(cream,x,y+0.17,0.365,0.19,0.039,0.02)
        }
      }
      break
    case 'planter':
      cyl(0xd56639,0,0.5,0,0.49,1,1.38)
      cyl(cream,0,0.81,0,0.65,0.14,1.04)
      cyl(0xf28751,0,1,0,0.75,0.19)
      cyl(wood,0,1.1,0,0.67,0.05)
      for (let i=0;i<9;i++) {
        const a=i*2.4, h=0.52+i*0.037
        const leaf=ball([0x2a9867,0x77c84c,0x15846f][i%3],
          Math.cos(a)*0.36,1.23+i*0.08,Math.sin(a)*0.36,0.24,h,0.16)
        leaf.set(0,-a,-1.1+i*0.1,'YXZ')
      }
      break
    case 'suitcase':
      for (const s of [-1,1]) {
        box(dark,s*0.34,1.96,0,0.08,0.76,0.08)
        for (const z of [-0.29,0.29]) ball(dark,s*0.56,0.14,z,0.14)
      }
      box(dark,0,2.35,0,0.87,0.16,0.19,0.07)
      box(0x4643af,0,1,0,1.54,1.63,0.88,0.16)
      for (const s of [-1,1]) {
        box(0x8575ed,0,1,s*0.24,1.61,1.69,0.46,0.17)
        for (let j=-2;j<=2;j++) box(0xb9afff,j*0.26,1,s*0.474,0.074,1.19,0.07,0.03)
      }
      box(gold,0.38,1.24,0.53,0.56,0.38,0.06,0.03).z=0.22
      break
    case 'lamp':
      cyl(dark,0,0.09,0,0.56,0.18,0.8)
      cyl(gold,0,1.52,0,0.075,2.94)
      ball(cream,0,2.92,0,0.31)
      cyl(0xffb23a,0,3.23,0,0.87,1.03,0.57,24)
      cyl(cream,0,2.74,0,0.88,0.09,1,24)
      cyl(cream,0,3.73,0,0.52,0.08,1,24)
      cyl(dark,0.42,2.39,0,0.018,0.72)
      ball(gold,0.42,2.03,0,0.075)
      break
    case 'tv':
      for (const side of [-1,1]) {
        box(wood,side*0.62,0.24,0,0.16,0.52,0.57).z=side*0.22
        box(dark,side*0.24,2.02,0,0.045,0.9,0.045).z=-side*0.55
        ball(coral,side*0.47,2.41,0,0.075)
      }
      box(teal,0,1.06,0,1.97,1.37,1,0.17)
      box(dark,-0.15,1.06,0.48,1.48,1.15,0.18,0.085)
      box(0x89ebe9,-0.15,1.06,0.56,1.29,0.96,0.12,0.06)
      for (let i=0;i<5;i++)
        box([gold,cream,0x39bc97,coral,blue][i],-0.61+i*0.23,1.06,0.627,0.23,0.55,0.02)
      for(const y of [1.1,1.43]) cyl(cream,0.76,y,0.53,0.12,0.14).x=Math.PI/2
      for(let j=0;j<4;j++) box(dark,0.76,0.61+j*0.08,0.51,0.24,0.04,0.04)
      break
    case 'speaker':
      box(wood,0,1.39,0,1.44,2.78,1.09,0.08)
      box(dark,0,1.39,0.55,1.33,2.65,0.09,0.04)
      for (const [y,r] of [[0.85,0.57],[2.07,0.39]]) {
        cyl(gold,0,y,0.61,r,0.07,1,24).x=Math.PI/2
        cyl(0x445178,0,y,0.66,r*0.87,0.07,1,24).x=Math.PI/2
        ball(dark,0,y,0.7,r*0.49,r*0.49,r*0.24)
      }
      break
    case 'cactus':
      cyl(0xe4663c,0,0.41,0,0.5,0.82,1.3)
      cyl(0xffb15c,0,0.78,0,0.7,0.18)
      cyl(wood,0,0.88,0,0.61,0.04)
      cyl(0x219764,0,1.81,0,0.32,1.84)
      ball(0x219764,0,2.73,0,0.32)
      for (const k of [-1,1]) {
        const y=1.64+k*0.26
        cyl(0x48b766,k*0.45,y,0,0.19,0.51).z=Math.PI/2
        cyl(0x48b766,k*0.68,y+0.29,0,0.19,0.58)
        for (const h of [y,y+0.58]) ball(0x48b766,k*0.68,h,0,0.19)
      }
      for(let i=0;i<5;i++) ball(0xf74a87,Math.cos(i*1.257)*0.17,3,Math.sin(i*1.257)*0.17,0.13)
      ball(gold,0,3.09,0,0.12)
      break
    case 'rubberduck':
      ball(0xffcf18,0,0.38,-0.04,0.59,0.39,0.68,16)
      ball(0xffcf18,0,0.91,0.24,0.44,0.43,0.44,16)
      ball(0xff712a,0,0.83,0.66,0.31,0.11,0.22)
      for (const k of [-1,1]) {
        ball(gold,k*0.49,0.43,-0.1,0.16,0.23,0.37)
        ball(dark,k*0.19,1.01,0.62,0.062)
      }
      break
    case 'stool':
      for (const x of [-0.4,0.4]) for(const z of [-0.4,0.4])
        cyl(oak,x,0.48,z,0.085,0.96)
      cyl(wood,0,0.95,0,0.69,0.16)
      cyl(0xec7189,0,1.13,0,0.73,0.26,0.95,24)
      ball(0xec7189,0,1.24,0,0.69,0.09,0.69,16)
      break
    case 'bedside':
    case 'clock':
      for(const k of [-1,1]) {
        box(dark,k*0.39,0.17,0,0.12,0.39,0.22).z=k*0.42
        ball(coral,k*0.47,1.39,0,0.36,0.21,0.24).z=-k*0.57
      }
      cyl(coral,0,0.8,0,0.68,0.53,1,24).x=Math.PI/2
      cyl(cream,0,0.8,0.28,0.58,0.06,1,24).x=Math.PI/2
      for(let i=0;i<12;i++) ball(wood,0.49*Math.sin(i*Math.PI/6),0.8+0.49*Math.cos(i*Math.PI/6),0.32,0.032)
      box(dark,-0.11,0.88,0.33,0.07,0.32,0.04).z=0.94
      box(dark,0.14,0.94,0.34,0.067,0.44,0.04).z=-0.78
      ball(gold,0,0.8,0.37,0.07)
      if (kind === 'bedside') {
        fitSection(0,0.58,1.36)
        for (const x of [-0.61,0.61]) for (const z of [-0.42,0.42])
          cyl(wood,x,0.23,z,0.07,0.46)
        box(wood,0,0.81,0,1.48,0.96,1.12,0.055)
        box(oak,0,1.29,0,1.61,0.14,1.21,0.04)
        for(const y of [0.58,1.01]) {
          box(0xf6c78a,0,y,0.56,1.36,0.38,0.08,0.04)
          ball(gold,0,y,0.65,0.068)
        }
      }
      break
    case 'backpack':
      box(dark,0,1.58,0,0.55,0.39,0.16,0.08)
      box(0x5666bd,0,0.78,0,1.33,1.56,0.74,0.29)
      for(const k of [-1,1]) {
        box(dark,k*0.36,0.82,-0.37,0.18,1.21,0.28,0.09)
        box(0x819dfa,k*0.65,0.51,0,0.24,0.64,0.56,0.11)
      }
      box(0x819dfa,0,0.51,0.38,1.08,0.66,0.4,0.14)
      box(gold,0,0.65,0.58,0.89,0.045,0.03)
      box(gold,0.31,0.58,0.6,0.08,0.17,0.03)
      box(cream,0,1.17,0.38,0.29,0.29,0.06,0.03).z=Math.PI/4
      break
    case 'teaTable':
    case 'mug':
      cyl(0x23c4b4,0,0.35,0,0.36,0.7,1.16)
      cyl(cream,0,0.71,0,0.42,0.07)
      cyl(0x753e27,0,0.75,0,0.35,0.01)
      for (let i=0;i<=10;i++) {
        const a=i*Math.PI/10
        ball(0x23c4b4,0.38+0.23*Math.sin(a),0.4+0.2*Math.cos(a),0,0.078)
      }
      for (const x of [-0.14,0.14]) ball(dark,x,0.42,0.37,0.045)
      ball(gold,0,0.33,0.39,0.09,0.045,0.04)
      if (kind === 'teaTable') {
        fitSection(0,0.69,1.34)
        cyl(cream,0,1.3,0,0.44,0.08)
        cyl(oak,0,1.18,0,0.94,0.16,1,24)
        cyl(wood,0,1.09,0,0.88,0.09,1,24)
        cyl(wood,0,0.6,0,0.17,1,0.75)
        cyl(wood,0,0.1,0,0.52,0.2,0.68)
        for (const z of [-0.12,0.17]) {
          cyl(0xc7813d,-0.61,1.3,z,0.14,0.08)
          for(const x of [-0.66,-0.56]) ball(0x663324,x,1.34,z,0.023)
        }
      }
      break
    case 'toycar':
      box(coral,0,0.32,0,1.35,0.32,0.77,0.12)
      box(blue,-0.07,0.51,0,0.75,0.36,0.62,0.12)
      box(coral,-0.07,0.69,0,0.72,0.08,0.61,0.04)
      for (const s of [-1,1]) {
        ball(cream,0.65,0.36,s*0.22,0.06,0.085,0.09)
        for (const x of [-0.42,0.42]) {
          cyl(dark,x,0.19,s*0.38,0.19,0.15).x=Math.PI/2
          cyl(gold,x,0.19,s*0.46,0.09,0.02).x=Math.PI/2
        }
      }
      break
    case 'giftbox':
      box(0xdc3988,0,0.4,0,0.87,0.8,0.87,0.05)
      box(0xff77b6,0,0.75,0,0.94,0.18,0.94,0.04)
      for (const s of [-1,1]) ball(gold,s*0.18,0.94,0,0.23,0.11,0.13).z=s*0.44
      box(gold,0,0.43,0,0.16,0.86,0.95)
      box(gold,0,0.43,0,0.95,0.86,0.16)
      break
    case 'pencil':
      cyl(0xff6990,0,0.22,0,0.56,0.44)
      cyl(0xb5cfde,0,0.6,0,0.59,0.37)
      for (const y of [0.5,0.7]) cyl(0x7594ad,0,y,0,0.6,0.05)
      cyl(0xffaf10,0,2.27,0,0.61,3,1,6)
      cyl(0xffddaa,0,4.2,0,0.61,0.88,0.3,6)
      cyl(dark,0,4.81,0,0.19,0.38,0,6)
      break
    case 'sundae':
      cyl(0xd98638,0,0.99,0,0.19,1.98,4.3)
      cyl(0xffbe61,0,1.9,0,0.87,0.21)
      for (const [i,color] of [0x36caa4,0xff86aa,cream].entries()) {
        const y=2.36+i*0.74
        ball(color,0,y,0,0.95-i*0.09,0.65,0.95-i*0.09,18)
        for (let j=0;j<10;j++) {
          const a=j*Math.PI/5, r=0.8-i*0.09
          ball(color,r*Math.sin(a),y-0.22,r*Math.cos(a),0.18)
        }
      }
      ball(0xe52a49,0,4.49,0,0.22)
      break
    case 'brush':
      box(0x278ae5,0,2.42,0,0.69,4.84,0.39,0.18)
      box(0x5cf1d9,0,1.32,0.18,0.49,2.26,0.13,0.065)
      for (let j=0;j<6;j++) box(j%3 ? cream : 0x8cffff,0,3.59+j*0.21,0.53,0.62,0.18,0.75,0.05)
      break
    case 'radio':
      for (const s of [-1,1]) {
        box(dark,s*0.64,0.13,0,0.26,0.26,0.55)
        box(dark,s*0.64,1.74,0,0.13,0.56,0.13)
      }
      box(dark,0,2,0,1.41,0.16,0.17,0.07)
      box(0xffaa22,0,0.88,0,1.97,1.46,0.96,0.19)
      cyl(cream,-0.35,0.87,0.49,0.54,0.09,1,24).x=Math.PI/2
      cyl(dark,-0.35,0.87,0.55,0.46,0.09,1,24).x=Math.PI/2
      for (let i=-3;i<=3;i++) box(0x587392,-0.35,0.87+i*0.11,0.6,0.8-i*i*0.031,0.046,0.035)
      box(dark,0.55,1.17,0.49,0.56,0.31,0.08,0.04)
      box(0x80fff1,0.55,1.17,0.54,0.45,0.15,0.04)
      for (const x of [0.39,0.72]) cyl(cream,x,0.68,0.55,0.145,0.17).x=Math.PI/2
      break
  }
  return bake()
}

// Render the same geometry and contact shadow for scenery and transformed robots.
// Batch the scenery so all objects need one draw call per shape plus shadows.
// Ground contact uses the same footprint for a real item and its living copy.
const shadowSize = {
  mug: 0.55, clock: 0.7, rubberduck: 0.72, giftbox: 0.66, toycar: 0.77,
  backpack: 0.81, pencil: 0.75, brush: 0.49, sundae: 0.43, teaTable: 0.72,
  planter: 0.72, lamp: 0.74, cactus: 0.7, armchair: 1.17, bookshelf: 1.09,
}
function furnishedRoom(state) {
  const group = new T.Group()
  function batch(source, items) {
    const mesh = new T.InstancedMesh(source.geometry, source.material, items.length)
    mesh.receiveShadow = source.receiveShadow
    const transform = new T.Object3D()
    source.updateMatrix()
    items.forEach(({x,y,angle,form},i) => {
      if (source === blob) transform.scale.set(shadowSize[form] ?? 1,1,shadowSize[form] ?? 1)
      const floor = state.indoor && !state.station ? elevation(X(x)) : 0
      transform.position.set(X(x),floor,Z(y))
      transform.rotation.y = angle
      transform.updateMatrix()
      mesh.setMatrixAt(i, transform.matrix.multiply(source.matrix))
    })
    group.add(mesh)
  }
  for (const form of disguises) {
    const items = state.furniture.filter(b => b.form === form)
    if (items.length) batch(disguiseTemplate(form).children[0], items)
  }
  batch(blob, state.furniture)
  return group
}

function disguiseTemplate(form) {
  if (!propTemplates.has(form)) propTemplates.set(form, makeDisguise(form))
  return propTemplates.get(form)
}

function showDisguise(model, form) {
  if (model.disguise && model.disguise.name !== form) {
    model.remove(model.disguise)
    model.disguise = null
  }
  model.children[0].scale.setScalar(shadowSize[form] ?? 1)
  model.children[1].visible = !form
  if (!form) return
  propFor(model, null, 0)
  if (!model.disguise) {
    model.disguise = disguiseTemplate(form).clone()
    model.disguise.name = form
    model.add(model.disguise)
  }
}

function pose(model, t, move, hero = false, elapsed = 0, big = false, dt = 0) {
  const form = model.userData.form
  showDisguise(model, form)
  if (form) return
  // Keep one continuous stride clock across gait changes and network updates.
  const gait = model.gait ??= { phase: 0, weight: 0, run: 0 }
  const moving = move === 'run' || move === 'walk'
  const blend = 1 - Math.exp(-dt * 17)
  gait.weight += (Number(moving) - gait.weight) * blend
  gait.run += (Number(move === 'run') - gait.run) * blend
  gait.phase += dt * (10 + ((model.userData.sprintRate || 13) - 10)*gait.run)
  const run = (!move || moving) && gait.run > 0.001 ? gait.run : 0
  const running = run > 0
  const walking = moving || (!move && gait.weight > 0.001)
  const cycle =
    move === 'bunnyJump'
      ? bunnyJumpMs / 1000
      : big
        ? bigMotionMs / 2000
        : motionSeconds
  if (!big && moves[move]) elapsed %= cycle
  const progress = T.MathUtils.clamp(
    (big && elapsed >= cycle ? elapsed - cycle : elapsed) / cycle,
    0,
    1,
  )
  const ease = T.MathUtils.smoothstep(
    Math.min(progress, 1 - progress),
    0,
    0.115,
  )
  if (!hero && move && !walking) t = progress * motionSeconds
  const body = model.children[1],
    phase = walking ? gait.phase : t * 10,
    step = walking ? Math.sin(phase) * gait.weight : 0
  body.position.y =
    0.027 * Math.sin(t * 2.6) +
    0.064 * Math.abs(step) +
    (move === 'hop' ? 0.68 * Math.sin(3 * Math.PI * progress) ** 2 : 0)
  body.rotation.y =
    move === 'spin' ? T.MathUtils.smoothstep(progress, 0, 1) * Math.PI * 2 : 0
  body.rotation.z = move === 'plane' ? 0.24 * Math.sin(t * 4) * ease : 0
  // Use the same local action clock for the cards and the in-world robot.
  const beat = progress * Math.PI * (move === 'bunnyJump' ? 1 : 2)
  const sway = Math.sin(beat * 2)
  const jump = Math.sin(beat) ** 2
  const kick = Math.sin(beat * 3) * ease
  const bounce = Math.sin(beat * 1.5) ** 2
  const flutter = Math.sin(beat * 5)
  const lift = Math.sin(beat / 2) ** 4
  body.scale.setScalar(1)
  body.rotation.order = 'YXZ'
  body.rotation.x = 0.105 * run
  if (running) {
    body.position.y = T.MathUtils.lerp(body.position.y, 0.02 + 0.095 * Math.sin(phase) ** 2, run)
    body.rotation.y = run * 0.1 * Math.sin(phase)
    body.rotation.z = run * 0.035 * Math.cos(phase)
  }
  body.position.x = body.position.z = 0
  const floorSpin =
    move === 'breakdance'
      ? T.MathUtils.smoothstep(Math.min(progress, 1 - progress), 0, 0.24)
      : 0
  const prop = propFor(model, move, ease)
  const bob = Math.sin(beat * 3)
  // Keep these small comic beats grounded even when the gauge fills.
  const grounded = ['sneeze', 'peek', 'shoe', 'glitch'].includes(move)
  const strength = big ? 1.25 : 1
  const snap = Math.sin(Math.PI * T.MathUtils.smoothstep(progress, 0.38, 0.8)) ** 2
  const glance = Math.tanh(2 * Math.sin(beat)) * ease
  const tick = Math.tanh(5 * sway) * ease
  switch (move) {
    case 'duck':
      body.position.y = (0.13 + 0.1 * sway) * ease
      body.rotation.z = 0.2 * sway * ease
      prop.position.set(0, 0.7 + body.position.y, 0)
      prop.rotation.z = body.rotation.z
      break
    case 'pizza':
      prop.position.set(0.5 * sway, 2.84 + 0.45 * jump, 0)
      prop.rotation.set(0.24 + 0.25 * bob, beat * 4, -0.28 * sway)
      body.position.x = 0.37 * sway * ease
      body.rotation.x = -0.28 * ease
      break
    case 'parcel':
      prop.position.set(0, 0, 0)
      prop.rotation.y = 0.17 * flutter
      body.scale.y = 1 - ease * (0.45 + 0.22 * Math.cos(beat * 2))
      body.rotation.y = 0.72 * bob * ease
      break
    case 'ufo':
      prop.position.set(0, 3.2 + 0.18 * sway, 0)
      prop.rotation.y = beat * 3
      body.position.y = lift * 1.3
      body.scale.setScalar(1 - 0.52 * lift)
      body.rotation.y = beat * 2
      break
    case 'snail':
      body.rotation.x = 1.18 * ease
      body.position.z = -1.32 * ease + 0.19 * sway * ease
      body.position.y = 0.16 * ease
      prop.position.set(0, 1.53 + 0.11 * sway, -0.39)
      prop.rotation.x = 0.25 * sway
      break
    case 'magnet':
      prop.position.set(0, 3.35, 0)
      body.rotation.z = 0.52 * sway * ease
      body.position.x = 2.15 * Math.sin(body.rotation.z)
      body.position.y = ease * 0.31 + 2.15 * (1 - Math.cos(body.rotation.z))
      break
    case 'sneeze':
      body.rotation.x = strength * (0.37 * snap - 0.11 * jump * ease)
      body.position.z = -0.66 * Math.sin(body.rotation.x)
      break
    case 'peek':
      body.rotation.z = -0.19 * glance * strength
      body.rotation.y = 0.46 * glance
      body.position.x = 0.66 * Math.sin(body.rotation.z)
      break
    case 'shoe':
      body.rotation.x = 0.21 * ease
      body.rotation.z = 0.08 * ease
      body.position.z = -0.14 * ease
      break
    case 'glitch':
      body.rotation.y = 0.23 * tick * strength
      break
    case 'bunnyJump':
      body.position.y += 0.84 * jump
      body.position.x = 0.36 * Math.sin(beat) * ease
      body.rotation.z = 0.17 * Math.sin(beat) * ease
      body.scale.set(1 + 0.09 * sway, 1 - 0.09 * sway, 1)
      break
    case 'takeL':
      body.position.x = -0.21 * kick
      body.position.y += 0.24 * kick ** 2
      body.rotation.z = 0.12 * kick
      body.rotation.y = 0.19 * kick
      break
    case 'breakdance': {
      // Pivot around the upper back. The feet sweep above the floor.
      const angle = -Math.PI * 0.5 * floorSpin
      const turn = 4 * Math.PI * T.MathUtils.smoothstep(progress, 0.15, 0.85)
      body.rotation.x = angle
      body.rotation.y = turn
      const offset = -1.4 * Math.sin(angle)
      body.position.set(
        Math.sin(turn) * offset,
        0.6 * floorSpin + 0.32 * Math.sin(Math.PI * floorSpin),
        Math.cos(turn) * offset,
      )
      break
    }
    case 'frog':
      body.position.y += bounce * 0.98
      body.rotation.x = 0.23 * ease
      break
    case 'tornado':
      body.rotation.y = 4 * Math.PI * T.MathUtils.smoothstep(progress, 0, 1)
      body.position.y += 0.7 * lift
      break
    case 'wave':
      body.rotation.z = 0.14 * ease * sway
      body.position.y += 0.12 * bounce
      break
    case 'ears':
      body.rotation.z = 0.2 * ease * sway
      break
    case 'windmill':
      body.rotation.y = 0.6 * ease * Math.sin(beat)
      break
    case 'penguin':
      body.rotation.z = 0.24 * sway * ease
      body.position.x = -0.23 * sway * ease
      body.position.y += 0.085 * Math.abs(sway)
      break
    case 'flap':
      body.position.y += bounce * 0.38
      body.rotation.x = 0.14 * ease
      break
    case 'rocket':
      body.position.y += lift * 0.92
      body.rotation.y =
        Math.PI * 2 * T.MathUtils.smoothstep(progress, 0.27, 0.73)
      break
    case 'march':
      body.position.y += 0.105 * Math.abs(Math.sin(beat * 3))
      break
    case 'balance':
      body.rotation.z = ease * (0.17 + 0.1 * flutter)
      body.position.x = -0.22 * ease
      break
    case 'star':
      body.position.y += 0.66 * bounce
      break
    case 'sneak':
      body.rotation.x = 0.23 * ease
      body.rotation.y = 0.58 * sway * ease
      body.position.y += 0.08 * Math.abs(sway)
      break
    case 'jelly': {
      const squash = 0.21 * Math.sin(beat * 4) * ease
      body.scale.set(1 - squash * 0.55, 1 + squash, 1 - squash * 0.55)
      break
    }
    case 'cheer':
      body.rotation.z = 0.18 * Math.sin(beat * 3) * ease
      body.position.y += 0.09 * bounce
      break
    case 'ski':
      body.position.x = 0.42 * sway * ease
      body.rotation.z = 0.25 * sway * ease
      body.rotation.y = -0.55 * Math.cos(beat * 2) * ease
      body.position.y += 0.07 * Math.abs(sway)
      break
    case 'sleep':
      body.rotation.x = (0.08 + 0.42 * Math.sin(beat) ** 4) * ease
      break
  }
  if (big && !grounded) {
    body.rotation.z += 0.22 * sway * ease
    if (move !== 'breakdance')
      body.position.y += 0.47 * (move === 'bunnyJump' ? jump : bounce)
    if (prop) prop.position.y += 0.47 * bounce
  }
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1,
      [ear, arm, leg] = body.children.slice(i * 3, i * 3 + 3)
    ear.rotation.z =
      -s *
      (0.245 +
        (move === 'ears'
          ? (0.66 + 0.63 * Math.sin(phase)) * ease
          : 0.065 * Math.sin(t * 3)))
    arm.rotation.z =
      s *
      (move === 'wave'
        ? 2.22 + 0.32 * Math.sin(phase)
        : move === 'plane' || move === 'spin'
          ? 1.55
          : move === 'hop'
            ? 1.48
            : 0.23)
    if (!hero && move && !walking)
      arm.rotation.z = T.MathUtils.lerp(s * 0.23, arm.rotation.z, ease)
    arm.rotation.x = s * step * 0.66
    const elbow = arm.children[0].name === 'elbow' ? arm.children[0] : null
    const fingers = elbow ? elbow.children[0].children[0] : arm.children[0]
    if (fingers.name === 'fingers') {
      const grip =
        move === 'march' || move === 'ski' || move === 'cheer'
      const rest = 0.58 + 0.12 * s * step
      fingers.rotation.x = walking ? -rest : -T.MathUtils.lerp(rest, grip ? 1.4 : 0.04, ease)
    }
    if (arm.userData.hasScanner) {
      arm.rotation.x = hero
        ? -1.69 + 0.035 * Math.sin(t * 2)
        : -1.49 + step * 0.055
      arm.rotation.z = hero ? -0.45 : -0.54
      fingers.rotation.x = -1.48
    }
    leg.rotation.x = -s * step * 0.67
    leg.rotation.z = 0
    ear.rotation.x = 0
    // Flex the trailing knee on recovery, then extend it for foot contact.
    const shin = leg.children[0]
    shin.rotation.x = 0
    let spread
    switch (move) {
      case 'duck':
        spread = 1.23 + s * 0.59 * flutter
        leg.rotation.x = -(1.16 + s * 0.42 * flutter) * ease
        leg.rotation.z = s * 0.55 * ease
        break
      case 'pizza':
        spread = 2.68 + s * 0.25 * sway
        ear.rotation.z = -s * 1.33 * ease
        leg.rotation.x = s * bob * 0.68 * ease
        break
      case 'parcel':
        spread = 0.04
        ear.rotation.z = s * 0.32 * flutter * ease
        break
      case 'ufo':
        spread = 1.4 + 0.46 * flutter
        leg.rotation.z = s * (0.49 + 0.27 * bob) * ease
        break
      case 'snail':
        spread = 0.87
        arm.rotation.x = (-0.42 + s * 0.46 * flutter) * ease
        leg.rotation.x = 0.38 * ease
        ear.rotation.x = -0.6 * ease
        break
      case 'magnet':
        spread = 3.01
        leg.rotation.z = s * (0.72 + 0.29 * bob) * ease
        ear.rotation.z = -s * 1.42 * ease
        break
      case 'sneeze':
        ear.rotation.x = 0.83 * snap - 0.25 * jump * ease
        leg.rotation.x = -body.rotation.x
        arm.rotation.x = -(0.36 * ease + 0.83 * snap)
        spread = 0.34 - 0.55 * snap
        break
      case 'peek':
        leg.rotation.z = -body.rotation.z
        ear.rotation.z -= 0.48 * glance
        spread = 0.5 - s * 0.31 * glance
        break
      case 'shoe':
        leg.rotation.x = -body.rotation.x
        if (s === 1) {
          leg.rotation.x -= (0.28 + 0.38 * jump) * ease * strength
          shin.rotation.x = 0.24 * ease
        }
        arm.rotation.x = s * 0.42 * ease
        spread = 0.44 + 0.24 * jump
        break
      case 'glitch':
        arm.rotation.x = -(0.78 * ease + s * 0.66 * tick) * strength
        ear.rotation.x = s * 0.42 * tick
        break
      case 'bunnyJump':
        spread = 0.54 + 1.58 * jump
        ear.rotation.z = -s * (0.24 + (0.79 - 0.98 * jump) * ease)
        leg.rotation.x = 1.03 * jump
        leg.rotation.z = s * 0.48 * jump
        break
      case 'takeL':
        if (i) {
          spread = 0.56 + 0.13 * kick
          arm.rotation.x = 0.38 * ease
        }
        leg.rotation.x = -1.38 * Math.max(0, s * kick)
        leg.rotation.z = s * 0.42 * Math.max(0, s * kick)
        break
      case 'breakdance':
        spread = 0.95 + 0.23 * sway
        arm.rotation.x = 0.47 * floorSpin
        leg.rotation.z = s * (1.14 + 0.24 * sway) * floorSpin
        leg.rotation.x = -(0.76 + s * 0.55 * Math.sin(beat * 3)) * floorSpin
        break
      case 'frog':
        spread = 0.5 + 1.5 * bounce
        leg.rotation.z = s * 1.05 * bounce
        leg.rotation.x = -0.76 * bounce
        break
      case 'tornado':
        spread = 1.6 + 0.98 * Math.sin(beat * 3)
        leg.rotation.z = s * 0.76 * lift
        break
      case 'ears':
        spread = 0.86 + 0.57 * Math.sin(phase)
        break
      case 'hop':
        leg.rotation.x = 0.94 * bounce
        leg.rotation.z = s * 0.42 * bounce
        break
      case 'penguin':
        spread = 0.65 + s * 0.28 * sway
        leg.rotation.x = -0.68 * Math.max(0, s * sway) * ease
        break
      case 'flap':
        spread = 1.5 + 0.85 * flutter
        leg.rotation.x = 0.55 * bounce
        break
      case 'rocket':
        spread = 2.59
        ear.rotation.x = -0.7 * lift
        break
      case 'march':
        spread = 0.52 + s * 0.32 * Math.sin(beat * 3)
        arm.rotation.x = s * 1.25 * Math.sin(beat * 3) * ease
        leg.rotation.z = s * 0.24 * ease
        leg.rotation.x = -arm.rotation.x
        break
      case 'balance':
        spread = 1.5 + s * 0.38 * flutter
        if (i) {
          leg.rotation.x = -1.12 * ease
          leg.rotation.z = 0.9 * ease
        }
        break
      case 'windmill':
        spread = 0.63
        arm.rotation.x = s * 2 * beat
        break
      case 'star':
        spread = 0.25 + bounce * 2.08
        leg.rotation.z = s * 0.83 * bounce
        break
      case 'sneak':
        arm.rotation.x = (-1.14 + s * 0.44 * sway) * ease
        leg.rotation.x = -s * 0.72 * sway * ease
        break
      case 'jelly':
        spread = 1.15 + 0.75 * Math.cos(beat * 4)
        ear.rotation.z -= s * 0.52 * bounce
        break
      case 'cheer':
        spread = 1.53 + s * 0.96 * Math.sin(beat * 3)
        break
      case 'ski':
        arm.rotation.x = (0.46 + s * 0.91 * sway) * ease
        leg.rotation.z = -0.29 * sway * ease
        break
      case 'sleep':
        spread = 0.95 - 0.62 * Math.sin(beat) ** 4
        ear.rotation.x = 1.08 * ease * Math.sin(beat) ** 4
        arm.rotation.x = -0.42 * ease
        break
    }
    if (running) {
      const stride = s * Math.sin(phase)
      const recovery = Math.max(0, s * Math.cos(phase))
      leg.rotation.x = T.MathUtils.lerp(leg.rotation.x, -0.32 - 0.64*stride - 0.32*recovery, run)
      shin.rotation.x = run * (0.26 + 0.99*recovery + 0.19*Math.max(0, -stride))
      ear.rotation.x = run * (-0.27 + 0.11*Math.cos(phase*2))
      if (!arm.userData.hasScanner) {
        arm.rotation.x = T.MathUtils.lerp(arm.rotation.x, 0.31 + 0.66*stride, run)
        arm.rotation.z = s * (0.23 - 0.01*run)
        fingers.rotation.x = T.MathUtils.lerp(fingers.rotation.x, -1.28, run)
      }
    }
    if (model.air && (!move || moving)) {
      const tuck = model.air
      leg.rotation.x = T.MathUtils.lerp(leg.rotation.x, -0.63 + s*0.28, tuck)
      shin.rotation.x = T.MathUtils.lerp(shin.rotation.x, 1.02, tuck)
      ear.rotation.x -= 0.35*tuck
      if (!arm.userData.hasScanner) {
        arm.rotation.z = T.MathUtils.lerp(arm.rotation.z, s*1.11, tuck)
        arm.rotation.x = T.MathUtils.lerp(arm.rotation.x, -0.46, tuck)
      }
    }
    if (spread !== undefined)
      arm.rotation.z = s * T.MathUtils.lerp(0.23, spread, ease)
    if (fingers.name === 'fingers') {
      // Palms face the thighs when lowered, then open forward as arms rise.
      const open = arm.userData.hasScanner
        ? 0
        : T.MathUtils.smoothstep(Math.abs(arm.rotation.z), 0.35, 1.45)
      arm.rotation.y = -s * (Math.PI / 2) * (1 - open)
    }
    if (elbow && s === 1) elbow.rotation.z = 1.08 * run
    if (elbow && s === -1) {
      const liftArm = move === 'takeL' ? ease : 0
      const [, index, thumb] = elbow.children[0].children
      index.rotation.x = fingers.rotation.x * (1 - liftArm)
      fingers.rotation.x = T.MathUtils.lerp(fingers.rotation.x, -1.9, liftArm)
      thumb.rotation.z = -1.03 * liftArm
      thumb.rotation.y = -0.48 * liftArm
      // Extend the telescoping arm and fold the forearm toward the brow.
      arm.children[1].scale.y = 1 + 0.58 * liftArm
      elbow.position.y = -0.36 * arm.children[1].scale.y
      elbow.scale.y = 1 + 0.21 * liftArm
      elbow.quaternion.identity()
      if (running) elbow.rotation.z = -1.08 * run
      if (liftArm) {
        arm.rotation.set(-2.18 * ease, 1.57 * (1 - ease), -0.23 - 0.36 * ease)
        elbowRotation.copy(arm.quaternion).invert().multiply(danceRotation)
        elbow.quaternion.slerp(elbowRotation, ease)
      }
    }
  }
}
// One small transparent surface for both reels. Reuse it across rounds.
function createReels(template) {
  const view = new T.WebGLRenderer({ alpha: true, antialias: true })
  view.setSize(480, 200, false)
  view.domElement.setAttribute('aria-hidden', 'true')
  const stage = new T.Scene()
  const camera = new T.OrthographicCamera(-2.58, 2.58, 2.15, -2.15, 0.1, 30)
  camera.position.set(0, 2.25, 10)
  camera.lookAt(0, 1.84, 0)
  const light = new T.DirectionalLight(0xfff5dd, 2.2)
  light.position.set(-4, 6, 5)
  stage.add(light, new T.HemisphereLight(0xffffff, 0xffe0c8, 2))
  const actors = [template.clone(), template.clone()]
  stage.add(...actors)
  view.setScissorTest(true)
  let pool = regularMotions
  let start,
    last = 0,
    choices
  return {
    attach(node) {
      node.append(view.domElement)
      choices = null
    },
    spin(pair, t) {
      choices = pair
      pool = pair.every(m => disguises.includes(m)) ? disguises : regularMotions
      start = t
    },
    draw(t) {
      if (!choices || t < start || t - last < 1 / 30) return
      last = t
      for (let i = 0; i < 2; i++) {
        const duration = i ? 0.83 : 0.65
        const elapsed = t - start
        const travel = 5 * (1 - Math.max(0, 1 - elapsed / duration) ** 2)
        const index = Math.floor(travel)
        for (const [j, actor] of actors.entries()) {
          actor.visible = index + j <= 5
          if (!actor.visible) continue
          const final = index + j === 5
          const action = final
            ? choices[i]
            : pool[(index + j + i * 7 + Math.floor(start)) % pool.length]
          const time = final
            ? Math.max(0, elapsed - duration) % motionSeconds
            : 0.73
          actor.position.y = (travel - index - j) * 4.3
          actor.rotation.y = i ? -0.32 : 0.32
          actor.userData.form = disguises.includes(action) ? action : null
          const height = formHeight[action]
          actor.scale.setScalar(height ? Math.min(2.5, 3.6 / height) : Math.min(1.13, sizeScales[action] ?? 1))
          pose(actor, time, sizeScales[action] ? '' : action, false, time)
        }
        view.setViewport(i * 240, 0, 240, 200)
        view.setScissor(i * 240, 0, 240, 200)
        view.render(stage, camera)
      }
    },
  }
}
function fence(plan,rail,post) {
  for (const b of plan.edges) {
    const x=X(b.x), z=Z(b.y), w=b.w/10, d=b.d/10
    rail(x,z,w,d)
    const n=Math.ceil(Math.max(w,d)/2)
    for (let i=0;i<n;i++) {
      const f=(i+0.5)/n-0.5
      post(x+(w>d?w*f:0), z+(d>w?d*f:0), i, w>d)
    }
  }
}
function lanternGarden(scene) {
  const { box, cyl, ball, bake } = part(scene)
  const tile = 0x24365b, jade = 0x138581, wood = 0x792f41
  const lights = part(scene)
  const silk = [0xff7061, 0xffdc76, 0x77fff0, 0xffa2ba]
  function lantern(x, y, z, i) {
    lights.ball(silk[i % 4], x, y, z, 0.34, 0.44, 0.34)
    for (const dir of [-1, 1]) cyl(wood, x, y + dir * 0.39, z, 0.18, 0.1)
    cyl(gold, x, y - 0.56, z, 0.045, 0.24)
  }
  const W = gardenWidth/2, D = gardenDepth/2
  box(0x123a57, 0, -0.42, 0, 230, 0.5, 190)
  for (const [n,s,l,r] of gardenPlan.rows) box(0x245c56,(l+r)/2,-0.13,(n+s)/2,r-l,0.25,s-n)
  // The north market is paved in plum brick. A gold route leads to the water.
  for (let x = 1-W; x < W; x += 2)
    for (let z = 1-D; z < D; z += 2) {
      if (!gardenPlan.contains(x,z)) continue
      const ring = Math.abs(Math.abs(x)-59)<3 || Math.abs(Math.abs(z)-35)<3
      const lane = ring || Math.abs(x) < 4 || bridges.some(b => Math.abs(z-b)<3 && x > 0)
      const north = z < -12 && x >= -26 && x < 28
      if (lane || north || Math.abs(x+39)<10 || Math.abs(z-23)<6 || Math.abs(x-43)<4)
        box(north ? 0x865769 : lane ? 0x81778a : 0x476274, x, -0.04, z, 1.96, 0.1, 1.96)
    }
  for (const s of [-1, 1]) {
    box(0xd79968, s*3.85, 0.022, 0, 0.15, 0.02, gardenDepth)
  }
  fence(gardenPlan,(x,z,w,d)=>{
    for (const y of [0.48,1.12]) box(0xc64942,x,y,z,w,0.15,d)
  },(x,z,i)=>{
    cyl(wood,x,0.66,z,0.12,1.35)
    ball(gold,x,1.39,z,0.15)
    if (i%3===1) lantern(x,1.78,z,i)
  })
  for (let i=0;i<60;i++) {
    const h=7+6*Math.cos(i*3.7)**2
    cyl(0x214659,99*Math.sin(i*2.4),h/2-1,71*Math.cos(i*2.4),5,h,0.04,7)
  }
  // Strings of lanterns guide players towards the riverside.
  for (const [x,z,u,v] of [[-47,20,-19,23],[15,32,49,10],[-8,30,15,32],[-22,-23,16,-25]]) {
    for (let i=1; i<=16;i++) {
      const t=i/16
      const y=8-1.7*Math.sin(Math.PI*t)
      if (i<16) lantern(x+t*(u-x),y,z+t*(v-z),i)
      const prev=8-1.7*Math.sin(Math.PI*(t-1/16))
      const length=Math.hypot(u-x,v-z)/16
      const rotation=box(wood,x+(t-1/32)*(u-x),0.45+(y+prev)/2,z+(t-1/32)*(v-z),Math.hypot(length,y-prev),0.065,0.065)
      rotation.y=-Math.atan2(v-z,u-x)
      rotation.z=Math.atan2(y-prev,length)
    }
  }
  // Lily pads, floating lights and three timber crossings.
  for (const b of water) {
    const z = Z(b.y)
    box(0x047d9c, 34, 0.025, z, 8, 0.02, b.d/10)
    for (const x of [30,38]) box(tile, x, 0.13, z, 0.32, 0.29, b.d/10)
    for (let i=0; i<16; i++) {
      const x = 34+3.1*Math.sin(i*17), v = z + (b.d/20-0.56)*Math.cos(7*i)
      lights.box(0x5fe2e4, x, 0.06, v, 0.72, 0.012, 0.045)
      if (i%3) continue
      cyl(0x55b682, x, 0.075, v, 0.48, 0.05, 1, 9)
      for (let j=0; j<5; j++)
        lights.ball(0xff9cc7,x+0.15*Math.sin(j*1.26),0.2,v+0.15*Math.cos(j*1.26),0.115,0.17,0.115,6)
      lights.ball(0xffdf8c,x,0.32,v,0.08)
    }
  }
  for (const z of bridges) {
    for (let i=0; i<20; i++)
      box(i%2 ? 0x9c4741 : 0xaf5944, 29.25+i*0.5, 0.04, z, 0.48, 0.07, 6)
    for (const dir of [-1,1]) {
      const v = z+dir*2.96
      for (let x=30; x<=38; x+=2) {
        cyl(wood,x,0.65,v,0.13,1.3)
        lantern(x,1.69,v,dir+1)
      }
      for (const y of [0.4,1.1]) box(0xeb5036,34,y,v,8,0.15,0.14)
    }
  }
  for (const b of gardenWalls) {
    const x = X(b.x), z = Z(b.y), w = b.w/10, d = b.d/10
    if (b.kind === 'inn') {
      box(wood,x,3.1,z,w,6.2,d)
      for (const side of [-1,1]) {
        const v=z+side*d/2
        for (const y of [1.9,4.8]) {
          box(0xffb759,x,y,v,w-0.8,1.8,0.08)
          for (let i=0;i<10;i++) box(wood,x+(i-4.5)*(w-0.8)/10,y,v,0.09,2,0.16)
          box(wood,x,y,v,w,0.1,0.2)
        }
        box(jade,x,1.45,v+side*0.1,2.2,2.9,0.1)
        for (const k of [-1,1]) lantern(x+k*1.7,2.4,v+side*0.37,0)
      }
      for (const y of [3.2,6.2]) {
        for (let j=0;j<5;j++) box(tile,x,y+j*0.22,z,w+1.2-j*0.63,0.28,d+1-j*0.72)
        box(gold,x,y+1.15,z,w-1.2,0.16,0.24)
      }
    } else if (b.kind === 'screen') {
      box(wood,x,1.8,z,w,3.6,d)
      box(jade,x,1.86,z,w+0.04,2.6,d+0.04)
      box(tile,x,3.8,z,w+0.4,0.4,d+0.4)
      for (let i=-2;i<=2;i++) {
        const u=x+(w>d?i*1.1:0), v=z+(w<d?i*1.1:0)
        box(wood,u,1.8,v,w>d?0.15:w+0.1,3.6,w>d?d+0.1:0.15)
        if (!(i%2)) lantern(u,4.56,v,i+4)
      }
    } else if (b.kind === 'stall') {
      const paint = x < -6 ? 0xd73e54 : 0x148d91
      box(wood,x,1.5,z,w,3,d)
      for (const side of [-1,1]) {
        const v = z+side*d/2
        box(0xffc381,x,1.13,v,w,0.16,0.38)
        for (let j=-2;j<=2;j++) {
          cyl(tile,x+j,1.35,v,0.32,0.22,1.25)
          for (let k=0;k<3;k++)
            ball([0xffb840,0xff6350,0x92d76d][k],x+j+(k-1)*0.17,1.53,v,0.14)
        }
        for (const dx of [-1,1]) lantern(x+dx*(w/2-0.48),2.6,v+side*0.18,2)
      }
      for (let i=0; i<10; i++)
        box(i%2 ? cream : paint,x-w/2+(i+0.5)*w/10,3.31,z,w/10,0.52,d+0.95)
    } else {
      const hedge = x < -25
      box(hedge ? 0x11524f : 0xf4d3ac,x,1.85,z,w,3.7,d)
      box(hedge ? 0x33876c : tile,x,3.77,z,w+0.26,0.34,d+0.26)
      const n = Math.max(w,d)
      for (let i=0; i<n; i+=hedge ? 0.52 : 2) {
        const delta = i-n/2+0.25
        for (const side of [-1,1]) {
          const u = x+(w>d ? delta : side*w/2)
          const v = z+(w>d ? side*d/2 : delta)
          if (hedge) {
            const top = 4.4+0.5*Math.sin(i*3)
            cyl(i%2<1 ? 0x5eaf68 : 0x358662,u,top/2,v,0.18,top,0.86,6)
            cyl(0xa1c769,u,2.3,v,0.19,0.08)
          } else box(wood,u,1.8,v,0.25,3.6,0.25)
        }
      }
      if (hedge) lantern(x,4.62,z,1)
    }
  }
  for (const [ix, iz, r, height, kind] of festival) {
    const x = X(ix), z = Z(iz), w = r/20, h = height/20
    cyl(tile, x, 0.24, z, w, 0.48, 1, 16)
    if (kind === 'cherry') {
      cyl(0x54475d,x,1.12,z,w,2.24,0.97,12)
      cyl(0xebb78b,x,2.25,z,w+0.06,0.19)
      cyl(0x613349,x,3.48,z,0.42,2.65,0.64)
      for (let i=0; i<9; i++) {
        const a = i*2.4, u = x+Math.cos(a)*1.65, v = z+Math.sin(a)*1.65
        ball([0xe580ae,0xffb3ca,0xbd538b][i%3],u,5.2+Math.cos(i)*0.6,v,1.72,1.25,1.6)
        if (i%3===0) lantern(u,3.43,v,1)
      }
      ball(0xffb7d1,x,6.1,z,2,1.35,2)
    } else if (kind === 'rabbit') {
      cyl(jade,x,1,z,w,2)
      cyl(gold,x,1.98,z,w,0.24)
      ball(cream,x,3.25,z,1.55,1.73,1.54)
      ball(cream,x,5.35,z,2,1.76,1.9)
      for (const side of [-1,1]) {
        ball(cream,x,7.59,z+side,0.54,1.86,0.59).x = side*0.21
        ball(0xff9fa9,x-0.32,7.65,z+side,0.29,1.46,0.4).x = side*0.21
        ball(dark,x-1.85,5.48,z+side*0.62,0.16,0.26,0.17)
        ball(0xff8a99,x-1.67,5.02,z+side,0.14,0.17,0.28)
        ball(cream,x-1.16,3.53,z+side*1.02,0.58)
      }
      ball(wood,x-2,5.12,z,0.11,0.1,0.15)
      lights.ball(0xffc751,x-1.57,3.32,z,0.95)
    } else if (kind === 'bamboo') {
      cyl(0x0e6055, x, 1.42, z, w, 2.5)
      for (let i = 0; i < 12; i++) {
        const a = Math.PI*i/6, u = x+0.91*w*Math.sin(a), v = z+0.91*w*Math.cos(a)
        const top = 3.8 + Math.cos(i*4)*0.85
        cyl(i%2 ? 0x48a97c : 0x2c885f, u, top/2, v, 0.17, top, 0.8, 7)
        for (const y of [1, 2.3, 3]) cyl(0x9cc663, u, y, v, 0.18, 0.075)
        ball(0x299679, u, top, v, 0.68, 0.38, 0.68, 7)
      }
    } else if (kind === 'drum') {
      cyl(0xd44b39, x, h/2, z, w, h-0.2)
      for (const y of [0.35, h-0.32]) cyl(gold,x,y,z,w+0.04,0.2)
      cyl(cream, x, h-0.1, z, w, 0.2)
      for (let i=0; i<16; i++)
        ball(gold, x+w*Math.sin(i*Math.PI/8), h-0.66, z+w*Math.cos(i*Math.PI/8), 0.11)
    } else {
      const tower = kind === 'tower'
      for (let k=0; k < (tower ? 2 : 1); k++) {
        const y = k ? 4.1 : 0, width = w - k*1.2
        cyl(wood, x, y+1.7, z, width, 2.9, 1, 8)
        lights.cyl(tower ? 0xffb953 : 0xffdf99, x, y+1.85, z, width+0.02, 1.5, 1, 8)
        for (let i=0; i<8; i++) {
          const a = i*Math.PI/4, dx = Math.sin(a), dz = Math.cos(a)
          cyl(0xad343b, x+width*dx, y+1.7, z+width*dz, 0.145, 3.2)
          lantern(x+(width+0.38)*dx, y+2.64, z+(width+0.38)*dz, i+k)
        }
        cyl(jade, x, y+3.29, z, width+0.62, 0.25, 1, 8)
        cyl(tile, x, y+3.86, z, width+0.71, 1, 0.36, 8)
        cyl(gold, x, y+4.38, z, width*0.36, 0.12, 1, 8)
        ball(gold, x, y+4.6, z, 0.21)
      }
    }
  }
  for (const z of [-33,-19,-6,6,16,33]) {
    for (let i=-13; i<=13; i++) {
      const y = 6.3 + Math.cos(i*Math.PI/8)
      box(wood, i*2, y, z, 2.1, 0.06, 0.06).z = -0.19*Math.sin(i*Math.PI/8)
      lantern(i*2, y-0.46, z, i+16)
    }
  }
  const group = bake()
  const glow = lights.bake()
  glow.children[0].material = new T.MeshBasicMaterial({ vertexColors: true })
  glow.children[0].castShadow = false
  group.add(glow)
  const moon = new T.Mesh(new T.SphereGeometry(6, 32, 16),
    new T.MeshBasicMaterial({color: 0xffefbe, fog: false}))
  moon.position.set(-32, 21, -86)
  group.add(moon)
  const stars = []
  for (let i=0; i<480; i++) stars.push(88*Math.sin(i*2.4), 6+(i*37)%70, 88*Math.cos(i*2.4))
  const sky = new T.BufferGeometry()
  sky.setAttribute('position', new T.Float32BufferAttribute(stars, 3))
  group.add(new T.Points(sky, new T.PointsMaterial({color: 0xfff8dc, size: 0.4, fog: false})))
  return group
}

function candyIsland(scene, template) {
  const { box, cyl, ball, bake } = part(scene)
  const mint = 0x00d6ac, berry = 0xe94574, grape = 0x664889
  box(0x5acde5, 0, -0.7, 0, 240, 1, 240)
  for (const [n,s,l,r] of candyPlan.rows) {
    box(0xc28a52,(l+r)/2,-0.45,(n+s)/2,r-l,0.85,s-n)
    box(0xffe3aa,(l+r)/2,-0.1,(n+s)/2,r-l,0.2,s-n)
  }
  for (const side of [-1,1]) box(0xffb6af,side*42,0,0,5,0.018,72)
  fence(candyPlan,(x,z,w,d)=>box(grape,x,0.85,z,w,0.25,d),
    (x,z,i,across)=>ball(i%2 ? cream : berry,x,0,z,across?1:0.64,0.72,across?0.64:1))
  // Spiral candy paving marks the four districts without blocking a route.
  for (const [x,z,r,tint] of [[-51,-29,6,0xff8aa2],[52,29,6,0x79e7d4],
      [26,-29,6,0x79e7d4],[-28,30,5.8,0xff8aa2],[-42,0,5.4,0xff97b6],[42,0,5.4,0x7fe6ce]]) {
    cyl(cream,x,0.013,z,r,0.012,1,36)
    for (let i=0;i<48;i++) {
      const a=i*Math.PI/24, radius=r*(0.44+0.4*(i%8)/8)
      cyl(tint,x+radius*Math.sin(a),0.024,z+radius*Math.cos(a),r*0.16,0.012,1,10)
    }
  }
  for (let j=1;j<480;j++) {
    const x=62*Math.sin(j*21.43), z=35*Math.cos(j*9.83)
    if (!candyPlan.contains(x,z) || Math.abs(Math.abs(z)-18)<3 || Math.abs(Math.abs(x)-42)<3) continue
    box([0xffac62,0xff98af,0x85dace,cream][j%4],x,0.009,z,0.52,0.016,0.16).y=j*0.9
  }
  // High candy arches leave a clear passage between the four castle towers.
  for (const side of [-1,1]) {
    box(berry,0,6.45,side*8,14,1.1,1.8)
    for (let j=-5;j<=5;j++) box(j%2?cream:mint,j,7.18,side*8,0.76,0.6,1.8)
    for (const k of [-1,1]) for (let j=0;j<3;j++)
      box(cream,k*(5.6-j*0.6),4.9+j*0.4,side*8,1,0.44,1.8)
  }
  // The plaza joins both switch paths around the jail.
  cyl(0xffb6af, 0, 0, 0, 9, 0.03, 1, 48)
  cyl(cream, 0, 0, 0, 6, 0.04, 1, 48)
  for (const side of [-1,1])
    box(0xffb6af, side*8, 0, side*6, 13, 0.024, 5)
  const switches = []
  for (const [i, [px, py]] of pads.entries()) {
    const x = X(px), z = Z(py), r = padRadius / 20
    box(0xffb6af, 0, 0, z, gardenWidth, 0.038, 6)
    box(0xffb6af, x, 0, Math.sign(z)*(halfDepth+6)/2, 5, 0.018, halfDepth-6)
    const base = part(new T.Group())
    base.cyl(grape, 0, 0.06, 0, r+0.32, 0.12, 1, 40)
    base.cyl(cream, 0, 0.12, 0, r+0.19, 0.06, 1, 40)
    base.cyl(mint, 0, 0.15, 0, r, 0.1, 1, 40)
    for (const w of [0.8, 3.8]) base.box(cream, 0, 0.21, 0, w, 0.03, 4.6-w)
    const button = base.bake()
    button.children[0].castShadow = false
    button.position.set(x,0,z)
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 80
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#432459'
    ctx.beginPath()
    ctx.roundRect(0, 0, 256, 80, 32)
    ctx.fill()
    ctx.fillStyle = '#64ffde'
    ctx.font = 'bold 54px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('탈출 ' + 'AB'[i], 128, 59)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    const sign = new T.Sprite(new T.SpriteMaterial({ map }))
    sign.position.set(0, 4.3, 0)
    sign.scale.set(4, 1.25, 1)
    button.add(sign)
    switches.push(button)
  }
  for (const b of candyWalls) {
    const x = X(b.x), z = Z(b.y), w = b.w/10, d = b.d/10
    const frosting = x < 0 ? berry : 0x23b6bc
    if (b.kind === 'turret') {
      box(0xffa560,x,3.9,z,w,7.8,d,0.24)
      for (const y of [0.5,4,7.6]) box(cream,x,y,z,w+0.24,0.4,d+0.24,0.1)
      for (const k of [-1,1]) {
        box(grape,x,5.8,z+k*2,1.3,1.9,0.08,0.04)
        box(grape,x+k*2,5.8,z,0.08,1.9,1.3,0.04)
      }
      cyl(frosting,x,9.5,z,3.31,3.6,0.04,4).y=Math.PI/4
      ball(gold,x,11.44,z,0.42)
    } else if (b.kind === 'biscuit') {
      box(0x9b4b32,x,1.86,z,w,3.72,d,0.24)
      for(const k of [-1,1]) box(0xffb14a,x,1.86,z+k*(d/2-0.1),w,3.72,0.24,0.11)
      box(mint,x,3.8,z,w+0.12,0.36,d+0.12,0.14)
      for (let j=-1;j<=1;j++) ball(berry,x+j,4.1,z,0.38)
    } else if (b.kind === 'house') {
      box(0xb56432, x, 2.25, z, w, 4.5, d, 0.2)
      for (const side of [-1, 1]) {
        // Cookie gables and a pitched roof with scalloped icing.
        const v = z + side*d/2
        for (let i=0; i<12; i++)
          box(0xd78a48, x, 4.6+i*0.25, v-side*0.18, w*(12-i)/12, 0.27, 0.35)
        box(frosting, x+side*w/4, 6, z, Math.hypot(w/2,3)+0.62, 0.55, d+0.8, 0.15).z = -side*Math.atan(6/w)
        for (let i=-4; i<=4; i++)
          ball(cream,x+side*w/2,4.55,z+i,0.5,0.45,0.58)
        box(cream,x,1.66,v,2.55,3.32,0.18,0.09)
        box(grape,x,1.55,v+side*0.1,2.1,3.1,0.15,0.07)
        ball(gold,x+0.7,1.4,v+side*0.22,0.14)
        for (const dx of [-3.35,3.35]) {
          box(0xffdd75,x+dx,2.45,v,2,2,0.2,0.09)
          for (const a of [0.15,2.1])
            box(cream,x+dx,2.45,v+side*0.14,a,2.25-a,0.16)
        }
        ball(cream,x,5.43,v,0.72,0.72,0.18)
        ball(frosting,x,5.43,v+side*0.1,0.53,0.53,0.18)
        for (let i=-3; i<=3; i++)
          ball(i%2 ? gold : frosting,x+side*w/2,2.4,z+i,0.15,0.35,0.35)
      }
      box(cream,x,7.57,z,0.7,0.58,d+1,0.26)
      box(0x844055,x+2,7,z-2,1.25,2.4,1.35)
      box(cream,x+2,8.23,z-2,1.6,0.4,1.7,0.16)
    } else if (b.kind === 'gift') {
      box(frosting,x,1.9,z,w,3.8,d,0.25)
      box(frosting,x,3.94,z,w+0.22,0.63,d+0.22,0.15)
      box(gold,x,2.15,z,0.88,4.31,d+0.28)
      box(gold,x,2.15,z,w+0.28,4.33,0.88)
      for (const side of [-1,1]) {
        ball(gold,x+side*0.95,4.91,z,1.15,0.53,0.52).z = side*0.35
        ball(0xe97924,x+side*0.95,4.91,z,0.74,0.23,0.56).z = side*0.35
      }
      ball(gold,x,4.65,z,0.55)
    } else if (b.kind === 'chocolate') {
      box(0x62313a,x,1.9,z,w,3.8,d,0.14)
      const n = Math.round(w/2), m = Math.round(d/2)
      for (let i=0;i<n;i++) for (let j=0;j<m;j++)
        box(0x9b5350,x-w/2+(i+0.5)*w/n,3.94,z-d/2+(j+0.5)*d/m,w/n-0.07,0.6,d/m-0.07,0.18)
      box(0xb779e9,x,2.13,z,w>d ? 4 : w+0.16,4.32,d>w ? 4 : d+0.16)
      for (const side of [-1,1])
        box(gold,x+(w>d ? side*2 : 0),2.13,z+(w>d ? 0 : side*2),w>d ? 0.23 : w+0.22,4.38,d>w ? 0.23 : d+0.22)
    } else {
      for (let i=0; i<7; i++)
        box(i%2 ? cream : 0xe99b49,x,0.22+i*0.44,z,w,0.44,d,0.08)
      for (let i=0.4; i<w; i+=0.8) box(0xffcd73,x-w/2+i,3.1,z,0.09,0.07,d)
      for (let i=0.4; i<d; i+=0.8) box(0xffcd73,x,3.1,z-d/2+i,w,0.08,0.09)
    }
  }
  for (const [ix, iy, r, height] of island.slice(1)) {
    const x = X(ix), z = Z(iy), w = r / 20, h = height / 20
    const icing = [0xff7799, 0x79dbce, 0xbfa2fe, 0xffad42][Math.abs(x+z*3)%4]
    cyl(0xd58a52, x, h/2, z, w, h, 1, 24)
    for (const f of [0.2, 0.5, 0.82])
      cyl(cream, x, h*f, z, w+0.02, 0.18, 1, 24)
    cyl(icing, x, h-0.25, z, w+0.07, 0.52, 1, 24)
    for (let i = 0; i < 14; i++) {
      const a = i * Math.PI / 7
      ball(icing, x+w*Math.cos(a), h-0.44, z+w*Math.sin(a), 0.24, i%2 ? 0.25 : 0.52, 0.24)
    }
    ball(berry, x, h+0.28, z, 0.55)
    cyl(0x55994b, x+0.1, h+0.9, z, 0.055, 0.7).z = -0.38
  }
  const perFloor = 15
  cyl(grape, 0, 2.33, 0, 3.16, 0.18, 1, 32)
  cyl(gold, 0, 2.33, 0, 3.2, 0.07, 1, 32)
  for (const y of [0.23, 4.43]) {
    cyl(grape, 0, y, 0, 3.16, 0.48, 1, 32)
    cyl(gold, 0, y, 0, 3.2, 0.14, 1, 32)
  }
  for (let i = 0; i < perFloor; i++) {
    const a = (i + 0.5) * 2 * Math.PI / perFloor
    cyl(i%2 ? cream : berry, 3*Math.sin(a), 2.33, 3*Math.cos(a), 0.08, 4)
  }
  cyl(berry, 0, 4.87, 0, 3.15, 0.54, 0.74, 32)
  // A golden key above the roof is visible over the cake walls.
  const keyRings = []
  for (const angle of [0, Math.PI/2]) {
    const ring = new T.Mesh(new T.TorusGeometry(0.68, 0.2, 8, 24), new T.MeshStandardMaterial({color:gold}))
    ring.position.y = 7.15
    ring.rotation.y = angle
    // Added below after the static island is baked.
    keyRings.push(ring)
  }
  cyl(gold, 0, 5.8, 0, 0.18, 1.5)
  box(gold, 0.32, 5.45, 0, 0.89, 0.32, 0.32)
  const group = bake()
  group.add(...keyRings, ...switches)
  group.userData.placePads = positions => {
    positions.forEach(([x,y],i) => switches[i].position.set(X(x),0,Z(y)))
  }
  // Share geometry across seats so a full classroom costs one draw per body part.
  const seats = Array.from({ length: perFloor * 2 }, (_, i) => {
    const seat = new T.Object3D()
    const angle = (i * 7 % perFloor) * 2 * Math.PI / perFloor
    seat.position.set(2.42 * Math.sin(angle), i < perFloor ? 0.48 : 2.43, 2.42 * Math.cos(angle))
    seat.rotation.y = angle
    seat.scale.setScalar(0.52)
    seat.updateMatrix()
    return seat.matrix
  })
  const parts = []
  template.updateMatrixWorld(true)
  template.children[1].traverse((part) => {
    if (!part.isMesh) return
    const batch = new T.InstancedMesh(part.geometry, part.material, seats.length)
    const matrix = new T.Matrix4()
    seats.forEach((seat, i) => batch.setMatrixAt(i, matrix.multiplyMatrices(seat, part.matrixWorld)))
    batch.computeBoundingSphere()
    batch.count = 0
    parts.push(batch)
    group.add(batch)
  })
  group.userData.showCaptives = (count) => {
    for (const part of parts) part.count = Math.min(count, seats.length)
  }
  return group
}

function town(scene) {
  const p = part(scene),
    { box, ball, cyl } = p
  let seed = 5
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  box(0x9bcf67, 0, -0.23, 0, 120, 0.4, 120)
  for (const [n,s,l,r] of townPlan.rows) box(0xd9b593,(l+r)/2,-0.11,(n+s)/2,r-l,0.18,s-n)
  fence(townPlan,(x,z,w,d)=>box(cream,x,0.75,z,w,0.2,d),
    (x,z)=>{cyl(0x9c5d42,x,0.58,z,0.13,1.16); ball(gold,x,1.2,z,0.17)})
  for (const b of townWalls) {
    const x=X(b.x),z=Z(b.y),color=x>0?0xf06453:0x00ad98
    box(0xffdc8d,x,1.85,z,5,3.7,4)
    for (const k of [-1,1]) {
      box(dark,x,1.9,z+k*2,4,1.5,0.1)
      box(color,x,1.18,z+k*2,4.5,0.24,0.5)
      box(color,x+k*1.25,4.35,z,3.35,0.35,4.5).z=-k*0.59
      for(let j=-3;j<=3;j++) box(j%2 ? cream:color,x+j*0.66,3,z+k*2,0.66,0.4,1)
    }
  }
  for (let i = -17; i < 17; i++)
    for (let j = -10; j < 10; j++) {
      if (!townPlan.contains(2*i+1,2*j+1)) continue
      box(
        Math.abs(i + 0.5) > 10
          ? i < 0
            ? 0xc4e9cf
            : 0xf9cdab
          : Math.abs(j + 0.5) > 6
            ? 0xbde4f2
            : [0xffe5be, 0xffebce, 0xffe7c3, 0xfde1bb][Math.floor(rnd() * 4)],
        2 * i + 1,
        -0.061,
        2 * j + 1,
        1.978,
        0.12,
        1.978,
      )
    }
  const palette = [0xf0614c, 0x3cbdb1, 0xffac32, 0x527fd6, 0xfa708a]
  for (const [ix, iz, r] of zones) {
    const x = X(ix),
      z = Z(iz),
      size = r / 20
    cyl(0xb07761, x, 0.26, z, size, 0.55, 1, 24)
    cyl(cream, x, 0.51, z, size + 0.08, 0.21, 1, 24)
    if (r >= 40 && ix !== 400) {
      const paint = x < 0 ? 0x17a898 : 0xff7642
      cyl(paint, x, 1.76, z, size, 2.4, 1, 16)
      cyl(cream, x, 2.65, z, size + 0.03, 0.19)
      cyl(gold, x, 3.02, z, size + 0.1, 0.19)
      for (let i = 0; i < 8; i++)
        ball(
          cream,
          x + size * Math.sin(i * 0.785),
          1.7,
          z + size * Math.cos(i * 0.785),
          0.21,
        )
    } else if (ix === 400) {
      cyl(0x39caff, x, 0.636, z, 2.27, 0.1, 1, 36)
      cyl(cream, x, 1, z, 0.62, 1.5, 0.65)
      cyl(0xffb731, x, 1.58, z, 0.53, 0.3, 2.4)
      cyl(0x36dbf7, x, 1.75, z, 1.2, 0.12)
      cyl(0x64dafa, x, 2.14, z, 0.21, 0.78, 0.8)
      ball(gold, x, 2.68, z, 0.52)
      for (let i = 0; i < 12; i++)
        for (let j = 0; j < 8; j++) {
          let a = (i * Math.PI) / 6,
            l = 1.16 + j * 0.117
          ball(
            0x69efff,
            x + Math.cos(a) * l,
            1.76 + 0.22 * j - 0.052 * j * j,
            z + Math.sin(a) * l,
            0.066,
            0.101,
            0.069,
            6,
          )
        }
    } else {
      cyl(0x4ea249, x, 0.73, z, 1.58, 0.4)
      for (let i = 0; i < 16; i++) {
        let a = i * 2.4,
          dx = x + Math.cos(a) * Math.sqrt(i) * 0.3,
          dz = z + Math.sin(a) * Math.sqrt(i) * 0.3
        ball(i % 2 ? 0x85cf40 : 0x52b749, dx, 1, dz, 0.47, 0.39, 0.45, 7)
        ball(i % 3 ? 0xff8260 : cream, dx, 1.38, dz, 0.148, 0.17, 0.15, 7)
      }
    }
  }
  function tree(p, x, z, h) {
    p.cyl(0x94524a, x, h * 0.31, z, 0.22, h * 0.62)
    for (let i = 0; i < 3; i++)
      p.cyl(
        [0x208772, 0x4ab570, 0x89ce52][i],
        x,
        h * (0.51 + i * 0.2),
        z,
        h * (0.32 - i * 0.055),
        h * 0.52,
        0.035,
        9,
      )
  }
  for (let side = 0; side < 4; side++) {
    const q = part(scene)
    q.g.rotation.y = (side * Math.PI) / 2
    const width = side % 2 ? 21 : 34,
      edge = side % 2 ? 34 : 20
    for (let x=-width;x<=width;x+=3)
      tree(q,x,-edge-7.8-rnd(),2+rnd()*3)
    for (let i = -5; i <= 5; i++) {
      const x = i * 6.3,
        z = -edge - 11 - rnd() * 3,
        height = 4 + rnd() * 4,
        roof = palette[(i + 5 + side) % 5]
      q.box(
        [0xffd599, 0xfff2d4, 0xffb7a2][(i + 5) % 3],
        x,
        height / 2,
        z,
        5.9,
        height,
        5.4,
      )
      q.box(cream, x, height - 0.23, z, 6.17, 0.34, 5.7)
      q.cyl(roof, x, height + 1.2, z, 4.53, 2.7, 0.13, 4).y = Math.PI / 4
      for (let j of [-1, 0, 1]) {
        q.box(cream, x + j * 1.63, height - 1.68, z + 2.75, 1.24, 1.83, 0.22)
        q.box(0x3b7091, x + j * 1.63, height - 1.68, z + 2.88, 0.975, 1.5, 0.1)
        q.box(cream, x + j * 1.63, height - 1.68, z + 2.951, 0.08, 1.5, 0.1)
      }
      for (let j = -4; j <= 4; j++) {
        q.box(
          j % 2 ? cream : roof,
          x + j * 0.64,
          2.71,
          z + 3.21,
          0.64,
          0.13,
          1.47,
        ).x = 0.28
        q.box(
          j % 2 ? cream : roof,
          x + j * 0.64,
          2.33,
          z + 3.92,
          0.64,
          0.49,
          0.12,
        )
      }
      q.box(0x654351, x, 1.2, z + 2.73, 1.57, 2.4, 0.15)
    }
    for (let i = -1; i <= 1; i += 2) {
      let x = i * (width - 4),
        z = -edge - 7.4
      q.cyl(0x334964, x, 2.4, z, 0.082, 4.8)
      q.cyl(0x334964, x, 0.42, z, 0.209, 0.84, 0.67)
      q.ball(0xfffcbe, x, 4.91, z, 0.37)
      q.cyl(0x334964, x, 5.28, z, 0.45, 0.45, 0.05)
    }
    for (let j = 0; j < 31; j++) {
      const f = j / 30,
        x = (2 * f - 1) * (width - 4),
        y = 4.6 - 1.46 * Math.sin(Math.PI * f)
      q.box(
        0x664446,
        x,
        y,
        -edge - 7.4,
        (width - 4) / 15 + 0.05,
        0.033,
        0.036,
      ).z = -0.16 * Math.cos(Math.PI * f)
      if (j % 2)
        q.cyl(
          palette[(j + side) % 5],
          x,
          y - 0.37,
          -edge - 7.4,
          0.014,
          0.68,
          29,
          4,
        ).y = 0.78
    }
    q.bake()
  }
  // A bell tower is a landmark for finding north.
  const tx = 6,
    tz = -30
  box(0xffce7a, tx, 5.4, tz, 4, 10.8, 4)
  for (const y of [7.1, 10.6]) box(cream, tx, y, tz, 4.46, 0.42, 4.46)
  cyl(0x218caa, tx, 12.88, tz, 3.38, 4.25, 0.08, 4).y = 0.785
  ball(gold, tx, 15.2, tz, 0.35)
  cyl(dark, tx, 8.87, tz + 2.12, 1.44, 0.26, 1, 32).x = Math.PI / 2
  cyl(cream, tx, 8.87, tz + 2.27, 1.27, 0.14, 1, 32).x = Math.PI / 2
  box(dark, tx - 0.21, 9.12, tz + 2.37, 0.126, 0.74, 0.08).z = 0.69
  box(dark, tx + 0.39, 9.17, tz + 2.37, 0.126, 1.1, 0.08).z = -0.95
  for (let j = 0; j < 42; j++) {
    const a = j * 2.4,
      x = Math.sin(a) * 48,
      z = Math.cos(a) * 48,
      h = 6 + rnd() * 10
    cyl(0x7ed8b5, x, 0, z, 13, h * 2, 0.06, 8)
    if (j % 3 === 0)
      for (let k = 0; k < 4; k++)
        ball(0xffffff, x + k * 2, h + 3 + Math.sin(k) * 1.8, z, 3, 2.4, 3, 8)
  }
  for (const [x, y, z] of [
    [-9, 8, -15],
    [13, 12, -18],
    [-17, 12, 9],
  ]) {
    ball(red, x, y, z, 1.27, 1.68, 1.27, 16)
    for (let j = 0; j < 6; j++)
      ball(
        j % 2 ? gold : cream,
        x + 0.53 * Math.sin(j * 1.047),
        y,
        z + 0.53 * Math.cos(j * 1.047),
        0.828,
        1.64,
        0.828,
        12,
      )
    cyl(0x9c5d42, x, y - 2, z, 0.4, 0.59, 1.18)
  }
  p.bake()
}
// Soft furnishings sit below contact shadows. Only the existing walls support
// the panelling and wall art, keeping paths and scan sightlines unchanged.
function dressShowroom({box,ball,cyl}) {
  const timber = 0x995831, linen = 0xffedc3
  const palette = {
    reading:0x217a77, study:0x6481a0, lounge:0x389796, garden:0x85b767,
    travel:0x3f6f9a, play:0xeb9056, nursery:0xf38c87, cinema:0x675480,
    home:0xb36d48, bath:0x46a6b5, cafe:0xdda456, music:0x37558b,
  }
  for (const [x,z,turn,theme] of furnitureSites) {
    const floor=elevation(x), tint=palette[theme]
    if (['garden','cafe','play','lounge'].includes(theme)) {
      for (const [i,r] of [3.62,3.43,3.31].entries())
        cyl(i===1 ? linen : tint,x,floor+0.003+i*0.004,z,r,0.005,1,40)
      for (let k=0;k<20;k++) {
        const a=k*Math.PI/10
        box(linen,x+3.05*Math.sin(a),floor+0.016,z+3.05*Math.cos(a),0.17,0.004,0.17).y=a+0.785
      }
    } else if (theme!=='travel' && theme!=='bath') {
      const w=turn%2 ? 6.6 : 7.25, d=turn%2 ? 7.25 : 6.6
      box(tint,x,floor+0.005,z,w,0.01,d)
      for (const side of [-1,1]) {
        for (const inset of [0.2,0.38]) {
          box(linen,x+side*(w/2-inset),floor+0.013,z,0.065,0.004,d-0.3)
          box(linen,x,floor+0.013,z+side*(d/2-inset),w-0.3,0.004,0.065)
        }
        for(let k=-8;k<=8;k++)
          box(linen,x+k*0.36,floor+0.004,z+side*(d/2+0.09),0.13,0.007,0.19)
      }
    }
    if (['reading','lounge','cafe','music','home'].includes(theme)) {
      const low=floor+5.85
      cyl(dark,x,(low+13)/2,z,0.034,13-low)
      cyl(tint,x,low+0.3,z,0.96,0.7,0.37,18)
      cyl(linen,x,low-0.06,z,0.97,0.08)
      ball(0xffdc87,x,low-0.1,z,0.38,0.24,0.38)
    }
  }
  // A different shopfront colour, framed landscape and stocked shelves in each bay.
  for (const {left,right,side,paint} of halls) {
    const width=right-left, mid=(left+right)/2, base=elevation(mid)
    const back=side*39.5
    box(paint,mid,base+3.48,back,width,6.96,0.12)
    box(timber,mid,base+1.02,back-side*0.09,width,2.04,0.12)
    for(let k=0.6;k<width;k+=1.2)
      box(0xc28351,left+k,base+1.04,back-side*0.16,0.1,2.08,0.08)
    for(const y of [0.24,2.06,6.88])
      box(linen,mid,base+y,back-side*0.18,width,0.14,0.2)
    const bays=Math.floor(width/7)
    for(let i=0;i<bays;i++) {
      const x=left+(i+0.5)*width/bays
      const y=base+4.33
      if (i%2===0) {
        box(timber,x,y,back-side*0.15,5.7,3.62,0.2)
        box(linen,x,y,back-side*0.26,5.48,3.41,0.05)
        box(0x9ce1ed,x,y,back-side*0.3,5.16,3.1,0.05)
        cyl(0xffdf6a,x+side*1.32,y+0.62,back-side*0.35,0.56,0.04,1,24).x=Math.PI/2
        for (const k of [-1,0,1])
          ball(k ? 0x519892 : 0x82bd86,x+k*1.25,y-0.92,back-side*(k ? 0.4 : 0.46),1.26,k ? 0.66 : 1.12,0.052,16)
      } else {
        for (let j=0;j<3;j++) {
          const shelf=y-1.54+j*1.17
          box(timber,x,shelf,back-side*0.23,5.8,0.12,0.48)
          for (let k=0;k<7;k++) {
            const h=0.53+((k*3+j)%5)*0.093, u=x+(k-3)*0.76
            box([0xe88857,0xfbc566,0x69b4af,linen,0xec9390][(k+i+j)%5],u,
              shelf+0.06+h/2,back-side*0.25,0.68,h,0.34)
            box(linen,u,shelf+0.36,back-side*0.43,0.36,0.14,0.02)
          }
        }
      }
    }
  }
}
function museum(scene, showroom = false) {
  const p = part(scene),
    { box, cyl, ball } = p
  const navy = 0x253454,
    brass = 0xe19a42,
    milk = 0xfff6dd
  function sign(text, x, y, z, w, h, rot = 0, parent = p.g) {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const c = canvas.getContext('2d')
    c.fillStyle = '#fff7dd'
    c.font = 'bold 80px sans-serif'
    c.textAlign = 'center'
    c.fillText(text, 256, 94, 488)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    const obj = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map, transparent: true }),
    )
    obj.position.set(x, y, z)
    obj.rotation.y = rot
    parent.add(obj)
  }
  for (let x = 1 - halfWidth; x < halfWidth; x += 2)
    for (let z = 1 - halfDepth; z < halfDepth; z += 2) {
      if (x > -32 && x < -20) continue
      const aisle = Math.abs(z) < 12 && x < 33
      const color = x < -32 ? 0xdba671 : aisle ? 0xffefd8 : 0xe7e2d4
      if (showroom && !aisle) {
        const planks = x < -32 ? [0xcd9058,0xd89c66,0xdca36e] :
          z<0 ? [0xe1b887,0xdcae7b,0xe6bc91] : [0xe6be92,0xeac99e,0xe4b888]
        for(const k of [-1,1])
          box(planks[Math.abs(11*x+7*z+k)%3],x,elevation(x)-0.08,z+k*0.5,1.995,0.16,0.99)
      } else box(showroom ? 0xc5dcd5 : color, x, elevation(x)-0.08, z, 1.989,0.16,1.989)
    }
  if (showroom) dressShowroom(p)
  // A continuous sloping surface with transverse treads.
  for (const s of [-1, 1]) {
    const z = s * 10
    box(navy, -26, 1.88, z, 12.75, 0.19, 8.1).z = -Math.atan(1 / 3)
    for (let j = 0; j < 30; j++) {
      const x = -31.8 + j * 0.4
      box(0xa8b5c5, x, elevation(x) - 0.044, z, 0.406, 0.084, 7.99).z =
        -Math.atan(1 / 3)
    }
    for (const k of [-1, 1])
      box(0xffc339, -26, 2.01, z + k * 3.55, 12.67, 0.04, 0.22).z = -Math.atan(
        1 / 3,
      )
    box(navy, -25, 7.2, z, 0.35, 1.7, 8)
    sign('2F  ↑  정원', -24.8, 7.2, z, 6, 1.45, Math.PI / 2)
    sign('1F  ↓  광장', -25.2, 7.2, z, 6, 1.45, -Math.PI / 2)
  }
  box(0xeee0c8, 0, 13.2, 0, 2 * halfWidth + 1, 0.4, 2 * halfDepth + 1)
  for (let x = 4 - halfWidth; x < halfWidth; x += 8) {
    box(0xb4aa9c, x, 12.7, 0, 0.32, 0.66, 2 * halfDepth)
    for (let z = 5-halfDepth; z < halfDepth; z += 10) box(0xfffefe, x, 12.6, z, 4, 0.45, 1.4)
  }
  // Skylight over the main concourse
  box(0x85d8fc, 5, 12.15, 0, 48, 0.35, 23)
  for (let x = -19; x <= 29; x += 4) box(milk, x, 11.8, 0, 0.24, 0.55, 23)
  for (let z = -11; z <= 11; z += 5.5) box(milk, 5, 11.8, z, 48, 0.65, 0.25)
  for (const b of walls) {
    const x = X(b.x),
      z = Z(b.y),
      w = b.w / 10,
      d = b.d / 10,
      base = elevation(x),
      color = b.paint
    if (b.kind === 'wall' || b.kind === 'ramp' || b.kind === 'front') {
      box(milk, x, 6.45, z, w, 13, d)
      box(navy, x, base + 0.25, z, w + 0.07, 0.5, d + 0.07)
      box(brass, x, base + 1, z, w + 0.09, 0.12, d + 0.09)
      if (b.kind === 'front') {
        box(0x315371, x, base + 2.48, z, w + 0.05, 3.8, d + 0.06)
        for (let j = 0.35; j < w; j += 1.8)
          box(brass, x - w / 2 + j, base + 2.5, z, 0.1, 4, 1.19)
        box(color, x, base + 4.86, z, w + 0.07, 0.84, 1.4)
      } else if (b.kind === 'ramp') {
        box(0x337881, x, 3.7, z, w + 0.06, 6.6, d + 0.06)
        box(brass, x, 7, z, w + 0.11, 0.22, d + 0.11)
      } else box(color, x, base + 6, z, w + 0.04, 0.42, d + 0.04)
      continue
    }
    if (b.kind === 'pier') {
      box(milk, x, 6.5, z, w, 13, d)
      for (let j = 0; j < 10; j++)
        box(
          j === 9 ? brass : 0x9f6951,
          x,
          base + 0.11 + j * 0.22,
          z,
          2,
          0.188,
          2,
        )
      box(navy, x, 10, z, 2.6, 0.6, 2.6)
      continue
    }
    if (b.kind === 'tree') {
      cyl(0x956551, x, base + 0.65, z, 2, 1.3, 0.86)
      cyl(0x754939, x, base + 2, z, 0.44, 3)
      ball(0x299973, x, base + 3.6, z, 2, 1.95, 2, 12)
      ball(0x74c952, x - 0.7, base + 4.6, z, 1.34)
      for (let j = 0; j < 8; j++)
        ball(
          0x50b557,
          x + Math.cos(j) * 1.14,
          base + 1.67,
          z + Math.sin(j) * 1.14,
          0.83,
        )
      continue
    }
    if (b.kind === 'clock') {
      cyl(navy, x, 0.5, z, 2.5, 1, 1, 32)
      cyl(brass, x, 1, z, 2.45, 0.18)
      box(0x166977, x, 4.2, z, 3.65, 7, 3.65)
      for (const y of [1.4, 4.35, 7.8]) box(brass, x, y, z, 4.12, 0.25, 4.12)
      cyl(navy, x, 8.88, z, 3.3, 2, 0.02, 4).y = Math.PI / 4
      ball(brass, x, 10, z, 0.38)
      for (let i = 0; i < 4; i++) {
        const f = part(p.g)
        f.g.rotation.y = (i * Math.PI) / 2
        f.cyl(brass, 0, 6, 1.87, 1.54, 0.18, 1, 32).x = Math.PI / 2
        f.cyl(milk, 0, 6, 1.98, 1.37, 0.12, 1, 32).x = Math.PI / 2
        f.box(navy, 0.41, 6.28, 2.08, 0.12, 1.13, 0.08).z = -1
        f.box(navy, -0.24, 6.25, 2.08, 0.14, 0.81, 0.08).z = 0.78
        for (let j = 0; j < 12; j++)
          f.ball(
            navy,
            1.18 * Math.sin((j * Math.PI) / 6),
            6 + 1.18 * Math.cos((j * Math.PI) / 6),
            2.07,
            0.075,
          )
        f.bake()
      }
      continue
    }
    const tall = b.kind === 'stall'
    box(color, x, base + 1.85, z, w, 3.7, d)
    box(navy, x, base + 0.27, z, w + 0.08, 0.54, d + 0.08)
    box(brass, x, base + 3.77, z, w + 0.15, 0.2, d + 0.15)
    if (tall) {
      for (let j = 0; j < 10; j++)
        box(
          j % 2 ? milk : color,
          x + w * ((j + 0.5) / 10 - 0.5),
          base + 4,
          z,
          w / 10,
          0.54,
          d + 1,
        )
    }
    for (const s of [-1, 1]) {
      const side = z + s * (d / 2 + 0.06)
      if (tall) {
        box(navy, x, base + 2.1, side, w * 0.9, 2, 0.14)
        sign(
          showroom ? x < -32 ? '가든 카페' : z > 15 ? '리빙' : '안내' : 'CAFE',
          x,
          base + 2.2,
          side + s * 0.09,
          w * 0.65,
          1.45,
          s === 1 ? 0 : Math.PI,
        )
      } else {
        for (let j = 0; j < 3; j++) {
          box(0xe7ad6e, x, base + 0.7 + j, side, w, 0.1, 0.28)
          for (let k = 0; k < w - 1; k++)
            box(
              [color, 0xfab743, 0x29bdce, 0xff785f, milk][(j + k) % 5],
              x - w / 2 + 0.85 + k,
              base + 1.19 + j,
              side,
              0.76,
              0.8,
              0.24,
            )
        }
      }
    }
  }
  // Door headers are above the walking surface, so the camera can pass through them.
  const headers = []
  for (const h of halls) {
    const { x, side: s, paint } = h,
      z = s * h.depth,
      y = elevation(x)
    for (const k of [-1, 1]) box(paint, x + k * 4, y + 2.5, z, 0.36, 5, 1.6)
    const header = part(p.g)
    header.box(paint, x, y + 5, z, 9.5, 1.8, 1.71)
    sign(showroom ? showroomNames[halls.indexOf(h)] : h.name, x, y + 5, z - s * 0.88, 6, 1.63, s > 0 ? Math.PI : 0, header.g)
    box(paint, x, y + 0.018, z, 7.8, 0.03, 4)
    header.box(milk, x, y + 7, z, 10, 0.35, 3)
    header.bake()
    headers.push({ x, y, z, group: header.g })
  }
  for (const s of [-1, 1]) {
    if (showroom) continue
    box(brass, 5, 0.012, 9 * s, 47, 0.02, 0.21)
    box(0x138f96, 5, 0.015, 9.32 * s, 47, 0.025, 0.38)
  }
  p.g.userData.headers = headers
  p.bake()
  return p.g
}
export function createWorld(canvas, send, sensitivity) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true })
  if (!gl) throw Error('WebGL2 unavailable')
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const software =
    ext &&
    /SwiftShader|llvmpipe/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = software ? T.BasicShadowMap : T.PCFSoftShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.08, 150)
  scene.fog = new T.FogExp2(0xbceaff, 0.024)
  scene.add(new T.HemisphereLight(0xfffaff, 0xffdfec, 1.63))
  const sun = new T.DirectionalLight(0xfff6df, 2.15)
  sun.position.set(-16, 26, 13)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -27,
    right: 27,
    top: 20,
    bottom: -20,
    near: 0.5,
    far: 75,
  })
  sun.shadow.mapSize.setScalar(software ? 768 : 1536)
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.025
  scene.add(sun)
  const plaza = new T.Group()
  scene.add(plaza)
  town(plaza)
  let building, mall, showroom, station, candy, garden, furnishings
  // The town and plaza cast static shadows. Characters use contact shadows.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const detective = robot(true),
    bot = robot(false),
    models = new Map()
  lite = true
  const pawn = robot(false)
  lite = false
  const badge = new T.Mesh(
    new T.OctahedronGeometry(0.22),
    new T.MeshBasicMaterial({ color: 0x00efca }),
  )
  badge.scale.y = 1.45
  badge.position.y = 3.65
  function model(id) {
    if (!models.has(id)) {
      const obj = (id < 0 ? detective : active ? pawn : bot).clone()
      obj.traverse((o) => (o.castShadow = false))
      scene.add(obj)
      obj.visible = false
      models.set(id, obj)
    }
    return models.get(id)
  }
  const root = new T.Group()
  scene.add(root)
  const item = part(root)
  item.cyl(0xff731f, 0, 0, 0, 0.032, 0.79, 8, 9)
  for (const i of [-1, 0, 1])
    item.ball(0x53cb46, i * 0.12, 0.53, 0, 0.096, 0.236, 0.116).z = -i * 0.55
  item.bake()
  // Capture the lens position once so turning after a scan cannot bend its path.
  const origin = new T.Vector3(), impact = new T.Vector3()
  const pulse = new T.Mesh(
    new T.RingGeometry(0.87, 1, 48),
    new T.MeshBasicMaterial({
      color: 0x78ffff, side: T.DoubleSide, transparent: true, depthWrite: false,
    }),
  )
  scene.add(pulse)
  const particles = Array.from({ length: 8 }, (_, i) => {
    const o = new T.Mesh(
      geom('pop', () => new T.OctahedronGeometry(0.085)),
      new T.MeshBasicMaterial({ color: i % 2 ? 0xffeb86 : 0x6affea }),
    )
    scene.add(o)
    return o
  })
  let active = null,
    data = null,
    yaw = 0,
    pitch = 0.41,
    prevTime = 0,
    lastInput = 0,
    burst,
    burstStart = 0
  const keys = new Set(),
    ray = new T.Raycaster(),
    ground = new T.Plane(new T.Vector3(0, 1, 0), 0)
  let drag,
    stick = [0, 0],
    touchId,
    wasMoving = false
  let reels
  let zoom = false
  function toggleZoom() {
    zoom = !zoom
    const btn = document.querySelector('#zoom')
    btn.textContent = zoom ? '축소' : '확대'
    btn.setAttribute('aria-pressed', String(zoom))
  }
  let holding = null,
    lastShot = -Infinity
  function fire() {
    const now = performance.now()
    if (active?.role !== 'find' || !data || data.cooldown) return
    if (now - lastShot < (data.rapid ? rapidIntervalMs + 15 : 150)) return
    lastShot = now
    send('scan', { yaw, pitch })
  }
  const mouseLocked = () => document.pointerLockElement === canvas
  let lockFailed = false
  const canLock = () => !!canvas.requestPointerLock && !lockFailed
  document.addEventListener('pointerlockerror', () => {
    lockFailed = true
  })
  function releaseMouse() {
    if (mouseLocked()) document.exitPointerLock()
  }
  const sprintInputs = new Set()
  function sprint(source, pressed) {
    const wasRunning = sprintInputs.size > 0
    if (pressed) sprintInputs.add(source)
    else sprintInputs.delete(source)
    if (wasRunning !== (sprintInputs.size > 0)) send(wasRunning ? 'walk' : 'run')
  }
  function stopHolds() {
    if (wasMoving) send('halt')
    wasMoving = false
    releasePerform()
    if (sprintInputs.size) send('walk')
    sprintInputs.clear()
  }
  let performingWith = null
  function startPerform(source) {
    const button = document.querySelector('#perform')
    if (data?.size || !button || button.disabled || performingWith !== null) return
    performingWith = source
    send('perform')
  }
  function releasePerform(source = performingWith) {
    if (performingWith === null || source !== performingWith) return
    performingWith = null
    send('release')
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopHolds()
  })
  const flight = new T.Vector3()
  let subject = null
  let orbitDistance
  function spectate(id, rise = 0) {
    if (!data?.ghost) return
    if (subject !== null && id === null) flight.copy(camera.position)
    orbitDistance = undefined
    subject = id
    flight.y += rise
    const name = data.ghost.find(([key]) => key === id)?.[1]
    document.querySelector('#ghostName').textContent = id === null
      ? '자유 비행' : (id < 0 ? '탐정 · ' : '') + name
    if (id !== null) pitch = T.MathUtils.clamp(pitch, 0.12, 0.7)
  }
  function cycleSubject(step) {
    const list = data.ghost
    if (!list.length) return
    const i = list.findIndex(([id]) => id === subject)
    const next = i < 0 ? (step > 0 ? 0 : list.length - 1) : (i + step + list.length) % list.length
    spectate(list[next][0])
  }
  function setRound(state) {
    subject = null
    stopHolds()
    stick = [0, 0]
    releaseMouse()
    holding = null
    lastShot = -Infinity
    zoom = false
    if (state && state.role !== 'find') {
      document.querySelector('#ghostNext').onclick = () => cycleSubject(1)
      document.querySelector('#ghostPrev').onclick = () => cycleSubject(-1)
      document.querySelector('#ghostFree').onclick = () => spectate(null)
      document.querySelector('#ghostUp').onclick = () => spectate(null, 1.5)
      document.querySelector('#ghostDown').onclick = () => spectate(null, -1.5)
    }
    if (state?.role === 'hide') {
      const button = document.querySelector('#perform')
      if (button) {
        button.onpointerdown = (e) => {
          if (e.button !== 0) return
          button.setPointerCapture(e.pointerId)
          startPerform(e.pointerId)
        }
        button.onpointerup = button.onpointercancel = button.onlostpointercapture =
          (e) => releasePerform(e.pointerId)
        button.oncontextmenu = (e) => e.preventDefault()
      }
      reels ??= createReels(bot)
      reels.attach(document.querySelector('#reels'))
    }
    const runButton = document.querySelector('#run')
    if (runButton) {
      runButton.onpointerdown = (e) => {
        if (e.button !== 0) return
        runButton.setPointerCapture(e.pointerId)
        sprint(e.pointerId, true)
      }
      runButton.onpointerup = runButton.onpointercancel = runButton.onlostpointercapture =
        (e) => sprint(e.pointerId, false)
      runButton.oncontextmenu = (e) => e.preventDefault()
    }
    const fireButton = document.querySelector('#fire')
    if (fireButton) {
      // Some touch browsers also synthesize a mouse click after pointerup.
      let touchPress = false
      fireButton.onclick = (e) => {
        if (!touchPress || e.detail === 0) fire()
      }
      // Touch can aim and release on the scan button with one thumb.
      fireButton.onpointerdown = (e) => {
        touchPress = e.pointerType === 'touch'
        if (touchPress) beginDrag(e)
        if (data?.rapid && holding === null) {
          holding = e.pointerId
          fireButton.setPointerCapture(e.pointerId)
          fire()
        }
      }
      fireButton.onpointermove = aim
      fireButton.onpointerup = (e) => {
        if (holding === e.pointerId) holding = null
        if (drag?.id !== e.pointerId) return
        drag = null
        fire()
      }
      fireButton.onlostpointercapture = cancelDrag
      fireButton.onpointercancel = cancelDrag
      fireButton.oncontextmenu = (e) => e.preventDefault()
      document.querySelector('#zoom').onclick = toggleZoom
    }
    data = null
    active = state
    if (furnishings) {
      scene.remove(furnishings)
      for (const mesh of furnishings.children) mesh.dispose()
      furnishings = null
    }
    if (state?.furniture?.length) {
      furnishings = furnishedRoom(state)
      scene.add(furnishings)
    }
    lastWidth = undefined
    const indoor = !!state?.indoor
    const orbital = !!state?.station
    if (building) building.visible = false
    if (indoor && !orbital) {
      if (state.mode === 'props') building = showroom ??= museum(scene, true)
      else building = mall ??= museum(scene)
      building.visible = true
    }
    if (orbital && !station) station = spaceport(scene, part)
    if (station) station.visible = orbital
    const night = !!state?.festival
    if (night && !garden) garden = lanternGarden(scene)
    if (garden) garden.visible = night
    scene.background = night ? new T.Color(0x191947) : orbital ? new T.Color(0x111639) : null
    scene.fog.color.set(night ? 0x383364 : orbital ? 0x454478 : 0xbceaff)
    const rescue = state?.mode === 'rescue'
    if (rescue && !candy) candy = candyIsland(scene, pawn)
    if (candy) candy.visible = rescue
    plaza.visible = !indoor && !rescue && !night
    scene.fog.density = night ? 0.018 : indoor ? 0.012 : rescue ? 0.015 : 0.024
    sun.castShadow = !indoor
    renderer.shadowMap.needsUpdate = true
    wasMoving = false
    keys.clear()
    drag = null
    lockFailed = false
    stick = [0, 0]
    touchId = null
    burst = null
    pitch = state?.role === 'find' ? 0.17 : 0.41
    orbitDistance = undefined
    yaw = state?.displayAngle ?? 0
    for (const obj of models.values()) scene.remove(obj)
    models.clear()
    canvas.classList.toggle('playing', !!active)
    if (active) {
      const pad = document.querySelector('#stick')
      if (pad) {
        function push(e) {
          const b = pad.getBoundingClientRect(),
            dx = e.clientX - b.left - b.width / 2,
            dy = e.clientY - b.top - b.height / 2,
            length = Math.hypot(dx, dy),
            radius = state.role === 'find' ? b.width * 0.27 : 28,
            dead = state.role === 'find' ? 7 : 0,
            strength = T.MathUtils.clamp(
              (length - dead) / (radius - dead),
              0,
              1,
            ),
            scale = strength / (length || 1)
          stick = [dx * scale, dy * scale]
          pad.firstChild.style.transform =
            'translate(' + stick[0] * radius + 'px,' + stick[1] * radius + 'px)'
        }
        pad.onpointerdown = (e) => {
          if (touchId != null) return
          touchId = e.pointerId
          pad.setPointerCapture(touchId)
          push(e)
        }
        pad.onpointermove = (e) => {
          if (e.pointerId === touchId) push(e)
        }
        pad.onlostpointercapture =
          pad.onpointercancel =
          pad.onpointerup =
            (e) => {
              if (e.pointerId !== touchId) return
              touchId = null
              stick = [0, 0]
              pad.firstChild.style.transform = ''
            }
      }
    }
  }
  function frame(m) {
    if (!active) return
    if (m.beam && m.beam.until !== data?.beam?.until) {
      const lens = models.get(m.beam.source)?.getObjectByName('scanner')
      if (lens) lens.getWorldPosition(origin)
      else if (m.hunter)
        origin.set(X(m.hunter[1]), m.beam.height, Z(m.hunter[2]))
      impact.set(X(m.beam.x), m.beam.height, Z(m.beam.y))
      burst = m.beam
      burstStart = performance.now()
    }
    if (m.signal || m.choices?.[0] !== data?.choices?.[0]) releasePerform()
    if (candy?.visible) {
      candy.userData.showCaptives(m.found)
      candy.userData.placePads(m.pads ?? pads)
    }
    const wasGhost = !!data?.ghost
    data = m
    if (wasGhost !== !!m.ghost) {
      stopHolds()
      wasMoving = false
      keys.clear()
      stick = [0, 0]
      touchId = null
      document.querySelector('#stick div').style.transform = ''
      drag = null
      subject = null
      if (m.ghost) {
        releaseMouse()
        const last = models.get(active.me)
        if (last?.visible) flight.copy(camera.position)
        else {
          const x = X(m.hunter[1])
          flight.set(x, 6 + (active.indoor && !active.station ? elevation(x) : 0), Z(m.hunter[2]))
        }
        spectate(null)
      } else {
        pitch = 0.41
        yaw = 0
      }
    } else if (subject !== null && !m.ghost?.some(([id]) => id === subject)) {
      spectate(null)
    }
    const visible = new Set()
    for (const [id, x, z, act, angle, elapsed = 0, big = false, form, size, airMs] of m.hunter
      ? [...m.actors, m.hunter, ...m.otherHunters]
      : m.actors) {
      const o = model(id)
      if (!o.visible || o.userData.act !== act)
        o.started = (performance.now() - elapsed) / 1000
      const ally =
        active.role === 'hide' && id !== active.me && m.allies?.includes(id)
      o.scale.setScalar(size ?? 1)
      if (airMs == null) o.jumpStart = null
      else if (o.jumpStart == null || airMs < o.airMs) o.jumpStart = performance.now() - airMs
      o.airMs = airMs
      o.userData = {
        x: X(x),
        z: Z(z),
        act,
        form,
        angle,
        big,
        ally,
        sprintRate: id < 0 ? 15 : 13,
      }
      if (ally && !o.badge) {
        o.badge = badge.clone()
        o.add(o.badge)
      }
      if (o.badge) o.badge.visible = !!ally
      if (!o.visible) {
        o.position.set(X(x), 0, Z(z))
        o.rotation.y = angle
      }
      visible.add(id)
      o.visible = true
    }
    for (const [id, o] of models) if (!visible.has(id)) o.visible = false
  }
  function click(e) {
    if (!data || !models.get(active.me)?.visible) return
    ray.setFromCamera(
      {
        x: (2 * e.clientX) / innerWidth - 1,
        y: 1 - (2 * e.clientY) / innerHeight,
      },
      camera,
    )
    if (active.role === 'find') return fire()
    // Select the nearest valid patch of the lower floor, slope or upper floor.
    const patches = active.indoor && !active.station
      ? [
          ground,
          new T.Plane(new T.Vector3(1, 3, 0), 20).normalize(),
          new T.Plane(new T.Vector3(0, 1, 0), -4),
        ]
      : [ground]
    const v = patches
      .map((plane) => ray.ray.intersectPlane(plane, new T.Vector3()))
      .filter(
        (q) => q && (!active.indoor || active.station || Math.abs(q.y - elevation(q.x)) < 0.01),
      )
      .sort(
        (a, b) => a.distanceTo(camera.position) - b.distanceTo(camera.position),
      )[0]
    if (v) send('move', { x: 400 + 20 * v.x, y: 274 + 20 * v.z })
  }
  document.addEventListener('pointerlockchange', () => {
    drag = null
    holding = null
    lockFailed = false
    if (!active || document.querySelector('dialog[open]')) releaseMouse()
  })
  function turnView(fromYaw, fromPitch, dx, dy, gain) {
    const find = active.role === 'find'
    yaw = fromYaw - dx * gain * (zoom ? 0.002 : 0.005)
    pitch = T.MathUtils.clamp(
      fromPitch + dy * gain * (find ? (zoom ? 0.0016 : 0.003) : 0.005),
      find ? (active.indoor ? -0.38 : 0.025) : data?.ghost && subject === null ? -1.1 : 0.1,
      find ? 0.68 : data?.ghost && subject === null ? 1.35 : 0.78,
    )
  }
  document.addEventListener('mousemove', (e) => {
    if (active && mouseLocked())
      turnView(yaw, pitch, e.movementX, e.movementY, sensitivity.mouse / 100)
  })
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    if (active?.role === 'find' && e.button === 2) {
      toggleZoom()
      return
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (active && e.pointerType === 'mouse' && (canLock() || mouseLocked())) {
      if (!mouseLocked()) {
        // Entering mouse look must never spend a scan.
        canvas.requestPointerLock()?.catch(() => {
          lockFailed = true
        })
      } else if (active.role === 'find') {
        holding = e.pointerId
        fire()
      } else if (active.role === 'hide') {
        click({ clientX: innerWidth / 2, clientY: innerHeight / 2 })
      }
      return
    }
    beginDrag(e)
  }
  function beginDrag(e) {
    if (!active || drag) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw,
      pitch,
      moved: false,
    }
  }
  canvas.onpointermove = aim
  function aim(e) {
    if (drag?.id !== e.pointerId) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    const gain =
      (e.pointerType === 'touch' ? sensitivity.touch : sensitivity.mouse) / 100
    if (active.role === 'find' && e.pointerType === 'touch') {
      // Small swipes make fine corrections. Long swipes turn quickly.
      const fine = e.currentTarget !== canvas
      const turn = (v) =>
        Math.sign(v) *
        (Math.max(0, Math.abs(v) - 3) * 0.0035 +
          (fine ? 0 : Math.max(0, Math.abs(v) - 42) * 0.0035))
      const tilt = Math.sign(dy) * Math.max(0, Math.abs(dy) - 5) * 0.002
      const speed = gain * (zoom ? 0.55 : 1) * (fine ? 0.7 : 1)
      yaw = drag.yaw - turn(dx) * speed
      pitch = T.MathUtils.clamp(
        drag.pitch + tilt * speed,
        active.indoor ? -0.38 : 0.025,
        0.68,
      )
      return
    }
    if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true
    turnView(drag.yaw, drag.pitch, dx, dy, gain)
  }
  canvas.onpointerup = (e) => {
    if (holding === e.pointerId) holding = null
    if (drag?.id === e.pointerId) {
      if (!drag.moved && !(active.role === 'find' && e.pointerType === 'touch'))
        click(e)
      drag = null
    }
  }
  function cancelDrag(e) {
    if (holding === e.pointerId) holding = null
    if (drag?.id === e.pointerId) drag = null
  }
  canvas.onpointercancel = canvas.onlostpointercapture = cancelDrag
  // Pointer events only report the last button release when zoom and scan overlap.
  window.addEventListener('mouseup', (e) => {
    if (mouseLocked() && e.button === 0) holding = null
  })
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      lockFailed = false
      releaseMouse()
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (active && !document.querySelector('dialog[open]')) {
      if (active.role === 'find' && e.code === 'KeyF' && !e.repeat) toggleZoom()
      if (active.mode === 'props' && !data?.ghost && e.code === 'KeyQ') {
        e.preventDefault()
        if (!e.repeat) document.querySelector('#propTool:not([hidden])')?.click()
        return
      }
      if (active.role !== 'watch' && e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat && document.querySelector('#jump:not([hidden]):enabled')) send('jump')
        return
      }
      if (active.role === 'find' && e.code === 'KeyC') {
        e.preventDefault()
        if (!e.repeat) fire()
      }
      if (data?.ghost && !e.repeat) {
        if (e.code === 'BracketLeft') cycleSubject(-1)
        if (e.code === 'BracketRight') cycleSubject(1)
        if (e.code === 'KeyG') spectate(null)
      }
      keys.add(e.code)
      if (!e.repeat && (e.code === 'ShiftLeft' || e.code === 'ShiftRight'))
        if (document.querySelector('#run:not([hidden]):enabled')) sprint(e.code, true)
      if (!e.repeat && e.code === 'KeyR')
        document.querySelector('#bunnyJump:not([hidden])')?.click()
      if (active.choices && models.get(active.me)?.visible && !e.repeat) {
        if (e.code === 'KeyQ' && active.mode !== 'props') send('calm')
        if (e.code === 'KeyE') startPerform('keyboard')
        if (e.key === '1' || e.key === '2')
          document.querySelectorAll('[data-move]')[Number(e.key) - 1]?.click()
      }
    }
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (sprintInputs.has(e.code)) sprint(e.code, false)
    if (e.code === 'KeyE') releasePerform('keyboard')
  })
  window.addEventListener('blur', () => {
    stopHolds()
    stick = [0, 0]
    releaseMouse()
    keys.clear()
    holding = null
    drag = null
  })
  const mini = (pos) => {
    const c = document.querySelector('#radar')?.getContext('2d')
    if (!c) return
    c.clearRect(0, 0, 200, 116)
    const scale = active.indoor ? Math.min(96 / halfWidth, 54 / halfDepth) : (active.festival || active.mode === 'rescue') ? 108/gardenDepth : 2.85
    if (active.indoor) {
      c.fillStyle = '#98cce0'
      if (active.station) {
        c.fillStyle = '#54ffc9'
        for (const l of lanes)
          c.fillRect(100 + (l.x-l.w/2)*scale, 58 + (l.z-l.d/2)*scale, l.w*scale, l.d*scale)
        c.fillStyle = '#98cce0'
      }
      for (const b of active.station ? stationWalls : walls)
        c.fillRect(
          100 + X(b.x - b.w) * scale,
          58 + Z(b.y - b.d) * scale,
          (b.w * scale) / 10,
          (b.d * scale) / 10,
        )
    }
    if (!active.indoor) {
      {
        const plan=active.festival ? gardenPlan : active.mode==='rescue' ? candyPlan : townPlan
        const cover=active.festival ? [...gardenWalls,...water] : active.mode==='rescue' ? candyWalls : townWalls
        for (const b of [...plan.edges,...cover]) {
          c.fillStyle = b.kind === 'water' ? '#2abadd' : '#ffcf96'
          c.fillRect(100+X(b.x-b.w)*scale,58+Z(b.y-b.d)*scale,Math.max(1,b.w*scale/10),Math.max(1,b.d*scale/10))
        }
      }
      // Faint outlines are fixed landmarks, never live targets.
      c.strokeStyle = '#a8c9e0aa'
      if (active.mode === 'rescue') {
        c.save()
        c.font = 'bold 12px sans-serif'
        c.textAlign = 'center'
        for (const [i, [x, y]] of (data.pads ?? pads).entries()) {
          const u = 100 + X(x)*scale, v = 58 + Z(y)*scale
          c.fillStyle = '#26ffc5'
          c.beginPath()
          c.arc(u, v, 8, 0, Math.PI*2)
          c.fill()
          c.fillStyle = '#432459'
          c.fillText('AB'[i], u, v+4)
        }
        c.restore()
      }
      for (const [x, y, r] of active.festival ? festival : active.mode === 'rescue' ? island : zones) {
        c.beginPath()
        c.arc(
          100 + X(x) * scale,
          58 + Z(y) * scale,
          (r * scale) / 20,
          0,
          2 * Math.PI,
        )
        c.stroke()
      }
    }
    if (!data.ghost && !models.get(active.me)?.visible) return
    c.save()
    c.translate(100 + pos.x * scale, 58 + pos.z * scale)
    c.rotate(-yaw)
    c.fillStyle = '#43ffff'
    c.beginPath()
    c.moveTo(0, -9)
    c.lineTo(6, 6)
    c.lineTo(0, 3)
    c.lineTo(-6, 6)
    c.fill()
    c.restore()
  }
  function game(t, dt) {
    const follow = models.get(active.me)
    const own = follow?.visible ? follow : model(subject ?? data.hunter[0])
    for (const [id, o] of models)
      if (o.visible) {
        const { x, z, act, angle } = o.userData,
          k = 1 - Math.exp(-dt * 16)
        o.position.x += (x - o.position.x) * k
        o.position.z += (z - o.position.z) * k
        // Interpolating across a corner must not pull the visible robot into a wall.
        if (active.festival || active.mode === 'rescue') {
          const p = constrain({x:400+20*o.position.x, y:274+20*o.position.z,
            festival:active.festival, rescue:active.mode === 'rescue'})
          o.position.x = X(p.x)
          o.position.z = Z(p.y)
        }
        const lift = jumpLift(o,t*1000)
        o.air = lift / 1.35
        o.position.y = (active.indoor && !active.station ? elevation(o.position.x) : 0) + lift
        // Keep the contact shadow on the floor even for resized players.
        o.children[0].position.y = 0.023 - lift/o.scale.y
        o.rotation.y +=
          Math.atan2(
            Math.sin(angle - o.rotation.y),
            Math.cos(angle - o.rotation.y),
          ) * k
        pose(o, t + id, act, false, Math.max(0, t - o.started), o.userData.big, dt)
        o.children[0].scale.multiplyScalar(1 - 0.33*o.air)
        if (o.userData.ally) {
          o.badge.rotation.y = t * 2
          o.badge.visible =
            !active.indoor ||
            visible(
              { station: active.station, x: 400 + 20 * own.position.x, y: 274 + 20 * own.position.z },
              { x: 400 + 20 * x, y: 274 + 20 * z },
            )
          o.badge.position.y = o.userData.form ? formHeight[o.userData.form] + 0.35 : Math.max(3.54, 3.45 + o.children[1].position.y)
        }
      }
    // Keep zoomed keyboard aim precise even on devices without a mouse.
    const aimStep = Math.min(dt, 0.06) * (zoom ? 0.48 : 1)
    yaw += (Number(keys.has('KeyJ')) - Number(keys.has('KeyL'))) * aimStep * 2
    const tilt = Number(keys.has('KeyK')) - Number(keys.has('KeyI'))
    if (tilt) {
      const find = active.role === 'find'
      pitch = T.MathUtils.clamp(
        pitch + tilt * aimStep * 0.8,
        find ? (active.indoor ? -0.38 : 0.025) : data?.ghost && subject === null ? -1.1 : 0.1,
        find ? 0.68 : data?.ghost && subject === null ? 1.35 : 0.78,
      )
    }
    if (
      active.role === 'find' && data.rapid &&
      (holding !== null || keys.has('KeyC')) &&
      !document.querySelector('dialog[open]')
    )
      fire()
    if (data.bearing != null) {
      const arrow = document.querySelector('#directionArrow')
      if (arrow) arrow.style.transform = `rotate(${yaw - data.bearing * Math.PI / 4}rad)`
    }
    const anchor = own.position,
      s = Math.sin(yaw),
      c = Math.cos(yaw)
    const key = (a, b) => Number(keys.has(a) || keys.has(b))
    const dx = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + stick[0],
      dz = key('KeyS', 'ArrowDown') - key('KeyW', 'ArrowUp') + stick[1]
    const vertical = Number(keys.has('KeyE')) - Number(keys.has('KeyQ'))
    if (data.ghost && subject !== null && (dx || dz || vertical)) spectate(null)
    const flying = data.ghost && subject === null
    const pos = flying ? flight : anchor
    if (flying) {
      // Spectator movement never changes a server-side actor or its collisions.
      const speed = 10 * dt / Math.max(1, Math.hypot(dx, dz))
      const w = active.indoor ? halfWidth - 1 : (active.festival || active.mode === 'rescue') ? gardenWidth/2-1 : 33
      const d = active.indoor ? halfDepth - 1 : (active.festival || active.mode === 'rescue') ? gardenDepth/2-1 : 19
      pos.x = T.MathUtils.clamp(pos.x + (dx * c + dz * s) * speed, -w, w)
      pos.z = T.MathUtils.clamp(pos.z + (dz * c - dx * s) * speed, -d, d)
      const floor = active.indoor && !active.station ? elevation(pos.x) : 0
      pos.y = T.MathUtils.clamp(pos.y + vertical * dt * 6, floor + 1, active.indoor ? 11 : 16)
    }
    if (!data.anchored && (!wasMoving || t - lastInput > 0.077) && (dx || dz) && follow?.visible) {
      wasMoving = true
      send('steer', { x: dx*c + dz*s, y: dz*c - dx*s })
      lastInput = t
    }
    if (wasMoving && !dx && !dz) {
      wasMoving = false
      send('halt')
    }
    if (flying) {
      camera.position.copy(pos)
      camera.lookAt(pos.x - s, pos.y - Math.tan(pitch), pos.z - c)
    } else if (active.role === 'find') {
      const h = {
        indoor: active.indoor,
        rescue: active.mode === 'rescue',
        furniture: active.furniture,
        jumpStart: own.jumpStart,
        festival: active.festival,
        station: active.station,
        x: 400 + pos.x * 20,
        y: 274 + pos.z * 20,
      }
      const cam = aimCamera(h, yaw)
      camera.position.set(X(cam.x), 3.5 + pos.y, Z(cam.y))
      camera.lookAt(
        X(cam.x) + cam.dx,
        3.5 + pos.y - Math.tan(pitch),
        Z(cam.y) + cam.dy,
      )
      own.rotation.y = yaw + Math.PI
      const targets = data.actors.map(([id,,,,,,,form,size]) => {
        const v = model(id).position
        return { form, size, jumpStart:model(id).jumpStart, x: 400 + 20 * v.x, y: 274 + 20 * v.z }
      })
      const hit = scan(h, targets, yaw, pitch, t*1000, cam)
      document
        .querySelector('#reticle')
        .classList.toggle('locked', !!hit.target && !data.cooldown)
    } else {
      const height = formHeight[own.userData.form] ?? 3.36 * own.scale.y
      const center = Math.max(0.87, height / 2) - jumpLift(own,t*1000)*0.5
      const reach = (camera.aspect < 0.85 ? 6.5 : 5.35) * Math.max(1, height / 3.65)
      const limit = reach * orbitLimit({
        indoor: active.indoor, station: active.station,
        festival: active.festival, rescue: active.mode === 'rescue',
        x: 400 + 20 * pos.x, y: 274 + 20 * pos.z,
      }, s * reach * 20, c * reach * 20)
      // Never interpolate through a wall. Ease back out after passing cover.
      orbitDistance = Math.min(limit, T.MathUtils.damp(orbitDistance ?? limit, limit, 7, dt))
      const near = 1 - T.MathUtils.smoothstep(orbitDistance / reach, 0.12, 0.8)
      const eye = T.MathUtils.lerp(center, height + 0.35, near)
      camera.position.set(
        pos.x + s * orbitDistance,
        pos.y + Math.min(7.6, eye + orbitDistance * Math.tan(pitch)),
        pos.z + c * orbitDistance,
      )
      // The player controls pitch even when the camera is right against a wall.
      const {x,y,z} = camera.position
      camera.lookAt(x - s, y - Math.tan(pitch), z - c)
    }
    if (active.indoor && !active.station) {
      const eye = camera.position
      for (const { x, y, z, group } of building.userData.headers) {
        const dz = eye.z - pos.z
        const u = dz ? T.MathUtils.clamp((z - pos.z) / dz, 0, 1) : 1
        group.visible = active.role === 'find' ||
          Math.abs(pos.x + (eye.x - pos.x) * u - x) > 5 ||
          Math.abs(pos.z + dz * u - z) > 1.6 ||
          T.MathUtils.lerp(pos.y + 3.3, eye.y, u) < y + 3.9
      }
    }
    // Only hide the camera's own avatar. Depth testing handles passing NPCs.
    own.children[1].visible = !own.disguise && (
      active.role !== 'find' ||
      (!active.indoor && !active.festival && active.mode !== 'rescue') ||
      camera.position.distanceTo(own.position) >= 3.85)
    root.visible = !!data.carrot && !!follow?.visible
    if (root.visible) {
      root.position.set(
        X(data.carrot[0]),
        (active.indoor && !active.station ? elevation(X(data.carrot[0])) : 0) +
          1.2 +
          Math.sin(t * 3) * 0.18,
        Z(data.carrot[1]),
      )
      root.rotation.z = 0.42
    }
    const age = performance.now() - burstStart
    const travel = reducedMotion.matches ? 0 : 170
    pulse.visible = !!burst && age < travel + 160
    if (pulse.visible) {
      const progress = travel ? Math.min(1, age / travel) : 1
      const fade = Math.max(0, (age - travel) / 160)
      pulse.position.lerpVectors(origin, impact, progress)
      pulse.quaternion.copy(camera.quaternion)
      pulse.scale.setScalar(0.31 + progress * 0.35 + fade * 0.24)
      pulse.material.opacity = 0.95 * (1 - fade)
      pulse.material.color.set(burst.hit && progress === 1 ? 0x58ffad : 0x78ffff)
    }
    const spark = (age - travel) / 340
    for (const [i, o] of particles.entries()) {
      o.visible = !!burst?.hit && !reducedMotion.matches && spark >= 0 && spark < 1
      if (!o.visible) continue
      const angle = i * Math.PI / 4
      const radius = 0.46 + 0.72 * spark
      o.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
        .applyQuaternion(camera.quaternion).add(impact)
      o.scale.setScalar(1 - spark)
    }
    if (active.station) station.userData.sky.position.copy(camera.position)
    mini(pos)
  }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  // Pivot the upper body around the waist, keeping both soles planted.
  function turnInPlace(model, angle) {
    const body = model.children[1]
    body.position.y = 0
    body.rotation.y = angle
    for (const i of [2, 5]) {
      const leg = body.children[i]
      leg.userData.hipX ??= leg.position.x
      leg.position
        .set(leg.userData.hipX, leg.position.y, 0)
        .applyAxisAngle(T.Object3D.DEFAULT_UP, -angle)
      leg.rotation.y = -angle
    }
    return body
  }
  function menu(t) {
    // Keep both faces clear of the controls, even on a portrait tablet.
    const portrait = camera.aspect <= 0.93
    const distance = portrait ? 10.25 : Math.max(6, 8.9 / camera.aspect)
    const width =
      2 *
      distance *
      Math.tan(T.MathUtils.degToRad(camera.fov / 2)) *
      camera.aspect
    const x = 4 - width * (portrait ? -0.095 : 0.143)
    const z = 12 - distance
    camera.position.set(x, portrait ? 2.35 : 1.65, 12)
    camera.lookAt(x, portrait ? 1.41 : 1.48, z)

    // The detective looks around while a friend quietly waves behind them.
    if (reducedMotion.matches) t = 0
    const look = Math.sin(t * 1.24)
    const hero = model(-1)
    hero.visible = true
    hero.position.set(4, 0, z)
    hero.rotation.y = -0.24
    pose(hero, t, '', true)
    const body = turnInPlace(hero, 0.15 * look)
    body.children[1].rotation.x += 0.09 * look

    const friend = model(1)
    friend.visible = true
    const spacing = portrait
      ? Math.min(2.2, width * 0.35)
      : Math.min(2.85, width * 0.259)
    friend.position.set(4 + spacing, 0, z - (portrait ? 2.6 : 2.1))
    friend.rotation.y = -0.35
    pose(friend, t, '')
    const cycle = t % 6
    const wave = T.MathUtils.smoothstep(Math.min(cycle, 3 - cycle), 0, 0.65)
    const buddy = turnInPlace(friend, 0.1 * Math.sin(t * 1.24 + 0.8))
    const hand = buddy.children[4]
    hand.rotation.z += wave * (2.13 + 0.21 * Math.sin(t * 8))
    hand.rotation.y *= 1 - wave
    hand.children[0].children[0].children[0].rotation.x += wave * 0.54
    root.visible = pulse.visible = false
    for (const o of particles) o.visible = false
  }
  let lastWidth, lastHeight
  function loop(ms) {
    requestAnimationFrame(loop)
    if (
      !active &&
      (document.querySelector('#home').hidden ||
        reducedMotion.matches ||
        ms - prevTime < (software ? 100 : 33)) &&
      canvas.clientWidth === lastWidth &&
      canvas.clientHeight === lastHeight
    )
      return
    lastWidth = canvas.clientWidth
    lastHeight = canvas.clientHeight
    if (active && !data) return
    const dt = Math.min(0.15, (ms - prevTime) / 1000)
    prevTime = ms
    const w = innerWidth,
      h = innerHeight,
      fov = active ? (zoom ? 38 : 62) : 42
    const scale = Math.min(
      devicePixelRatio,
      1.55,
      Math.sqrt((software ? (active ? 240000 : 780000) : 1900000) / (w * h)),
    )
    const width = Math.floor(w * scale),
      height = Math.floor(h * scale)
    if (
      canvas.width !== width ||
      canvas.height !== height ||
      camera.fov !== fov
    ) {
      renderer.setSize(width, height, false)
      camera.aspect = w / h
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    if (active) game(ms / 1000, dt)
    else menu(ms / 1000)
    renderer.render(scene, camera)
    if (
      active?.role === 'hide' &&
      data?.choices &&
      !((active.mode === 'props' || data.size) && data.locked && !active.solo) &&
      models.get(active.me)?.visible
    )
      reels.draw(ms / 1000)
  }
  requestAnimationFrame(loop)
  return {
    setRound,
    frame,
    canLock,
    spinReels: (pair, time) => reels.spin(pair, time),
  }
}
