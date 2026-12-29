import { speedFactor, fieldWidth, fieldDepth } from './public/station.js'
import { furnitureSites, fullyOccluded, clearance, inside, halfWidth, halfDepth } from './public/museum.js'
import {
  constrain, moveBody, rescueHoldMs,
  scan,
  separate,
  regularMotions as motions,
  propMotions, disguises, sizeMotions, sizeScales,
  motionDurationMs,
  bunnyJumpMs, jumpMs, jumpCooldownMs,
  bigMotionMs,
  rapidIntervalMs,
  outdoorZones, pads, padRadius, gardenBarriers, islandCamera,
} from './public/rules.js'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { randomInt, randomUUID } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { fileURLToPath } from 'node:url'

const assets = new Map()
for (const name of [
  'index.html',
  'app.js',
  'audio.js',
  'world.js',
  'rules.js',
  'layout.js',
  'museum.js',
  'station.js',
  'spaceport.js',
  'style.css',
])
  assets.set(name, readFileSync(new URL('public/' + name, import.meta.url)))
for (const [url, path] of Object.entries({
  'qr.js': 'qrcode-generator/dist/qrcode.mjs',
  'three.js': 'three/build/three.module.js',
  'rounded.js': 'three/examples/jsm/geometries/RoundedBoxGeometry.js',
  'font.woff2': '@fontsource/jua/files/jua-korean-400-normal.woff2',
  'latin.woff2': '@fontsource/jua/files/jua-latin-400-normal.woff2',
  'font-license.txt': '@fontsource/jua/LICENSE',
  'three-license.txt': 'three/LICENSE',
}))
  assets.set(
    url,
    readFileSync(new URL('node_modules/' + path, import.meta.url)),
  )
const rooms = new Map(),
  attempts = new Map()
const pick = (a) => a[randomInt(a.length)]
const families = [
  ['hop', 'frog', 'rocket', 'star'],
  ['tornado', 'spin', 'breakdance'],
  ['wave', 'cheer', 'windmill', 'flap'],
  ['march', 'ski', 'penguin', 'sneak'],
  ['plane', 'balance', 'shoe'],
  ['peek', 'ears'],
  ['sneeze', 'sleep'],
  ['glitch', 'jelly'],
]
const family = (move) => families.find((group) => group.includes(move)) ?? move
const seconds = 150
function send(p, data) {
  const ws = p.ws
  if (ws?.readyState !== 1) return
  // Only position updates can be replaced by the next frame. Losing a room
  // transition would leave a slow client stuck in the previous phase.
  if (ws.bufferedAmount >= 262144) return ws.terminate()
  if (data.type === 'frame' && ws.bufferedAmount >= 65536) return
  ws.send(JSON.stringify(data))
}
function notice(p, text) {
  send(p, { type: 'notice', text })
}
function group(r) {
  return [r.host, ...r.players]
}
// Student seats and moderation stay independent of the host's playing role.
function participants(r) {
  return r.teacherPlays ? group(r) : r.players
}
function sync(r) {
  for (const p of group(r)) {
    send(p, {
      type: 'room',
      code: r.code,
      token: p.token,
      host: p === r.host,
      teacherPlays: r.teacherPlays,
      solo: r.solo,
      indoor: r.indoor,
      station: r.station, festival: r.festival,
      phase: r.phase,
      limit: r.limit,
      duration: r.duration,
      locked: r.locked,
      roster:
        p === r.host
          ? r.players.map((q) => ({ name: q.name, id: q.id, online: !!q.ws }))
          : undefined,
      selected: p === r.host ? r.selectedIds[0] ?? null : undefined,
      selectedIds: p === r.host ? r.selectedIds : undefined,
      names: r.players.map((q) => q.name),
      hunterCount: r.hunterCount,
      mode: r.mode,
      difficulty: r.difficulty,
      blind: p.hunter ? Math.max(0, Math.ceil(((p.hunter.blindUntil ?? 0) - Date.now())/1000)) : 0,
      furniture: r.phase === 'play' ? r.furniture : undefined,
      role: p.hunter
        ? 'find'
        : p === r.host && !r.solo && !r.teacherPlays
          ? 'watch'
          : 'hide',
      detective: r.detectives?.map((q) => q.name).join(', ') || undefined,
      detectives: r.detectives?.map((q) => q.name),
      me: p.hunter?.id ?? p.actor?.id,
      displayAngle: p.actor?.displayAngle,
      choices: p.actor?.choices,
      result: r.result,
    })
  }
}
function finish(r, reason) {
  r.phase = 'end'
  const survivors = r.actors.filter((a) => a.special && !a.caught && !a.auto)
  r.result = {
    reason,
    rescues: r.rescues,
    champions: r.mode === 'infection' && reason.includes('시간')
      ? survivors.map((a) => a.name)
      : [],
    found: r.found,
    total: r.total,
    miss: r.miss,
    points: Math.max(0, r.found * 100 - r.miss * 10),
    scores: r.actors
      .filter((a) => a.special)
      .map((a) => ({
        name: a.name,
        found: !!a.caught,
        saves: a.saves ?? 0,
        collected: a.collected,
        points:
          Math.floor(((a.caught || Date.now()) - r.started) / 1000) +
          20 * a.collected,
      }))
      .sort((a, b) => b.points - a.points),
  }
  sync(r)
}
function closeRoom(r) {
  rooms.delete(r.code)
  for (const p of group(r)) {
    send(p, { type: 'closed', text: '방이 닫혔어요.' })
    p.room = null
  }
}
function leave(p, kicked = false) {
  const r = p.room
  if (!r) return
  if (r.host === p) return closeRoom(r)
  p.room = null
  r.selectedIds = r.selectedIds.map((id) => id === p.id ? null : id)
  r.players = r.players.filter((q) => q !== p)
  if (r.phase === 'play') {
    if (p.hunter) {
      if (r.detectives.length === 1) return finish(r, '탐정이 나갔어요')
      r.detectives = r.detectives.filter((q) => q !== p)
      return sync(r)
    }
    if (kicked && p.actor) {
      r.actors = r.actors.filter((a) => a !== p.actor)
      r.total--
      if (p.actor.caught) r.found--
      if (!r.total || r.found === r.total)
        return finish(r, '남은 숨은 친구가 없어요')
    } else if (p.actor) {
      stopInputs(p, Date.now())
      p.actor.auto = true
    }
  }
  sync(r)
}
// Small scenes in local coordinates. The origin is a hiding place with an
// open approach from the front. Tall pieces screen the back and sides.
const displays = {
  reading: [
    ['bookshelf',-10,-48], ['armchair',-48,3,0.55], ['lamp',43,-35], ['teaTable',-39,47],
  ],
  study: [
    ['bookshelf',-41,-39], ['pencil',9,-51], ['backpack',49,-12,-0.35],
    ['stool',-46,12], ['clock',-42,56],
  ],
  lounge: [
    ['armchair',-50,4,0.6], ['lamp',-33,-43], ['armchair',27,-48,-0.3], ['stool',48,1],
  ],
  cafe: [
    ['sundae',-44,-27], ['stool',12,-43], ['teaTable',53,-17], ['stool',-45,23],
  ],
  garden: [
    ['planter',-43,-34], ['cactus',4,-48], ['planter',49,-14], ['cactus',-49,14],
  ],
  travel: [
    ['suitcase',-44,-21,0.3], ['suitcase',2,-45], ['backpack',48,-14,-0.5],
  ],
  bath: [
    ['dresser',0,-45], ['brush',-47,-33], ['rubberduck',44,-11,-0.45], ['mug',-42,15],
  ],
  play: [
    ['giftbox',-42,-35], ['toycar',-49,14,0.45], ['rubberduck',6,-44], ['toycar',53,-8,2.6],
  ],
  music: [
    ['speaker',-50,-23,0.4], ['radio',0,-48], ['speaker',50,-23,-0.4],
  ],
  cinema: [
    ['tv',0,-54], ['speaker',-47,-40,0.35], ['speaker',47,-40,-0.35],
    ['armchair',-50,18,2.6], ['radio',49,13],
  ],
  home: [
    ['dresser',-27,-45], ['bedside',23,-47], ['lamp',48,-3], ['giftbox',-44,4],
  ],
  nursery: [
    ['dresser',-46,-31,Math.PI/2], ['toycar',-46,17], ['rubberduck',4,-48], ['giftbox',49,-20],
  ],
}

export function furnish(room, vacancies = []) {
  if (room.mode !== 'props') return []
  const furniture = []
  const groups = []
  for (const [x,z,turn,theme] of furnitureSites) {
    const angle = turn*Math.PI/2
    const c = Math.round(Math.cos(angle)), s = Math.round(Math.sin(angle))
    const mirror = randomInt(2) ? 1 : -1
    const origin = {x:400+x*20, y:274+z*20, angle}
    const start = furniture.length
    for (const [form,u,v,rotation=0] of displays[theme]) {
      furniture.push({
        x:origin.x + c*u*mirror + s*v,
        y:origin.y - s*u*mirror + c*v,
        angle:angle + rotation*mirror, form, w:18, d:18,
      })
    }
    groups.push({origin,items:furniture.slice(start)})
  }
  // Sometimes fill the centre and leave a side open instead. Check the exit
  // against even the unoccupied places in case a full class fills them.
  const footprints = [...furniture, ...groups.map(({origin})=>({...origin,w:18,d:18}))]
  const swaps = []
  for (const {origin,items} of groups) {
    const {angle} = origin
    const dx = 60*Math.round(Math.sin(angle)), dy = 60*Math.round(Math.cos(angle))
    const candidates = randomInt(2) ? [] : items.filter(b =>
      clearance(b,dx,dy,1,18) === 1 &&
      clearance(b,dx,dy,1,18,footprints.filter(item=>item!==b)) === 1 &&
      items.some(item=>item.form!==b.form && Math.hypot(item.x-b.x,item.y-b.y)<95))
    if (candidates.length) {
      const item = pick(candidates)
      vacancies.push({x:item.x,y:item.y,angle})
      swaps.push({item,origin})
    } else vacancies.push(origin)
  }
  // Keep the clearance checks independent of the order of the displays.
  for (const {item,origin} of swaps) Object.assign(item,origin)
  return furniture
}
function freeSpot(station, occupied = []) {
  for (;;) {
    const x = 400 + randomInt(-halfWidth * 20 + 60, halfWidth * 20 - 59),
      y = 274 + randomInt(-halfDepth * 20 + 60, halfDepth * 20 - 59)
    const p = inside({ x, y, station }, 31)
    if (p.x === x && p.y === y && occupied.every((o) => Math.hypot(x - o.x, y - o.y) >= 90)) return p
  }
}
function outdoorSpot({ festival, rescue }, occupied = []) {
  for (;;) {
    const x = 400 + randomInt(60-fieldWidth*10, fieldWidth*10-60)
    const y = 274 + randomInt(60-fieldDepth*10, fieldDepth*10-60)
    const p = constrain({ x, y, festival, rescue }, 28)
    if (p.x === x && p.y === y && occupied.every(o => Math.hypot(o.x-x,o.y-y) >= 80)) return p
  }
}
function target(a) {
  if (a.indoor || a.festival || a.rescue) {
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2,
        len = randomInt(120, 430)
      const dx = Math.cos(angle) * len,
        dy = Math.sin(angle) * len
      if (a.furniture && clearance(a, dx, dy, 1, 17, a.furniture) < 1) continue
      if (a.festival || a.rescue) {
        if (Math.abs(a.x+dx-400) > fieldWidth*10-25 ||
            Math.abs(a.y+dy-274) > fieldDepth*10-25 ||
            (a.festival && clearance(a, dx, dy, 1, 17, gardenBarriers) < 1) ||
            islandCamera(a.x, a.y, dx, dy, outdoorZones(a), 17) < 1) continue
      } else if (clearance(a, dx, dy, 1, 16) < 1) continue
      a.tx = a.x + dx
      a.ty = a.y + dy
      a.change = Math.ceil(len / 5) + randomInt(1, 17)
      return
    }
    a.tx = a.x
    a.ty = a.y
    a.change = 8
    return
  }
  a.tx = randomInt(-250, 1051)
  a.ty = randomInt(-100, 650)
  a.change = randomInt(35, 105)
}
function carrot(a) {
  if (a.indoor || a.festival || a.rescue) {
    const occupied = [a, ...(a.furniture ?? [])]
    const { x, y } = a.indoor ? freeSpot(a.station, occupied) : outdoorSpot(a, occupied)
    return [x, y]
  }
  const [x, y] = [
    a.x < 400 ? randomInt(650, 1030) : randomInt(-230, 150),
    randomInt(-80, 630),
  ]
  const goal = constrain({ x, y, furniture: a.furniture, rescue: a.rescue, festival: a.festival }, 25)
  return [goal.x, goal.y]
}
// Keep the deadline clock for carrots and calm. While held, pause filling
// and drain 20 percentage points per second, with no credit below zero.
function drain(a, now) {
  if (!a.perform) return
  const elapsed = Math.max(0, now - a.drainAt)
  const filled = Math.max(0, a.period + a.drainAt - a.clue)
  a.clue += elapsed + Math.min(filled, elapsed * a.period / 5000)
  a.drainAt = now
}
function stopPerform(a, now) {
  if (!a?.perform) return
  drain(a, now)
  a.perform = false
  a.until = now
}
function lockChoice(a) {
  a.locked = true
  a.size = sizeScales[a.chosen]
  a.form = disguises.includes(a.chosen) ? a.chosen : null
}

function displayFacing(a) {
  let best = Infinity, angle = a.angle
  for (const b of a.furniture) {
    const dist = Math.hypot(a.x-b.x, a.y-b.y)
    const score = dist + (b.form === a.form ? 0 : 48)
    if (dist < 85 && score < best) {
      best = score
      angle = b.angle
    }
  }
  return angle
}

export function deal(a, midpoint = false, roll = randomInt, sizeRoll = randomInt) {
  if (a.propMode) {
    const pool = disguises.filter(m => m !== a.form && !a.choices?.includes(m))
    // Let players copy nearby objects, including after moving at halftime.
    const nearby = [...new Set((a.furniture ?? [])
      .filter(b => Math.hypot(a.x-b.x,a.y-b.y) < 100 && pool.includes(b.form))
      .map(b => b.form))]
    // Prefer smaller pieces, but keep oversized copies available occasionally.
    const accents = nearby.filter(m => !['tv','pencil','sundae','brush'].includes(m))
    const local = accents.length >= 2 && randomInt(5) !== 0 ? accents : nearby
    const first = pick(local.length ? local : pool)
    const alternatives = local.length > 1 ? local : pool
    a.choices = [first, pick(alternatives.filter(m => m !== first))]
    a.chosen = first
    a.form ??= first
    a.locked = false
    return
  }
  const bonus = a.hard ? roll(5) < 4 : midpoint && roll(5) === 0
  const resize = sizeRoll(4) === 0
  // Draw without replacement so every gesture gets a turn.
  a.deck ??= []
  const next = []
  while (next.length < 2 - Number(bonus) - Number(resize)) {
    if (!a.deck.length) a.deck = [...motions]
    let available = a.deck.filter(
      (m) => !a.choices?.includes(m) && !next.includes(m),
    )
    const distinct = available.filter((m) => family(m) !== family(next[0]))
    if (next.length && !distinct.length) {
      // Borrow from the next deck when only similar gestures remain.
      available = motions.filter(
        (m) => !a.choices?.includes(m) && family(m) !== family(next[0]),
      )
    } else available = distinct
    const move = pick(available)
    if (a.deck.includes(move)) a.deck.splice(a.deck.indexOf(move), 1)
    next.push(move)
  }
  if (bonus) {
    const prop = pick(propMotions.filter(m => !a.choices?.includes(m)))
    if (a.hard && randomInt(2)) next.unshift(prop)
    else next.push(prop)
  }
  if (resize) next.push(pick(sizeMotions.filter(m => !a.choices?.includes(m))))
  a.choices = next
  a.chosen = a.choices[0]
  a.locked = false
}
function start(r) {
  if (r.phase !== 'lobby') return
  const playing = participants(r)
  if (!r.solo && playing.length < 2)
    return notice(r.host, '참가자가 2명 이상 필요해요.')
  if (r.players.some((q) => !q.ws))
    return notice(r.host, '연결 중인 학생을 기다리거나 내보내 주세요.')
  if (!r.solo && playing.length <= r.hunterCount)
    return notice(r.host, '숨는 친구가 한 명 이상 필요해요.')
  const rescue = r.mode === 'rescue'
  if (rescue && playing.length < r.hunterCount + 2)
    return notice(r.host, '구출 작전에는 숨는 친구가 두 명 이상 필요해요.')
  const bots = r.solo && !r.freePractice
  const pinned = r.selectedIds.map((id) => playing.find((q) => q.id === id)).filter(Boolean)
  r.detectives = bots ? [r.host] : pinned
  while (!r.solo && r.detectives.length < r.hunterCount) {
    const pool = playing.filter((q) => !r.detectives.includes(q))
    const fresh = pool.filter((q) => !r.last?.includes(q.id))
    r.detectives.push(pick(fresh.length ? fresh : pool))
  }
  r.last = r.detectives.map((q) => q.id)
  const propMode = r.mode === 'props'
  const vacancies = []
  r.furniture = propMode ? furnish(r, vacancies) : undefined
  const occupied = [...(r.furniture ?? []), ...vacancies]
  for (const [i, p] of r.detectives.entries()) {
    const { x, y } = rescue
      ? { x: [400, -440, 1240, -220, 1020][i], y: [490, 514, 34, -206, 754][i] }
      : r.festival
      ? { x: [400, -20, 1260, 800, -440][i], y: [634, 134, 274, 434, 554][i] }
      : !r.indoor
      ? { x: [400, 160, 640, 270, 530][i], y: 439 }
      : i
        ? freeSpot(r.station, occupied)
        : { x: 455, y: r.station ? 554 : 479 }
    p.hunter = {
      id: -1 - i, rescue, furniture: r.furniture,
      indoor: r.indoor,
      station: r.station, festival: r.festival,
      x,
      y,
      tx: x,
      ty: y,
      angle: Math.PI,
      next: 0,
      lastScan: 0,
    }
    occupied.push(p.hunter)
  }
  const hidden = r.freePractice
    ? [r.host]
    : bots
      ? ['딸기', '포도', '망고'].map((name) => ({ name }))
      : playing.filter((p) => !p.hunter)
  const started = Date.now()
  r.hideUntil = started + (r.solo ? 0 : propMode ? 20000 : 5000)
  for (const p of r.detectives) p.hunter.blindUntil = r.hideUntil
  Object.assign(r, {
    phase: 'play',
    beam: null,
    started,
    secondHalf: false,
    nextSignal: Date.now() + 20000,
    signalEnd: 0,
    total: hidden.length,
    rescues: 0,
    pads: rescue ? [...pads] : undefined,
    found: 0,
    miss: 0,
    end: r.freePractice
      ? null
      : Date.now() + (r.duration ?? (r.indoor || r.festival ? 240 : seconds)) * 1000,
  })
  const count = propMode ? hidden.length : r.indoor || r.festival ? Math.max(28, hidden.length + 10) : Math.max(24, hidden.length + 5)
  const spots = Array.from({ length: count }, (_, i) => i)
  const cols = Math.ceil(Math.sqrt(count * 1.6))
  r.actors = spots.map((id) => {
    const a = {
      id, rescue, festival: r.festival, furniture: r.furniture,
      x: Math.round(-270 + (((id % cols) + 0.5) * 1340) / cols),
      y: Math.round(
        -115 + ((Math.floor(id / cols) + 0.5) * 778) / Math.ceil(count / cols),
      ),
      auto: true,
    }
    if (propMode) {
      const safe = vacancies.filter(b => occupied.every(o => o === b || Math.hypot(b.x-o.x,b.y-o.y) >= 40))
      const slot = pick(safe)
      vacancies.splice(vacancies.indexOf(slot),1)
      Object.assign(a, slot, {indoor:true, propMode, displayAngle:slot.angle})
      occupied.push(a)
    } else if (r.festival || rescue) {
      Object.assign(a, outdoorSpot(a, occupied))
      occupied.push(a)
    } else if (r.indoor) {
      Object.assign(a, freeSpot(r.station, occupied), { indoor: true })
      occupied.push(a)
    }
    constrain(a)
    if (!propMode) target(a)
    return a
  })
  // Fill most unused slots while leaving eight places for players changing rooms.
  // Pick decoys with the exact same rules as the players they stand in for.
  if (propMode) {
    for (let i = 0; i < 8; i++) vacancies.splice(randomInt(vacancies.length), 1)
    const extras = vacancies.map(slot => {
      const copy = {...slot, furniture:r.furniture, propMode:true}
      deal(copy)
      return {...slot, form:copy.form, angle:displayFacing(copy), w:18, d:18}
    })
    r.furniture.push(...extras)
  }
  for (const p of hidden) {
    const a = r.actors[spots.splice(randomInt(spots.length), 1)[0]]
    a.hard = r.difficulty === 'hard'
    deal(a)
    Object.assign(a, {
      special: true,
      name: p.name,
      auto: bots,
      ...(!propMode && {
        period: 15000,
        clue: Date.now() + (bots ? randomInt(4500, 10500) : 15000),
        calm: 1,
        carrot: bots ? null : carrot(a),
      }),
      collected: 0,
    })
    if (!bots || propMode) {
      a.tx = a.x
      a.ty = a.y
    }
    p.actor = a
  }
  sync(r)
}
function gesture(a, action, now, big = false) {
  a.action = action
  a.big = big
  a.actionStart = now
  a.until =
    now +
    (action === 'bunnyJump'
      ? bunnyJumpMs
      : big
        ? bigMotionMs
        : motionDurationMs)
}
function finale(r, now) {
  return r.end !== null && r.end - now <= 15000
}
function scanDelay(r, h, now) {
  return Math.max(
    0,
    (h.readyAt ?? 0) - now,
    (finale(r, now) ? h.lastScan + rapidIntervalMs : h.next) - now,
  )
}
// A shared cue gives the robots five seconds to blend in with the crowd.
function signal(r, alive, now) {
  if (now < r.nextSignal || (r.end !== null && r.end - now < 24000)) return
  r.signalEnd = now + 5000
  r.nextSignal = now + 42000
  for (const a of alive) {
    if (a.size) continue
    stopPerform(a, now)
    a.jumped = false
    a.jumpAt = a.auto ? now + 800 : 0
    if (a.special) a.clue = Math.max(a.clue, now) + 5000
  }
}
// The gauge pauses during the shared challenge and displays a percentage.
function gauge(a, clock) {
  const filled = a.period - (a.clue - clock)
  return Math.max(0, Math.min(100, Math.floor((filled * 100) / a.period)))
}
// Only the server measures sprint time. Recovery starts as soon as movement slows.
function updateStamina(a, now) {
  const dt = Math.max(0, now - (a.staminaAt ?? now))
  a.staminaAt = now
  const delta = a.gait === 'run' ? -dt / 50 : dt / 80
  a.stamina = Math.max(0, Math.min(100, (a.stamina ?? 100) + delta))
  if (!a.stamina) a.exhausted = true
  if (a.stamina >= 25) a.exhausted = false
}
function stopInputs(p, now) {
  stopPerform(p.actor, now)
  const body = p.hunter ?? p.actor
  if (body) {
    body.sprint = false
    if (body.direction) {
      body.tx = body.x
      body.ty = body.y
      body.direction = null
    }
  }
}
// All sites are on open frosting paths. Coordinates are in server units.
export const rescueSites = [
  ...pads,
  ...[-1,1].flatMap(s => [
    [41*s,-28], [42*s,-18], [42*s,9*s], [42*s,18], [41*s,28],
    [12*s,-18*s], [12*s,30*s], [0,18*s],
  ].map(([x,z]) => [400+x*20,274+z*20])),
]
const holdTime = r => r.total - r.found === 1 ? 3000 : rescueHoldMs
function checkCamping(r, now, busy) {
  const hunters = (r.detectives ?? []).filter(p => p.ws).map(p => p.hunter)
  const moving = new Set()
  for (const h of hunters) {
    h.padWarning = undefined
    const pad = r.pads.find(([x,y]) => Math.hypot(x-h.x,y-h.y) <= 7*20)
    if (!pad || busy.has(pad)) {
      h.guarding = null
      continue
    }
    if (h.guarding !== pad) {
      h.guarding = pad
      h.guardStart = now
    }
    const elapsed = now - h.guardStart
    if (elapsed >= 12000) moving.add(pad)
    else if (elapsed >= 8000) h.padWarning = {
      label: 'AB'[r.pads.indexOf(pad)], seconds: Math.ceil((12000-elapsed)/1000),
    }
  }
  const labels = []
  for (const pad of moving) {
    const i = r.pads.indexOf(pad)
    // Maximize the distance to the closest hunter and keep A and B apart.
    let best = -1, nextPad = pad
    for (const site of rescueSites) {
      const [x,y] = site
      if (r.pads.some(([u,v]) => Math.hypot(x-u,y-v) < 24*20)) continue
      const distance = Math.min(...hunters.map(h => Math.hypot(x-h.x,y-h.y)))
      if (distance > best) {
        best = distance
        nextPad = site
      }
    }
    r.pads[i] = nextPad
    labels.push('AB'[i])
    for (const h of hunters) if (h.guarding === pad) {
      h.guarding = null
      h.padWarning = undefined
    }
  }
  if (labels.length)
    for (const p of group(r)) notice(p, '탈출 버튼 ' + labels.join('·') + ' 이동! 지도를 확인해요.')
}
// Only connected runners can charge a pad. Both pads share one release queue.
export function rescueTick(r, now) {
  const waiting = r.actors.filter((a) => a.caught).sort((a, b) => a.caught - b.caught)
  r.pads ??= [...pads]
  const busy = new Set()
  let helper
  for (const p of group(r)) {
    const a = p.actor
    if (!a) continue
    const pad = waiting.length && p.ws && !a.caught && !airborne(a,now)
      ? r.pads.find(([x, y]) => Math.hypot(a.x - x, a.y - y) <= padRadius)
      : null
    if (pad !== a.pad) {
      a.pad = pad
      a.since = now
    }
    if (pad) busy.add(pad)
    if (pad && now - a.since >= holdTime(r)) helper ??= a
  }
  checkCamping(r, now, busy)
  if (!helper) return
  const friend = waiting[0]
  const x = helper.pad === r.pads[0] ? -440 : 1240
  const y = 274
  Object.assign(friend, {
    caught: 0, x, y, tx: x, ty: y, direction: null, clue: now + friend.period,
    until: 0, jumpAt: 0, jumpStart: null, perform: false, sprint: false, safeUntil: now + 4000,
  })
  if (!friend.locked && r.secondHalf) friend.chooseUntil = now + 5000
  helper.saves = (helper.saves ?? 0) + 1
  r.found--
  r.rescues++
  for (const p of group(r)) {
    if (p.actor) p.actor.pad = null
    notice(p, p.actor === friend ? '구출됐어요! 4초 동안 안전해요.' : '친구 한 명을 구출했어요!')
  }
}

function airborne(a, now) {
  return a.jumpStart != null && now - a.jumpStart < jumpMs
}

// Append elapsed milliseconds only in flight. Keep all previous fields in place.
function withJump(row, a, now) {
  if (airborne(a, now)) row[9] = now - a.jumpStart
  return row
}

export function tick(r, now) {
  if (r.end !== null && now >= r.end) return finish(r, '시간이 다 됐어요!')
  if (r.mode === 'rescue') rescueTick(r, now)
  const alive = r.actors.filter((a) => !a.caught)
  if (!r.solo && !r.secondHalf && now >= (r.started + r.end) / 2) {
    r.secondHalf = true
    for (const a of r.actors) {
      if (!a.special || (a.caught && !a.rescue)) continue
      stopPerform(a, now)
      deal(a, true)
      // Allow time to see both cards even if the gauge is nearly full.
      a.chooseUntil = now + 5000
    }
  }
  if (r.mode !== 'props') signal(r, alive, now)
  const hunters = r.detectives.map((p) => p.hunter)
  const bodies = [...alive, ...hunters]
  for (const a of bodies) {
    if (a.auto && !a.propMode && --a.change <= 0) target(a)
    // Held controls are directions, independent of delayed rendered positions.
    // Expire a lost release even if the browser stops sending frames.
    if (a.direction) {
      if (now >= a.direction.until) a.direction = null
      a.tx = a.x + (a.direction?.x ?? 0)
      a.ty = a.y + (a.direction?.y ?? 0)
    }
    let dx = a.tx - a.x,
      dy = a.ty - a.y
    const dist = Math.hypot(dx, dy)
    // Steer toward a tangent when a long walk would run into a planter.
    if (!a.indoor && !((a.festival || a.rescue) && a.auto) && dist > 52)
      for (const [x, y, r] of outdoorZones(a)) {
        const vx = x - a.x,
          vy = y - a.y
        const forward = (vx * dx + vy * dy) / dist
        const side = (vx * dy - vy * dx) / dist
        if (
          forward > 0 &&
          forward < dist &&
          Math.abs(side) < r + 19 &&
          Math.hypot(vx, vy) < r + 32
        ) {
          const turn = side < 0 ? -1 : 1
          const scale = dist / Math.hypot(vx, vy)
          dx = -vy * scale * turn
          dy = vx * scale * turn
          break
        }
      }
    if (!a.auto) updateStamina(a, now)
    const running = a.sprint && !a.exhausted
    const speed = a.id < 0 ? (running ? 12 : 8) : running ? 9 : 5
    const step = a.station ? Math.min(dist, speed * speedFactor(a)) : speed
    drain(a, now)
    const dancing = a.action === 'breakdance' && a.until > now
    a.walk = !dancing && dist > speed / 2
    a.gait = a.walk ? (running ? 'run' : 'walk') : ''
    if (a.walk) {
      moveBody(a, (dx / dist) * step, (dy / dist) * step)
      a.angle = Math.atan2(dx, dy)
      constrain(a)
    }
    if (a.form && !a.anchored && !a.walk && a.furniture) a.angle = displayFacing(a)
    if (a.propMode || a.size) continue
    if (a.carrot && Math.hypot(a.x - a.carrot[0], a.y - a.carrot[1]) < 33) {
      a.clue += 3000
      a.collected++
      a.carrot = r.freePractice || a.collected < 5 ? carrot(a) : null
    }
    if (a.jumpAt && now >= a.jumpAt && !(a.until > now) && !airborne(a,now)) {
      gesture(a, 'bunnyJump', now, false)
      a.jumpAt = 0
    }
    if (
      a.special &&
      now >= a.clue &&
      !(a.until > now) &&
      !a.jumpAt &&
      now >= r.signalEnd &&
      (a.locked || !(a.chooseUntil > now))
    ) {
      if (r.freePractice) a.calm = 1
      if (a.auto && !a.locked)
        a.chosen = a.choices.find(m => disguises.includes(m) || propMotions.includes(m)) ?? a.chosen
      lockChoice(a)
      gesture(a, a.chosen, now, true)
      a.period = randomInt(11500, 16500)
      a.clue = now + a.period
    }
  }
  separate(bodies)
  const actors = alive.map((a) => {
    constrain(a)
    return withJump([
      a.id,
      Math.round(a.x),
      Math.round(a.y),
      a.until > now ? a.action : a.gait,
      a.form ? a.angle ?? 0 : Number((a.angle || 0).toFixed(2)),
      // An observer can first see a gesture halfway through it.
      ...(a.until > now || a.form || a.size ? [a.until > now ? now - a.actionStart : 0, a.until > now && a.big] : []),
      ...(a.size ? [null, a.size] : a.form ? [a.form] : []),
    ], a, now)
  })
  // Cull only behind solid walls. The camera handles partial cover.
  const views = new Map()
  function view(h) {
    if (!r.indoor || r.solo) return actors
    if (!views.has(h))
      views.set(
        h,
        actors.filter(([, x, y]) => !fullyOccluded(h, { x, y })),
      )
    return views.get(h)
  }
  const positions = hunters.map((h) => withJump([
    h.id,
    Math.round(h.x),
    Math.round(h.y),
    h.gait,
    h.angle,
  ], h, now))
  // A participating teacher has exactly the same view as other players.
  const observer = !r.solo && !r.teacherPlays && !r.host.hunter && !r.host.actor ? r.host : null
  const watching = observer || (r.actors.some((a) => a.caught) && r.mode !== 'infection')
  const subjects = watching ? group(r).flatMap((p) => {
    const body = p.hunter ?? p.actor
    return body && !body.caught ? [[body.id, p.name]] : []
  }) : undefined
  const team = group(r)
    .filter((p) => p.actor && !p.actor.caught)
    .map((p) => p.actor.id)
  for (const p of group(r)) {
    const a = p.actor
    const self = p.hunter ?? a
    const focus = p.hunter ?? hunters[0]
    const beam = p.hunter ? p.hunter.beam : r.beam
    send(p, {
      type: 'frame',
      bearing: p.hunter?.pingUntil > now ? p.hunter.bearing : undefined,
      pingWait: p.hunter?.nextPing > now ? Math.ceil((p.hunter.nextPing-now)/1000) : undefined,
      anchored: (!a?.caught && a?.anchored) || undefined,
      pads: r.pads,
      padWarning: p.hunter?.padWarning,
      rescueSeconds: r.pads ? holdTime(r)/1000 : undefined,
      rescueProgress: a?.pad ? Math.floor((now - a.since) * 100 / holdTime(r)) : undefined,
      safe: a?.safeUntil > now ? Math.ceil((a.safeUntil - now) / 1000) : undefined,
      ghost: p === observer || a?.caught ? subjects : undefined,
      blind: p.hunter?.blindUntil > now ? Math.ceil((p.hunter.blindUntil-now)/1000) : 0,
      actors: p.hunter?.blindUntil > now ? [] : a || p === observer ? actors : view(focus),
      hunter: positions.find((row) => row[0] === focus?.id) ?? null,
      otherHunters: positions.filter((row) => row[0] !== focus.id),
      beam: beam?.until > now ? beam : null,
      choices: a?.choices,
      chosen: a?.chosen,
      locked: a?.locked,
      performing: a ? !!a.perform : undefined,
      secondHalf: a ? r.secondHalf : undefined,
      charge: a && !a.propMode && !a.size ? gauge(a, Math.max(now, r.signalEnd)) : undefined,
      hiding: a?.propMode && now < r.hideUntil ? Math.ceil((r.hideUntil-now)/1000) : 0,
      points: Math.max(0, r.found * 100 - r.miss * 10),
      found: r.found,
      total: r.total,
      seconds: r.freePractice ? null : Math.ceil((r.end - now) / 1000),
      allies:
        a && !a.caught && team.length > 1
          ? team.filter((id) => id !== a.id)
          : undefined,
      running: self?.gait === 'run',
      stamina: self && Math.floor(self.stamina),
      exhausted: !!self?.exhausted,
      size: a?.size,
      signal: a?.size ? 0 : Math.max(0, Math.ceil((r.signalEnd - now) / 1000)),
      jumped: !!a?.jumped,
      joining: p.hunter?.readyAt > now ? Math.ceil((p.hunter.readyAt - now) / 1000) : 0,
      rapid: finale(r, now) && !(p.hunter?.readyAt > now),
      cooldown:
        !p.hunter || (finale(r, now) && !(p.hunter.readyAt > now))
          ? 0
          : Math.ceil(scanDelay(r, p.hunter, now) / 1000),
      clue: a && !a.propMode && !a.size ? Math.ceil((a.clue - now) / 1000) : null,
      calm: a?.calm,
      carrot: a?.size ? null : a?.carrot,
      collected: a?.collected,
    })
  }
}
export function handle(ws, m, ip) {
  const p = ws.user,
    now = Date.now()
  const fail = (text) => send({ ws }, { type: 'error', text })
  if (!p) {
    let r, user
    if (m.cmd === 'create' || m.cmd === 'solo') {
      const solo = m.cmd === 'solo'
      if (!solo) {
        const recent = (attempts.get(ip) || []).filter((t) => now - t < 60000)
        if (recent.length >= 6) return fail('잠시 후에 다시 시도해 주세요.')
        if (!/^[0-9]{4}$/.test(process.env.TEACHER_PIN))
          return fail('서버에 교사 PIN을 설정해 주세요.')
        if (m.pin !== process.env.TEACHER_PIN) {
          attempts.set(ip, [...recent, now])
          return fail('선생님 PIN을 다시 확인해 주세요.')
        }
      }
      if (rooms.size >= 300) return fail('방이 가득 찼어요.')
      let code
      do {
        code = String(randomInt(100000, 1000000))
      } while (rooms.has(code))
      user = { id: 'teacher', name: solo ? '나' : '선생님' }
      r = {
        code,
        host: user,
        teacherPlays: false,
        players: [],
        limit: 30,
        duration: solo ? null : 240,
        locked: false,
        selectedIds: [null],
        hunterCount: 1,
        mode: solo && m.map === 'props' ? 'props' : 'classic',
        difficulty: solo && m.difficulty === 'hard' ? 'hard' : 'normal',
        solo,
        freePractice: solo && m.role === 'hide',
        indoor: !solo || ['museum','station','props'].includes(m.map),
        station: solo && m.map === 'station',
        festival: solo && m.map === 'festival',
        phase: 'lobby',
      }
      rooms.set(code, r)
    } else {
      r = rooms.get(m.code)
      if (!r) return fail('방 번호를 확인해 주세요.')
      if (m.cmd === 'resume') {
        user = group(r).find((q) => q.token === m.token)
        if (!user) return fail('다시 입장해 주세요.')
        if (user.ws) {
          user.ws.user = null
          user.ws.close()
        }
      } else if (m.cmd === 'join' && !r.solo) {
        if (r.phase !== 'lobby') return fail('게임이 끝나고 대기실에서 만나요.')
        if (r.locked) return fail('선생님이 입장을 잠갔어요.')
        if (r.players.length >= r.limit) return fail('방이 가득 찼어요.')
        if (
          typeof m.name !== 'string' ||
          !/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9]{1,8}$/.test(m.name)
        )
          return fail('별명은 한글, 영어, 숫자 1~8자로 써 주세요.')
        if (group(r).some((q) => q.name === m.name))
          return fail('이미 있는 별명이에요.')
        user = { name: m.name, id: randomUUID() }
        r.players.push(user)
      } else return fail('입장할 수 없는 방이에요.')
    }
    stopInputs(user, now)
    ws.user = user
    Object.assign(user, {
      ws,
      token: user.token || randomUUID(),
      room: r,
      offline: null,
    })
    if (r.solo && r.phase === 'lobby') start(r)
    else sync(r)
    return
  }
  const r = p.room
  if (!r) return
  if (m.cmd === 'leave') {
    leave(p)
    ws.user = null
    return
  }
  if (p === r.host) {
    if (!r.solo && m.cmd === 'kick') {
      const student = r.players.find((q) => q.id === m.id)
      if (!student) return notice(p, '이미 나간 학생이에요.')
      if (m.lock === true) r.locked = true
      send(student, { type: 'closed', text: '선생님이 퇴장 처리했어요.' })
      if (student.ws) {
        student.ws.user = null
        student.ws.close()
      }
      return leave(student, true)
    }
    if (!r.solo && m.cmd === 'settings' && r.phase === 'lobby') {
      const { key, value } = m
      const slot = m.slot ?? 0
      const valid =
        (key === 'duration' &&
          [60, 120, 150, 180, 240, 300, 420, 600].includes(value)) ||
        (key === 'limit' &&
          Number.isInteger(value) &&
          value >= Math.max(2, r.players.length) &&
          value <= 30) ||
        (key === 'difficulty' && ['normal', 'hard'].includes(value)) ||
        (key === 'mode' && ['classic', 'infection', 'rescue', 'props'].includes(value)) ||
        (key === 'hunterCount' &&
          Number.isInteger(value) &&
          value >= 1 &&
          value <= (r.mode === 'infection' ? 2 : 5)) ||
        (key === 'teacherPlays' && typeof value === 'boolean') ||
        (key === 'map' && ['station', 'museum', 'tutorial', 'festival'].includes(value)) ||
        (key === 'indoor' && typeof value === 'boolean') ||
        (key === 'locked' && typeof value === 'boolean') ||
        (key === 'selected' && Number.isInteger(slot) && slot >= 0 && slot < r.hunterCount &&
          (value === null || (participants(r).some((q) => q.id === value) &&
            !r.selectedIds.some((id, i) => i !== slot && id === value))))
      if (!valid) return notice(p, '설정값을 확인해 주세요.')
      if (key === 'mode' && value !== r.mode) {
        if (r.mode === 'rescue' || r.mode === 'props') Object.assign(r, r.savedMap)
        if (value === 'rescue' || value === 'props') {
          r.savedMap = { indoor: r.indoor, station: r.station, festival: r.festival }
          r.indoor = value === 'props'
          r.station = r.festival = false
        }
      }
      if (key === 'map' || key === 'indoor') {
        if (r.mode === 'rescue' || r.mode === 'props') return
        r.station = value === 'station'
        r.festival = value === 'festival'
        r.indoor = key === 'map' ? value === 'museum' || r.station : value
      } else if (key === 'selected') r.selectedIds[slot] = value
      else r[key] = value
      if (r.mode === 'infection') r.hunterCount = Math.min(2, r.hunterCount)
      r.selectedIds = Array.from({ length: r.hunterCount }, (_, i) => {
        const id = r.selectedIds[i]
        return participants(r).some((q) => q.id === id) ? id : null
      })
      return sync(r)
    }
    if (m.cmd === 'start') return start(r)
    if (!r.solo && m.cmd === 'stop' && r.phase === 'play')
      return finish(r, '선생님이 라운드를 마쳤어요')
    if (m.cmd === 'again' && r.phase === 'end') {
      for (const q of group(r)) {
        delete q.actor
        delete q.hunter
      }
      Object.assign(r, {
        phase: 'lobby',
        result: null,
        detectives: [],
        actors: [],
      })
      return r.solo ? start(r) : sync(r)
    }
  }
  if (r.phase !== 'play') return
  if (r.end !== null && now >= r.end) return finish(r, '시간이 다 됐어요!')
  if (p.hunter?.readyAt > now || p.hunter?.blindUntil > now) return
  if (m.cmd === 'ping' && r.mode === 'props' && p.hunter) {
    const h = p.hunter
    if (h.nextPing > now) return
    // Send only a snapshot of the nearest occupied sector, even through walls.
    let nearest = Infinity
    for (const target of r.actors) {
      if (target.caught || !target.special) continue
      const dx = h.x - target.x, dy = h.y - target.y
      const distance = Math.hypot(dx, dy)
      if (distance >= nearest) continue
      nearest = distance
      h.bearing = (Math.round(Math.atan2(dx, dy) * 4 / Math.PI) + 8) % 8
    }
    if (nearest < Infinity) {
      h.pingUntil = now + 3500
      h.nextPing = now + 12000
    }
    return
  }
  if (m.cmd === 'scan' && p.hunter && !scanDelay(r, p.hunter, now)) {
    if (
      !Number.isFinite(m.yaw) ||
      !Number.isFinite(m.pitch) ||
      m.pitch < (r.indoor ? -0.38 : 0.025) ||
      m.pitch > 0.68
    )
      return
    const {
      target: a,
      x,
      y,
      height,
      blocked,
    } = scan(p.hunter, r.actors, m.yaw, m.pitch, now)
    if (a?.safeUntil > now) return notice(p, '구출 직후라 잠시 보호 중이에요.')
    p.hunter.lastScan = now
    r.beam = p.hunter.beam = {
      source: p.hunter.id,
      x,
      y,
      height,
      until: now + 550,
      hit: !!a?.special,
    }
    p.hunter.next = now + 700
    if (!a && finale(r, now)) return
    if (!a) return notice(p, blocked ? '엄폐물에 막혔어요!' : '빗나갔어요!')
    if (a.special) {
      a.caught = now
      if (a.propMode) a.anchored = false
      if (a.rescue) {
        stopPerform(a, now)
        a.pad = null
        a.x = a.tx = 400
        a.y = a.ty = 274
      }
      r.found++
      p.hunter.next = now + 500
      notice(p, '찾았다! ' + a.name)
      if (r.found === r.total) {
        finish(r, r.mode === 'infection' ? '모두 감염됐어요!' : '모두 찾았어요!')
      } else if (r.mode === 'infection') {
        const player = group(r).find((q) => q.actor === a)
        if (!player) return
        // Keep the caught actor for scoring, but never reuse its team or inputs.
        const { x, y, angle = 0 } = a
        player.hunter = {
          id: -6 - a.id, x, y, tx: x, ty: y, angle, furniture: r.furniture,
          indoor: r.indoor, station: r.station, festival: r.festival,
          readyAt: now + 5000, next: now + 5000, lastScan: 0,
        }
        delete player.actor
        r.detectives.push(player)
        sync(r)
      }
    } else {
      r.miss++
      p.hunter.next = now + 5000
      if (!finale(r, now)) notice(p, a.form ? '진짜 물건이에요. 5초 쉬어요!' : '평범한 주민이에요. 5초 쉬어요!')
    }
  }
  const a = p.hunter ?? p.actor
  if (!a || a.caught) return
  if (m.cmd === 'anchor' && a.propMode && !airborne(a, now)) {
    a.anchored = !a.anchored
    a.direction = null
    a.tx = a.x
    a.ty = a.y
    a.walk = a.sprint = false
    a.gait = ''
    if (a.anchored && a.furniture) a.angle = displayFacing(a)
    return
  }
  if (a.anchored && ['move','steer','run','jump'].includes(m.cmd)) return
  if ((a.propMode || a.size) && ['bunnyJump','perform','release','calm'].includes(m.cmd)) return
  if (m.cmd === 'jump') {
    if (a.jumpAt || (a.action === 'bunnyJump' && a.until > now)) return
    if (a.jumpStart == null || now - a.jumpStart >= jumpCooldownMs) a.jumpStart = now
    return
  }
  if (m.cmd === 'run') a.sprint = true
  if (m.cmd === 'walk') a.sprint = false
  if (m.cmd === 'bunnyJump' && a.special && now < r.signalEnd && !a.jumped) {
    a.jumped = true
    a.jumpAt = now
  }
  if (m.cmd === 'steer') {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return
    const length = Math.hypot(m.x, m.y)
    if (length > 0.001 && length <= 3)
      a.direction = { x: 36*m.x/length, y: 36*m.y/length, until: now + 350 }
    return
  }
  if (m.cmd === 'halt') {
    a.direction = null
    a.tx = a.x
    a.ty = a.y
  }
  if (m.cmd === 'reroll' && r.freePractice && now >= (a.nextRoll ?? 0)) {
    stopPerform(a, now)
    a.nextRoll = now + 900
    deal(a)
  }
  if (m.cmd === 'choose' && !a.locked && a.choices?.includes(m.move)) {
    if (a.size) a.clue = Math.max(now, r.signalEnd) + a.period
    if (sizeMotions.includes(m.move)) {
      a.until = 0
      a.jumpAt = 0
    }
    a.chosen = m.move
    lockChoice(a)
  }
  if (m.cmd === 'release') stopPerform(a, now)
  if (
    m.cmd === 'perform' &&
    (a.locked || !r.secondHalf) &&
    a.special &&
    !a.jumpAt &&
    now >= r.signalEnd &&
    !(a.until > now) &&
    now < a.clue
  ) {
    a.perform = true
    lockChoice(a)
    a.drainAt = now
    gesture(a, a.chosen, now)
    a.until = Infinity
    if (r.freePractice) a.calm = 1
  }
  if (m.cmd === 'move' && Number.isFinite(m.x) && Number.isFinite(m.y)) {
    a.direction = null
    if (a.indoor) {
      const dest = inside({ x: m.x, y: m.y, station: a.station })
      a.tx = dest.x
      a.ty = dest.y
      return
    }
    if (a.festival || a.rescue) {
      const dest = constrain({ x: m.x, y: m.y, rescue: a.rescue, festival: a.festival })
      a.tx = dest.x
      a.ty = dest.y
      return
    }
    a.tx = Math.min(1058, Math.max(-258, m.x))
    a.ty = Math.min(652, Math.max(-104, m.y))
  }
  if (m.cmd === 'calm' && !a.perform && a.calm && a.clue > now) {
    a.calm--
    a.clue += 10000
  }
}
export function serve(port = 3000) {
  const server = createServer((req, res) => {
    const file = req.url.split('?')[0].slice(1) || 'index.html'
    if (!assets.has(file)) {
      res.writeHead(404)
      return res.end()
    }
    const mime = {
      html: 'text/html; charset=utf-8',
      js: 'text/javascript',
      css: 'text/css',
      woff2: 'font/woff2',
      txt: 'text/plain; charset=utf-8',
    }
    res.writeHead(200, {
      'Content-Type': mime[file.split('.').pop()],
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    })
    res.end(assets.get(file))
  })
  const wss = new WebSocketServer({
    server,
    maxPayload: 1024,
    verifyClient: ({ origin, req }) =>
      !origin ||
      ['https://', 'http://'].some((s) => origin === s + req.headers.host),
  })
  wss.on('connection', (ws, req) => {
    let budget = 60,
      last = Date.now()
    ws.on('error', () => ws.terminate())
    ws.on('message', (data) => {
      const now = Date.now()
      budget = Math.min(60, budget + (now - last) * 0.03) - 1
      last = now
      if (budget < 0) return ws.close()
      let m
      try {
        m = JSON.parse(data)
      } catch {
        return
      }
      if (m && typeof m === 'object') handle(ws, m, req.socket.remoteAddress)
    })
    ws.on('close', () => {
      if (ws.user?.ws === ws) {
        ws.user.offline = Date.now()
        stopInputs(ws.user, ws.user.offline)
        ws.user.ws = null
        if (ws.user.room) sync(ws.user.room)
      }
    })
  })
  const timer = setInterval(() => {
    const now = Date.now()
    for (const r of rooms.values()) {
      for (const p of group(r))
        if (p.offline && now - p.offline > 30000) leave(p)
      if (rooms.has(r.code) && r.phase === 'play') tick(r, now)
    }
  }, 65)
  const heartbeat = setInterval(() => {
    for (const [ip, t] of attempts)
      if (Date.now() - t.at(-1) > 60000) attempts.delete(ip)
    for (const ws of wss.clients) {
      if (ws.pendingPing) {
        ws.terminate()
        continue
      }
      ws.pendingPing = true
      ws.once('pong', () => (ws.pendingPing = false))
      ws.ping()
    }
  }, 20000)
  server.on('close', () => {
    clearInterval(timer)
    clearInterval(heartbeat)
    wss.close()
  })
  return server.listen(port, '0.0.0.0')
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  serve(Number(process.env.PORT || 3000))
