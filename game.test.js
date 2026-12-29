import { jumpLift, jumpMs, jumpCooldownMs, sizeMotions, disguises, candyWalls, moveBody, gardenBarriers, bridges, zones, orbitLimit, gardenWidth, gardenDepth, festival, island, islandCamera, pads, propMotions, regularMotions, scan, separate, constrain } from './public/rules.js'
import { randomInt } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { rescueSites, serve, furnish, deal, handle, rescueTick, tick } from './server.js'
process.env.TEACHER_PIN = String(randomInt(1000, 10000))

async function setup(t) {
  const server = serve(0)
  await once(server, 'listening')
  const base = 'localhost:' + server.address().port
  const clients = []
  t.after(() => {
    for (const ws of clients) ws.terminate()
    server.close()
  })
  async function open() {
    const ws = new WebSocket('ws://' + base + '/ws')
    clients.push(ws)
    await once(ws, 'open')
    const next = (type, fn = () => true) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          ws.off('message', read)
          reject(new Error('Missing ' + type))
        }, 4000)
        function read(buf) {
          const evt = JSON.parse(buf)
          if (evt.type === type && fn(evt)) {
            clearTimeout(timer)
            ws.off('message', read)
            resolve(evt)
          }
        }
        ws.on('message', read)
      })
    return {
      next,
      close: () => ws.close(),
      send: (cmd, values = {}) => ws.send(JSON.stringify({ cmd, ...values })),
    }
  }
  return { open, base }
}
test('game assets load and private files stay outside the public site', async (t) => {
  const { base } = await setup(t)
  for (const [type, files] of [
    ['text/html', ['']],
    ['text/css', ['style.css']],
    [
      'text/javascript',
      [
        'app',
        'world',
        'rules',
        'layout',
        'museum',
        'station',
        'spaceport',
        'audio',
        'qr',
        'three',
        'rounded',
      ].map((name) => name + '.js'),
    ],
    ['font/woff2', ['font.woff2', 'latin.woff2']],
  ]) {
    for (const file of files) {
      const res = await fetch('http://' + base + '/' + file)
      assert.equal(res.status, 200, file)
      assert.equal(res.headers.get('content-type').split(';')[0], type, file)
      assert.ok((await res.arrayBuffer()).byteLength > 0, file)
    }
  }
  for (const file of [
    'server.js',
    '.env.local',
    'database.rules.json',
    'package.json',
  ])
    assert.equal((await fetch('http://' + base + '/' + file)).status, 404, file)
})
test('teacher PIN and room access', async (t) => {
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: 'bad' })
  assert.match((await host.next('error')).text, /PIN/)
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  assert.match(code, /^[0-9]{6}$/)
  host.send('start')
  assert.match((await host.next('notice')).text, /2명/)
  const s = await open()
  s.send('join', { name: '<img>', code })
  await s.next('error')
  s.send('join', { name: '토끼', code })
  assert.equal((await s.next('room')).host, false)
  const other = await open()
  other.send('join', { name: '토끼', code })
  await other.next('error')
  host.send('leave')
  await s.next('closed')
})
test('two students play, reconnect, calm, scan and restart', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 })
  const { open } = await setup(t),
    host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const players = [await open(), await open()]
  for (const [i, s] of players.entries()) {
    s.send('join', { name: '토끼' + i, code })
    await s.next('room')
  }
  const playing = players.map((s) => s.next('room', (m) => m.phase === 'play'))
  host.send('start')
  const roles = await Promise.all(playing)
  assert.equal(roles[0].furniture, undefined)
  assert.deepEqual(roles[0].furniture, roles[1].furniture)
  const i = roles.findIndex((p) => p.role === 'hide')
  const find = players[1 - i],
    hide = players[i]
  assert.equal(roles[1 - i].role, 'find')
  const first = await hide.next('frame')
  assert.ok(first.carrot)
  assert.equal(new Set(roles[i].choices).size, 2)
  hide.send('reroll')
  hide.send('choose', { move: roles[i].choices[0] })
  const picked = await hide.next(
    'frame',
    (m) => m.locked && m.chosen === roles[i].choices[0],
  )
  assert.deepEqual(picked.choices, roles[i].choices)
  assert.equal((await find.next('frame')).choices, undefined)
  assert.equal((await find.next('frame')).carrot, undefined)
  hide.send('calm')
  const calm = await hide.next('frame', (m) => m.calm === 0)
  assert.ok(calm.clue >= first.clue + 8)
  hide.close()
  const rejoin = await open()
  rejoin.send('resume', { code, token: roles[i].token })
  const { me, furniture } = await rejoin.next('room')
  assert.deepEqual(furniture, roles[i].furniture)
  assert.equal(me, roles[i].me)
  rejoin.send('move', { x: 400, y: 439 })
  rejoin.send('stop')
  // Aim above the robots so a random last-player hit cannot end the round
  // before the beam frame and the teacher's stop command.
  t.mock.timers.tick(5000)
  find.send('scan', { yaw: 0, pitch: -0.3 })
  await rejoin.next('frame', (m) => m.beam)
  const result = host.next('room', (m) => m.phase === 'end')
  host.send('stop')
  assert.equal((await result).result.total, 1)
  host.send('again')
  assert.equal((await host.next('room')).phase, 'lobby')
})
test('practice contains three hidden bots and cannot be joined', async (t) => {
  const { open } = await setup(t)
  const solo = await open()
  solo.send('solo')
  const { code } = await solo.next('room')
  const frame = await solo.next('frame')
  assert.equal(frame.total, 3)
  assert.equal(frame.actors.length, 24)
  assert.equal(frame.hunter[0], -1)
  solo.send('guess', { id: frame.actors[0][0] })
  const next = await solo.next('frame')
  assert.equal(next.beam, null)
  assert.equal(next.found, 0)
  solo.send('move', { x: 450, y: 439 })
  await solo.next('frame', (m) => m.hunter[1] > 415)
  const join = await open()
  join.send('join', { code, name: '체리' })
  await join.next('error')
})

test('a full class gets one detective, 29 runners and a spectator host', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 })
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const students = await Promise.all(Array.from({ length: 30 }, () => open()))
  await Promise.all(
    students.map(async (s, i) => {
      s.send('join', { code, name: '학생' + i })
      await s.next('room')
    }),
  )
  const extra = await open()
  extra.send('join', { code, name: '추가' })
  assert.match((await extra.next('error')).text, /가득/)
  const ready = [host, ...students].map((s) =>
    s.next('room', (m) => m.phase === 'play'),
  )
  host.send('start')
  const roles = await Promise.all(ready)
  assert.equal(roles[0].role, 'watch')
  assert.equal(roles.filter((m) => m.role === 'find').length, 1)
  const hidden = roles.filter((m) => m.role === 'hide')
  assert.equal(new Set(hidden.map((m) => m.me)).size, 29)
  t.mock.timers.tick(5000)
  const [watch, ...frames] = await Promise.all(
    [host, ...students].map((s) => s.next('frame')),
  )
  const detective = frames[roles.findIndex((role) => role.role === 'find') - 1]
  assert.equal(watch.ghost.length, 30)
  assert.equal(detective.ghost, undefined)
  assert.equal(watch.choices, undefined)
  assert.equal(detective.choices, undefined)
  const all = frames.find((m) => m !== detective).actors
  assert.deepEqual(watch.actors, all)
  assert.equal(all.length, 39)
  const [, x, y] = detective.hunter
  assert.deepEqual(
    detective.actors,
    all.filter(([, ax, ay]) => !fullyOccluded({ x, y }, { x: ax, y: ay })),
  )
  for (const m of frames) {
    assert.equal(m.total, 29)
    assert.ok(!('sheltered' in m))
    if (m !== detective) assert.equal(m.actors.length, 39)
  }
  host.send('stop')
  await host.next('room', (m) => m.phase === 'end')
  host.send('again')
  await host.next('room', (m) => m.phase === 'lobby')
  host.send('settings', { key: 'teacherPlays', value: true })
  await host.next('room', (m) => m.teacherPlays)
  host.send('settings', { key: 'selected', value: 'teacher' })
  await host.next('room', (m) => m.selected === 'teacher')
  host.send('start')
  const full = await host.next('room', (m) => m.phase === 'play')
  assert.equal(full.role, 'find')
  assert.equal(full.roster.length, 30)
  assert.equal((await host.next('frame')).total, 30)
  host.send('stop')
  await host.next('room', m => m.phase === 'end')
  host.send('again')
  await host.next('room', m => m.phase === 'lobby')
  host.send('settings', {key:'mode', value:'props'})
  await host.next('room', m => m.mode === 'props')
  host.send('start')
  const store = await host.next('room', m => m.phase === 'play')
  const {actors} = await students[0].next('frame', m => m.hiding > 0)
  assert.equal(actors.length,30)
  assert.equal(store.furniture.length+actors.length,212)
  for (const [,x,y,,,,,form] of actors) {
    assert.ok(store.furniture.some(b=>b.form===form && Math.hypot(x-b.x,y-b.y)<100))
    assert.ok(reachableStore(store.furniture)({x,y}))
  }
})

test('scan hits nearest visible robot and respects cover, pitch and distance', () => {
  const h = { x: 376, y: 439 },
    near = { x: 400, y: 360 },
    far = { x: 400, y: 130 }
  assert.equal(scan(h, [far, near], 0, 0.2).target, near)
  assert.equal(scan(h, [far], 0, 0.12).blocked, true)
  assert.equal(scan(h, [near], 0, 0.6).target, null)
  assert.equal(scan(h, [near], 0.35, 0.2).target, null)
  assert.equal(
    scan({ x: 46, y: 620 }, [{ x: 70, y: 40 }], 0, 0.06).target,
    null,
  )
})
test('hunter cannot cross a runner, even when pushing against a boundary', () => {
  const hunter = { x: 930, y: 100 },
    runner = { x: 1000, y: 100 }
  for (let i = 0; i < 80; i++) {
    hunter.x += 8
    if (i < 8) runner.x -= 5
    constrain(hunter)
    constrain(runner)
    separate([runner, hunter])
    assert.ok(runner.x - hunter.x > 35.9)
    assert.ok(runner.x <= 1058)
  }
})

import {
  halls, walls,
  inside,
  visible,
  elevation,
  fullyOccluded,
} from './public/museum.js'
const at = (x, z) => ({ x: 400 + x * 20, y: 274 + z * 20, indoor: true })
test('all eight stores and both upper garden routes are connected on foot', () => {
  const queue = [[7, 11]],
    seen = new Set()
  for (let i = 0; i < queue.length; i++) {
    const [x, z] = queue[i]
    const key = x + ',' + z
    if (seen.has(key)) continue
    seen.add(key)
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const a = at(x + dx, z + dz),
        b = inside({ ...a })
      if (a.x === b.x && a.y === b.y && !seen.has([x + dx, z + dz].join(',')))
        queue.push([x + dx, z + dz])
    }
  }
  assert.equal(halls.length, 8)
  for (const edge of ['62,0', '-62,0', '0,38', '0,-38']) assert.ok(seen.has(edge), edge)
  for (const h of halls)
    assert.ok(seen.has([h.x, h.side * (h.depth + 3)].join(',')), h.name)
  for (const z of [10, -10])
    for (let x = -35; x <= -18; x++) assert.ok(seen.has([x, z].join(',')))
  assert.equal(elevation(-32), 4)
  assert.equal(elevation(-26), 2)
  assert.equal(elevation(-20), 0)
})
test('robots stay rendered past pillars, shelf edges and scan range while walls still block scans', () => {
  const hunter = at(8, -3)
  for (let x = 5; x <= 11; x += 0.25)
    assert.equal(fullyOccluded(hunter, at(x, -11)), false)
  assert.equal(visible(hunter, at(8, -11)), false)
  assert.equal(fullyOccluded(at(-47, -17), at(-47, -25)), false)
  assert.equal(fullyOccluded(at(10, 0), at(-40, 0)), true)
  assert.equal(fullyOccluded(at(10, 10), at(-40, 10)), false)
  assert.equal(fullyOccluded(at(-48, 10), at(48, 10)), false)
})
test('bookcases block movement, sight and scans, ramp supports uphill scanning', () => {
  const a = at(-47, -17),
    b = at(-47, -25)
  assert.equal(visible(a, b), false)
  assert.ok(scan(a, [b], 0, 0.2).blocked)
  for (let i = 0; i < 40; i++) {
    a.y -= 5
    inside(a)
  }
  assert.ok(a.y > at(-47, -23).y)
  const h = at(-19, 10),
    t = at(-34, 8.8)
  assert.equal(scan(h, [t], Math.PI / 2, -0.1).target, t)
})
test('museum practice keeps all robot IDs across movement and occlusion', async (t) => {
  const { open } = await setup(t)
  const s = await open()
  s.send('solo', { map: 'museum' })
  assert.equal((await s.next('room')).indoor, true)
  const m = await s.next('frame')
  assert.ok(m.seconds > 230)
  const ids = m.actors.map(([id]) => id)
  assert.equal(new Set(ids).size, 28)
  s.send('move', { x: 455, y: 600 })
  for (let i = 0; i < 8; i++) {
    const next = await s.next('frame')
    assert.deepEqual(
      next.actors.map(([id]) => id),
      ids,
    )
  }
})

test('host controls, student permissions, PIN-free invitation and token revocation', async (t) => {
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const players = []
  for (const name of ['안개', '바다', '구름']) {
    const s = await open()
    s.send('join', { name, code })
    const entry = await s.next('room')
    assert.equal(entry.roster, undefined)
    players.push({ s, token: entry.token })
  }
  const [a, b, c] = players
  a.s.send('settings', { key: 'locked', value: true })
  a.s.send('kick', { id: b.token })
  async function configure(key, value) {
    host.send('settings', { key, value })
    return host.next('room', (m) => m[key] === value)
  }
  const settings = await configure('duration', 120)
  assert.equal(settings.locked, false)
  assert.equal(settings.roster.length, 3)
  assert.ok(!JSON.stringify(settings).includes(b.token))
  await configure('indoor', false)
  await configure('limit', 3)
  await configure('selected', settings.roster[1].id)
  const extra = await open()
  extra.send('join', { code, name: '별' })
  await extra.next('error')
  const play = b.s.next('room', (m) => m.phase === 'play')
  host.send('start')
  const role = await play
  assert.equal(role.role, 'find')
  assert.equal(role.indoor, false)
  assert.ok((await b.s.next('frame')).seconds <= 120)
  host.send('kick', { id: settings.roster[2].id, lock: true })
  await c.s.next('closed')
  await b.s.next('frame', (m) => m.total === 1)
  extra.send('resume', { code, token: c.token })
  await extra.next('error')
  host.send('stop')
  await host.next('room', (m) => m.phase === 'end')
  host.send('again')
  await host.next('room', (m) => m.phase === 'lobby' && m.locked)
  extra.send('join', { code, name: '별' })
  assert.match((await extra.next('error')).text, /잠갔/)
  await configure('locked', false)
  extra.send('join', { code, name: '별' })
  assert.equal((await extra.next('room')).host, false)
})

test('solo hiding has no hunter, deadline or scans and supports actions, calm and resume', async (t) => {
  const { open } = await setup(t)
  for (const map of ['museum', 'station', 'tutorial']) {
    const s = await open()
    s.send('solo', { role: 'hide', map })
    const room = await s.next('room')
    assert.equal(room.role, 'hide')
    assert.equal(room.detective, undefined)
    const m = await s.next('frame')
    assert.equal(m.hunter, null)
    assert.equal(m.seconds, null)
    assert.equal(m.carrot.length, 2)
    assert.equal(m.actors.length, map === 'tutorial' ? 24 : 28)
    s.send('scan', { yaw: 0, pitch: 0.1 })
    s.send('calm')
    const delayed = await s.next('frame', (f) => !f.calm)
    assert.ok(delayed.clue >= m.clue + 9)
    assert.equal(delayed.beam, null)
    const move = room.choices[0]
    s.send('choose', { move })
    s.send('perform')
    const active = await s.next('frame', (f) =>
      f.actors.some(([id, , , act]) => id === room.me && act === move),
    )
    assert.equal(active.calm, 1)
    assert.ok(active.actors.find(([id]) => id === room.me)[5] >= 0)
    assert.deepEqual(active.choices, room.choices)
    assert.equal(active.chosen, move)
    assert.equal(active.locked, true)
    assert.ok(active.charge < 5)
    s.send('reroll')
    const rerolled = await s.next(
      'frame',
      (f) => f.choices[0] !== active.choices[0],
    )
    assert.equal(new Set([...active.choices, ...rerolled.choices]).size, 4)
    s.send('choose', { move })
    const checked = await s.next('frame')
    assert.equal(checked.chosen, rerolled.choices[0])
    const resumed = await open()
    resumed.send('resume', { code: room.code, token: room.token })
    const restored = await resumed.next('room')
    assert.equal(restored.me, room.me)
    assert.deepEqual(restored.choices, rerolled.choices)
    const afterResume = await resumed.next('frame')
    assert.equal(afterResume.hunter, null)
    const actor = afterResume.actors.find(([id]) => id === room.me)
    assert.notEqual(actor[3], move)
    assert.equal(afterResume.performing, false)
    resumed.send('leave')
  }
})

test('a teacher can play both roles with one student, then switch back to watching', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 })
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code, teacherPlays } = await host.next('room')
  assert.equal(teacherPlays, false)
  const student = await open()
  student.send('join', { code, name: '하늘' })
  await student.next('room')
  student.send('settings', { key: 'teacherPlays', value: true })
  student.send('start')
  host.send('start')
  assert.match((await host.next('notice')).text, /2명/)
  const set = async (key, value) => {
    host.send('settings', { key, value })
    return host.next('room', (m) => m[key] === value)
  }
  await set('teacherPlays', true)
  await set('selected', 'teacher')
  host.send('start')
  const detective = await host.next('room', (m) => m.phase === 'play')
  assert.equal(detective.role, 'find')
  assert.equal(detective.me, -1)
  assert.equal(detective.roster.length, 1)
  assert.equal((await student.next('frame')).total, 1)
  host.send('settings', { key: 'teacherPlays', value: false })
  const blind = await host.next('frame')
  assert.equal(blind.blind,5)
  assert.deepEqual(blind.actors,[])
  host.send('move', { x: 455, y: 400 })
  host.send('scan', {yaw:0,pitch:0.1})
  t.mock.timers.tick(4999)
  const last = await host.next('frame', m=>m.blind===1)
  assert.equal(last.beam,null)
  assert.deepEqual(last.hunter,blind.hunter)
  assert.deepEqual(last.actors,[])
  t.mock.timers.tick(1)
  const ready = await host.next('frame', m=>!m.blind)
  assert.ok(ready.actors.length)
  host.send('move', { x: 455, y: 400 })
  await host.next('frame', (m) => m.hunter[3] === 'walk')
  host.send('stop')
  const end = await host.next('room', (m) => m.phase === 'end')
  assert.equal(end.teacherPlays, true)
  host.send('again')
  await host.next('room', (m) => m.phase === 'lobby')
  await set('selected', null)
  host.send('start')
  const runner = await host.next('room', (m) => m.phase === 'play')
  assert.equal(runner.role, 'hide')
  assert.equal(runner.detective, '하늘')
  assert.equal(runner.choices.length, 2)
  host.send('choose', { move: runner.choices[1] })
  await host.next('frame', (m) => m.chosen === runner.choices[1])
  host.send('stop')
  const result = await host.next('room', (m) => m.phase === 'end')
  assert.equal(result.result.scores[0].name, '선생님')
  host.send('again')
  await host.next('room', (m) => m.phase === 'lobby')
  await set('selected', 'teacher')
  const watching = await set('teacherPlays', false)
  assert.equal(watching.selected, null)
  host.send('settings', { key: 'selected', value: 'teacher' })
  await host.next('notice')
  host.send('start')
  assert.match((await host.next('notice')).text, /2명/)
})

test('held motion loops at zero and releases without storing extra time', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 })
  const { open } = await setup(t)
  const player = await open()
  player.send('solo', { role: 'hide' })
  const room = await player.next('room')
  t.mock.timers.tick(3000)
  player.send('perform')
  const start = await player.next('frame', (f) => f.performing)
  assert.equal(start.charge, 20)
  t.mock.timers.tick(4000)
  const held = await player.next('frame', (f) => f.charge === 0)
  assert.equal(held.performing, true)
  assert.equal(held.actors.find(([id]) => id === room.me)[3], start.chosen)
  player.send('release')
  await player.next('frame', (f) => !f.performing)
  t.mock.timers.tick(1500)
  const refill = await player.next('frame', (f) => f.charge > 0)
  assert.equal(refill.charge, 10)
  player.send('leave')
})

test('team markers, sprint, bunny jump, full gauge and last 15 seconds use server time', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 })
  const advance = (ms) => t.mock.timers.tick(ms)
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const players = await Promise.all([open(), open(), open()])
  for (const [i, p] of players.entries()) {
    p.send('join', { code, name: '친구' + i })
    await p.next('room')
  }
  host.send('settings', { key: 'duration', value: 60 })
  const lobby = await host.next('room', (m) => m.duration === 60)
  host.send('settings', { key: 'selected', value: lobby.roster[0].id })
  await host.next('room', (m) => !!m.selected)
  const ready = players.map((p) => p.next('room', (m) => m.phase === 'play'))
  host.send('start')
  const [, one, two] = await Promise.all(ready)
  const [hunter, a, b] = players
  const self = (m, id) => m.actors.find((row) => row[0] === id)
  assert.deepEqual((await a.next('frame')).allies, [two.me])
  assert.deepEqual((await b.next('frame')).allies, [one.me])
  assert.equal((await hunter.next('frame')).allies, undefined)
  assert.equal((await host.next('frame')).allies, undefined)
  advance(5000)
  hunter.send('run')
  hunter.send('move', { x: 455, y: 400 })
  const fast = await hunter.next('frame', (m) => m.running)
  assert.equal(fast.hunter[3], 'run')
  assert.equal(fast.stamina, 100)
  advance(5000)
  const tired = await hunter.next('frame', (m) => m.seconds === 50)
  assert.equal(tired.running, false)
  assert.equal(tired.exhausted, true)
  assert.equal(tired.stamina, 0)
  hunter.send('halt')
  hunter.send('walk')
  advance(2000)
  const rested = await hunter.next('frame', (m) => m.seconds === 48)
  assert.equal(rested.stamina, 25)
  assert.equal(rested.exhausted, false)
  a.send('run')
  advance(1000)
  const idle = await a.next('frame', (m) => m.seconds === 47)
  assert.equal(idle.stamina, 100)
  assert.equal(idle.running, false)
  a.send('walk')
  a.send('perform')
  const early = await a.next(
    'frame',
    (m) => self(m, one.me)[3] === one.choices[0],
  )
  assert.equal(self(early, one.me)[6], false)
  assert.equal(early.performing, true)
  assert.equal(early.charge, 86)
  assert.deepEqual(early.choices, one.choices)
  a.send('choose', { move: one.choices[1] })
  assert.equal((await a.next('frame')).chosen, one.choices[0])
  advance(1000)
  const held = await a.next('frame', (m) => m.seconds === 46)
  assert.equal(held.charge, 66)
  assert.equal(self(held, one.me)[3], one.choices[0])
  a.send('release')
  const stopped = await a.next('frame', (m) => !m.performing)
  assert.notEqual(self(stopped, one.me)[3], one.choices[0])
  assert.equal(stopped.charge, held.charge)
  advance(1000)
  const refilled = await a.next('frame', (m) => m.seconds === 45)
  assert.equal(refilled.charge, 73)
  const big = await b.next('frame', (m) => m.seconds === 45)
  assert.equal(self(big, two.me)[3], two.choices[0])
  assert.equal(self(big, two.me)[6], true)
  advance(5000)
  const signal = await a.next('frame', (m) => m.signal === 5)
  assert.equal(signal.signal, 5)
  a.send('bunnyJump')
  a.send('bunnyJump')
  const success = await a.next('frame', (m) => m.jumped)
  assert.equal(success.charge, signal.charge)
  assert.deepEqual(success.choices, one.choices)
  assert.equal(success.locked, true)
  assert.equal(self(success, one.me)[3], 'bunnyJump')
  assert.equal(self(success, one.me)[6], false)
  advance(1000)
  const crowd = await b.next('frame', (m) => m.signal === 4)
  assert.notEqual(self(crowd, one.me)[3], 'bunnyJump')
  a.send('bunnyJump')
  assert.ok(crowd.actors.filter((row) => row[3] === 'bunnyJump').length > 20)
  advance(1000)
  const repeat = await a.next('frame', (m) => m.signal === 3)
  assert.notEqual(self(repeat, one.me)[3], 'bunnyJump')
  advance(3000)
  b.send('bunnyJump')
  const missed = await b.next('frame', (m) => m.seconds === 35)
  assert.equal(missed.signal, 0)
  assert.equal(missed.jumped, false)
  assert.notEqual(self(missed, two.me)[3], 'bunnyJump')
  assert.equal(missed.charge, crowd.charge)
  advance(4999)
  const firstHalf = await a.next('frame', (m) => m.seconds === 31)
  assert.deepEqual(firstHalf.choices, one.choices)
  advance(1)
  const half = await a.next('frame', (m) => m.secondHalf)
  assert.equal(half.locked, false)
  assert.equal(new Set([...half.choices, ...one.choices]).size, 4)
  a.send('choose', { move: half.choices[0] })
  const picked = await a.next('frame', (m) => m.locked)
  assert.equal(picked.chosen, half.choices[0])
  a.send('choose', { move: half.choices[1] })
  a.send('reroll')
  // The randomized gauge can take up to 16.5s. After 10s the new
  // gesture is either already playing or ready for manual activation.
  advance(10000)
  const readyFrame = await a.next('frame', (m) => m.seconds === 20)
  if (self(readyFrame, one.me)[3] !== half.choices[0]) {
    assert.ok(readyFrame.charge >= 50)
    a.send('perform')
    await a.next('frame', (m) => self(m, one.me)[3] === half.choices[0])
  }
  advance(4700)
  const later = await a.next('frame', (m) => m.seconds === 16)
  assert.equal(later.chosen, half.choices[0])
  assert.deepEqual(later.choices, half.choices)
  const shoot = () => hunter.send('scan', { yaw: 0, pitch: -0.3 })
  shoot()
  const shot = await hunter.next('frame', (m) => m.beam)
  assert.equal(shot.rapid, false)
  assert.equal(shot.cooldown, 1)
  advance(300)
  shoot()
  const rapid = await hunter.next(
    'frame',
    (m) => m.beam?.until > shot.beam.until,
  )
  assert.equal(rapid.seconds, 15)
  assert.equal(rapid.rapid, true)
  assert.equal(rapid.cooldown, 0)
  advance(250)
  shoot()
  await hunter.next('frame', (m) => m.beam?.until > rapid.beam.until)
})
import { lanes, speedFactor, stationArea } from './public/station.js'
test('station lanes and rooms connect, with independent cover and speed rules', () => {
  const deck = (x, z) => ({ ...at(x, z), station: true })
  const queue = [[3, 14]]
  const seen = new Set()
  for (const [x, z] of queue) {
    const key = [x, z].join(',')
    if (seen.has(key)) continue
    seen.add(key)
    for (const [u, v] of [
      [x - 1, z],
      [x + 1, z],
      [x, z - 1],
      [x, z + 1],
    ]) {
      const p = deck(u, v)
      const q = inside({ ...p })
      if (q.x === p.x && q.y === p.y && !seen.has([u, v].join(',')))
        queue.push([u, v])
    }
  }
  assert.equal(lanes.length, 4)
  for (const lane of lanes) {
    const { x, z } = lane
    assert.ok(seen.has([x, z].join(',')))
    assert.equal(speedFactor(deck(x, z)), 1.5)
    assert.equal(speedFactor(at(x, z)), 1)
    assert.equal(speedFactor(deck(x, 0)), 1)
    assert.equal(visible(deck(x - 15, z), deck(x + 15, z)), true)
    assert.ok(seen.has([x, 2 * z].join(',')), stationArea(x, 2 * z))
  }
  assert.ok(seen.has('-26,0')) // The mall ramp wall must not exist on this deck.
  assert.equal(visible(deck(0, 10), deck(0, -6)), false)
  assert.equal(scan(deck(0, 10), [deck(0, -6)], 0, 0.13).blocked, true)
  assert.equal(visible(deck(-26, 4), deck(-26, -4)), true)
})

test('teacher can run the station and then return to the mall', async (t) => {
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const student = await open()
  student.send('join', { code, name: '별이' })
  await student.next('room')
  host.send('settings', { key: 'teacherPlays', value: true })
  await host.next('room', (m) => m.teacherPlays)
  host.send('settings', { key: 'map', value: 'station' })
  await student.next('room', (m) => m.station && m.indoor)
  host.send('start')
  const play = await student.next('room', (m) => m.phase === 'play')
  assert.equal(play.station, true)
  const frame = await student.next('frame')
  assert.equal(frame.hunter[2], 554)
  host.send('stop')
  await host.next('room', (m) => m.phase === 'end')
  host.send('again')
  await host.next('room', (m) => m.phase === 'lobby')
  host.send('settings', { key: 'map', value: 'museum' })
  await student.next('room', (m) => m.indoor && !m.station)
  host.send('start')
  const mall = await student.next('frame')
  assert.equal(mall.hunter[2], 479)
})

test('two detectives have independent views, inputs and scan timers', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000000 })
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const players = []
  for (const name of ['가', '나', '다']) {
    const s = await open()
    players.push(s)
    s.send('join', { code, name })
    await s.next('room')
  }
  host.send('settings', { key: 'hunterCount', value: 3 })
  const lobby = await host.next('room', (m) => m.hunterCount === 3)
  host.send('start')
  await host.next('notice')
  host.send('settings', { key: 'hunterCount', value: 2 })
  host.send('settings', { key: 'selected', value: lobby.roster[0].id })
  await host.next('room', (m) => m.selected === lobby.roster[0].id)
  const ready = players.map((s) => s.next('room', (m) => m.phase === 'play'))
  host.send('start')
  const roles = await Promise.all(ready)
  assert.equal(roles[0].me, -1)
  const second = players[roles.findIndex((m) => m.me === -2)]
  const runner = players[roles.findIndex((m) => m.role === 'hide')]
  const first = players[0]
  assert.equal((await second.next('frame')).blind,5)
  assert.equal((await first.next('frame')).blind,5)
  t.mock.timers.tick(5000)
  const view = await second.next('frame')
  assert.equal(view.hunter[0], -2)
  assert.equal(view.otherHunters[0][0], -1)
  assert.equal(view.total, 1)
  first.send('scan', { yaw: 0, pitch: -0.3 })
  assert.equal((await first.next('frame', (m) => m.beam)).beam.source, -1)
  assert.equal((await second.next('frame')).cooldown, 0)
  second.send('scan', { yaw: 1, pitch: -0.3 })
  assert.equal((await second.next('frame', (m) => m.beam)).beam.source, -2)
  first.send('leave')
  const after = await runner.next('frame', (m) => m.otherHunters.length === 0)
  assert.equal(after.hunter[0], -2)
  host.send('stop')
  await host.next('room', (m) => m.phase === 'end')
})

test('only a midpoint draw can offer a prop, always as an optional second card', () => {
  assert.equal(propMotions.length, 6)
  for (let n = 0; n < 5; n++) {
    const actor = {}
    const roll = (limit) => {
      assert.equal(limit, 5)
      return n
    }
    deal(actor, false, roll, () => 1)
    const first = actor.choices
    assert.ok(first.every((m) => regularMotions.includes(m)))
    deal(actor, true, roll, () => 1)
    assert.equal(new Set([...first, ...actor.choices]).size, 4)
    assert.equal(actor.chosen, actor.choices[0])
    assert.ok(regularMotions.includes(actor.chosen))
    assert.equal(propMotions.includes(actor.choices[1]), n === 0)
  }
})

test('infection switches teams and enforces the delay even during rapid scans', () => {
  const now = Date.now()
  const host = { name: '가', hunter: { id: -1, x: 376, y: 439, lastScan: 0 } }
  const actor = { id: 3, name: '나', special: true, x: 400, y: 360, collected: 0 }
  const other = { ...actor, id: 4, name: '다', x: 50 }
  const player = { name: actor.name, actor }
  const room = {
    host, players: [player, { name: other.name, actor: other }],
    actors: [actor, other], detectives: [host], selectedIds: [null], mode: 'infection',
    started: now - 50000, end: now + 10000, phase: 'play', total: 2, found: 0, miss: 0,
  }
  host.room = player.room = room
  const shot = { cmd: 'scan', yaw: 0, pitch: 0.2 }
  handle({ user: host }, shot)
  assert.equal(room.found, 1)
  assert.equal(player.actor, undefined)
  assert.equal(room.detectives[1], player)
  assert.ok(player.hunter.readyAt >= now + 5000)
  handle({ user: player }, shot)
  handle({ user: player }, { cmd: 'move', x: 40, y: 50 })
  assert.equal(player.hunter.lastScan, 0)
  assert.equal(player.hunter.tx, actor.x)
  player.hunter.readyAt = 0
  handle({ user: player }, shot)
  assert.ok(player.hunter.lastScan >= now)
  room.end = now - 1
  handle({ user: player }, shot)
  assert.deepEqual(room.result.champions, ['다'])
})

test('rescue uses a dedicated island and restores the previous classroom map', async (t) => {
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  host.send('settings', { key: 'map', value: 'station' })
  await host.next('room', (m) => m.station)
  host.send('settings', { key: 'mode', value: 'rescue' })
  const room = await host.next('room', (m) => m.mode === 'rescue')
  assert.equal(room.indoor, false)
  assert.equal(room.station, false)
  for (const name of ['하나', '두리', '세리']) {
    const s = await open()
    s.send('join', { code, name })
    await s.next('room')
    if (name === '두리') {
      host.send('start')
      await host.next('notice', (m) => m.text.includes('구출'))
    }
  }
  host.send('start')
  assert.equal((await host.next('frame')).total, 2)
  host.send('stop')
  await host.next('room', (m) => m.phase === 'end')
  host.send('again')
  await host.next('room', (m) => m.phase === 'lobby')
  host.send('settings', { key: 'mode', value: 'classic' })
  assert.equal((await host.next('room', (m) => m.mode === 'classic')).station, true)
})

test('both switches require uninterrupted time and only release one captive together', () => {
  const helpers = pads.map(([x, y]) => ({ ws: {}, actor: { x, y } }))
  const first = { caught: 100, period: 15000 }
  const second = { caught: 300, period: 15000 }
  const room = { host: {}, players: helpers, actors: [second, first], found: 2, rescues: 0 }
  rescueTick(room, 500)
  for (const p of helpers) p.actor.x += 90
  rescueTick(room, 1600)
  for (const p of helpers) p.actor.x -= 90
  rescueTick(room, 1700)
  rescueTick(room, 6699)
  assert.equal(room.found, 2)
  rescueTick(room, 6700)
  assert.equal(first.caught, 0)
  assert.equal(first.safeUntil, 10700)
  assert.equal(second.caught, 300)
  assert.equal(room.found, 1)
  assert.equal(room.rescues, 1)
  assert.equal(helpers[0].actor.saves, 1)
  assert.ok(islandCamera(400, 174, 0, 100) < 0.4)
  assert.ok(scan({x:376,y:415,rescue:true}, [{x:400,y:140}], 0, 0.14).blocked)
})

test('ghost roster is private, cannot move the captive and disappears after rescue', () => {
  const [host, hunter, captive, helper] = ['선생님', '가', '나', '다'].map((name) => {
    const p = { name, id: name }
    p.ws = { user: p, readyState: 1, send: (msg) => { p.last = JSON.parse(msg) } }
    return p
  })
  const room = {
    host, players: [hunter, captive, helper], phase: 'lobby', selectedIds: [hunter.id],
    mode: 'rescue', hunterCount: 1, indoor: false,
  }
  for (const p of [host, ...room.players]) p.room = room
  handle(host.ws, { cmd: 'start' })
  const now = room.started
  captive.actor.caught = now
  room.found = 1
  Object.assign(helper.actor, { x: pads[0][0], y: pads[0][1], tx: pads[0][0], ty: pads[0][1] })
  const target = captive.actor.tx
  handle(captive.ws, { cmd: 'move', x: 100, y: 200 })
  assert.equal(captive.actor.tx, target)
  tick(room, now)
  assert.deepEqual(captive.last.ghost, [[-1, '가'], [helper.actor.id, '다']])
  assert.deepEqual(host.last.ghost, captive.last.ghost)
  for (const p of [hunter, helper]) assert.equal(p.last.ghost, undefined)
  assert.ok(!captive.last.actors.some(([id]) => id === captive.actor.id))
  tick(room, now + 1500)
  assert.equal(helper.last.rescueSeconds, 3)
  assert.equal(helper.last.rescueProgress, 50)
  tick(room, now + 2999)
  assert.equal(room.found, 1)
  tick(room, now + 3000)
  assert.equal(helper.last.rescueSeconds, 5)
  assert.equal(captive.last.ghost, undefined)
  assert.ok(captive.last.actors.some(([id]) => id === captive.actor.id))
})

test('festival supports two teacher picks, duplicate rejection and map restoration', async (t) => {
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const students = []
  for (const name of ['봄', '여름', '가을']) {
    const player = await open()
    students.push(player)
    player.send('join', { code, name })
    await player.next('room')
  }
  const setting = (key, value, slot) => host.send('settings', { key, value, slot })
  setting('map', 'festival')
  const lobby = await host.next('room', (m) => m.festival)
  assert.equal(lobby.indoor, false)
  setting('mode', 'rescue')
  assert.equal((await host.next('room', (m) => m.mode === 'rescue')).festival, false)
  setting('mode', 'infection')
  const restored = await host.next('room', (m) => m.mode === 'infection')
  assert.equal(restored.festival, true)
  const [first, , last] = lobby.roster
  setting('hunterCount', 2)
  setting('selected', last.id, 0)
  setting('selected', last.id, 1)
  await host.next('notice')
  setting('selected', first.id, 1)
  const pinned = await host.next('room', (m) => m.selectedIds[1] === first.id)
  assert.deepEqual(pinned.selectedIds, [last.id, first.id])
  const roles = students.map((p) => p.next('room', (m) => m.phase === 'play'))
  host.send('start')
  const started = await Promise.all(roles)
  assert.deepEqual(started.map((m) => m.role), ['find', 'hide', 'find'])
  assert.ok(started.every((m) => m.festival && !m.selectedIds))
})

test('festival and rescue maps keep every lane connected around solid cover', () => {
  for (const cover of [festival, island]) {
    const free = new Set()
    const night = cover === festival
    const w = gardenWidth*10-25
    const d = gardenDepth*10-25
    for (let x = 400-w; x <= 400+w; x += 5)
      for (let y = 274-d; y <= 274+d; y += 5) {
        const point = constrain({ x, y, festival: night, rescue: !night })
        if (point.x === x && point.y === y) free.add(x * 2000 + y)
      }
    const queue = [free.values().next().value]
    free.delete(queue[0])
    for (const p of queue)
      for (const d of [5, -5, 10000, -10000])
        if (free.delete(p+d)) queue.push(p+d)
    assert.equal(free.size, 0)
  }
  assert.ok(scan({ festival: true, x: 376, y: 450 }, [{x: 400, y: 128}], 0, 0.12).blocked)
  assert.equal(island.length-1+candyWalls.length, 26)
  assert.equal(pads.length, 2)
  for (const [px, y] of pads) {
    for (let x = 400-gardenWidth*10+25; x <= 400+gardenWidth*10-25; x+=5) {
      const point = constrain({ x, y, rescue: true })
      assert.ok(point.x === x && point.y === y)
    }
    const helper = { ws: {}, actor: { x: px, y } }
    const friend = { caught: 100, period: 15000 }
    const room = { host: {}, players: [helper], actors: [friend], found: 1, rescues: 0 }
    rescueTick(room, 500)
    rescueTick(room, 5500)
    assert.equal(friend.caught, 0)
    assert.equal(Math.sign(friend.x-400), Math.sign(px-400))
  }
})

test('festival is available for solo ghost-free practice in both roles', async (t) => {
  const { open } = await setup(t)
  for (const role of ['find', 'hide']) {
    const p = await open()
    p.send('solo', { map: 'festival', role })
    const room = await p.next('room', (m) => m.phase === 'play')
    assert.equal(room.festival, true)
    assert.equal(room.role, role)
    assert.equal((await p.next('frame')).ghost, undefined)
  }
})

test('a teacher can pin five detectives, leaving a vacancy on departure', async (t) => {
  const { open } = await setup(t)
  const host = await open()
  host.send('create', { pin: process.env.TEACHER_PIN })
  const { code } = await host.next('room')
  const students = []
  for (let i = 0; i < 7; i++) {
    const player = await open()
    students.push(player)
    player.send('join', { code, name: '학생' + i })
    await player.next('room')
  }
  host.send('settings', { key: 'hunterCount', value: 5 })
  const lobby = await host.next('room', (m) => m.hunterCount === 5)
  const ids = lobby.roster.slice(0, 5).map((p) => p.id)
  ids.forEach((value, slot) => host.send('settings', { key: 'selected', slot, value }))
  const ready = await host.next('room', (m) => m.selectedIds.every(Boolean))
  assert.deepEqual(ready.selectedIds, ids)
  students[2].send('leave')
  const after = await host.next('room', (m) => m.roster.length === 6)
  assert.deepEqual(after.selectedIds, [ids[0], ids[1], null, ids[3], ids[4]])
  host.send('start')
  const playing = await host.next('room', (m) => m.phase === 'play')
  assert.equal(new Set(playing.detectives).size, 5)
  for (const i of [0,1,3,4]) assert.ok(playing.detectives.includes('학생' + i))
})

test('festival bridges cross the pond, stalls block scans and water does not', () => {
  for (const z of bridges)
    for (let x = 28; x <= 40; x += 0.5) {
      const point = { x: 400+x*20, y: 274+z*20, festival: true }
      assert.deepEqual(constrain({ ...point }), point)
    }
  const pond = {x: 1080, y: 434, festival: true}
  assert.notDeepEqual(constrain({ ...pond }), pond)
  const target = {x:1200,y:-146}
  assert.equal(scan({x:960,y:-170,festival:true}, [target], -Math.PI/2, 0.13).target, target)
  const stall = gardenBarriers.find(b => b.kind === 'stall')
  const h = { x: stall.x-24, y: stall.y+100, festival: true }
  assert.ok(scan(h, [{x:stall.x,y:stall.y-100}],0,0.16).blocked)
})

test('outdoor fences hold runners, hunters, crowd pushes and both camera booms', () => {
  for (const cover of [festival, island]) {
    const map = { festival: cover === festival, rescue: cover === island }
    for (const dir of [-1, 1]) {
      for (const [dx, dy] of [[dir, 0], [0, dir]]) {
        const x = 400 + dx*(gardenWidth*10-22)
        const y = 274 + dy*(gardenDepth*10-22)
        const runner = { ...map, x, y }
        const hunter = { ...map, x:x-20*dx, y:y-20*dy }
        for (let i=0; i<25; i++) {
          moveBody(runner, dx*9, dy*9)
          moveBody(hunter, dx*12, dy*12)
          separate([runner, hunter])
          for (const p of [runner, hunter]) {
            assert.ok(Math.abs(p.x-400) <= gardenWidth*10-22)
            assert.ok(Math.abs(p.y-274) <= gardenDepth*10-22)
          }
        }
        for (const length of [90, 130]) {
          const t = islandCamera(x, y, dx*length, dy*length, cover)
          assert.ok(t > 0 && t*length < 22)
        }
      }
    }
  }
})

test('long moves cannot tunnel through festival or candy structures, and gifts block scans', () => {
  for (const night of [true, false]) {
    const map = {festival:night, rescue:!night}
    const walls = night ? gardenBarriers : candyWalls
    const circles = night ? festival : island
    for (const b of [...walls, ...circles.map(([x,y,w]) => ({x,y,w,d:w}))]) {
      for (const sign of [1,-1]) {
        const p = { ...map, x:b.x+sign*(b.w+21), y:b.y }
        moveBody(p, -sign*(2*b.w+80), 0)
        assert.ok((p.x-b.x)*sign >= b.w+17.9)
        const q = { ...map, x:b.x, y:b.y+sign*(b.d+21) }
        moveBody(q, 0, -sign*(2*b.d+80))
        assert.ok((q.y-b.y)*sign >= b.d+17.9)
      }
    }
  }
  const gift = candyWalls.find(b => b.kind === 'gift')
  const hunter = {x:gift.x-24, y:gift.y+120, rescue:true}
  const hit = scan(hunter, [{x:gift.x,y:gift.y-110}], 0, 0.13)
  assert.ok(hit.blocked && !hit.target)
})

test('held sprint keeps a steady stride between input packets and stops on release or timeout', () => {
  for (const hunter of [true,false]) {
    const body = {id:hunter ? -1 : 0, x:400, y:560, tx:400, ty:560}
    const host = hunter ? {hunter:body} : {actor:body}
    const now = Date.now()
    const room = {
      host, players:[], solo:true, phase:'play', mode:'classic', started:now, end:null,
      actors:hunter ? [] : [body], detectives:hunter ? [host] : [], nextSignal:now+20000,
    }
    host.room = room
    const send = (cmd) => handle({user:host}, {cmd, x:1, y:0})
    send('run')
    send('steer')
    for (let i=1; i<=5; i++) {
      tick(room, now+65*i)
      assert.equal(body.gait, 'run')
      assert.equal(body.x, 400+i*(hunter ? 12 : 9))
    }
    const x = body.x
    tick(room, body.direction.until)
    assert.equal(body.x, x)
    assert.equal(body.gait, '')
    send('steer')
    send('halt')
    tick(room, now+400)
    assert.equal(body.direction, null)
    assert.equal(body.x, x)
  }
})

test('hard offers a prop on four of five rolls at both selections without repeating cards', () => {
  assert.equal(propMotions.length, 6)
  for (let n = 0; n < 5; n++) {
    const actor = { hard: true }
    for (const midpoint of [false, true]) {
      const previous = actor.choices ?? []
      let rolls = 0
      deal(actor, midpoint, limit => {
        assert.equal(limit, 5)
        rolls++
        return n
      }, () => 1)
      assert.equal(rolls, 1)
      assert.equal(actor.choices.filter(m => propMotions.includes(m)).length, n < 4 ? 1 : 0)
      assert.ok(actor.choices.some(m => regularMotions.includes(m)))
      assert.equal(new Set([...previous, ...actor.choices]).size, previous.length + 2)
      assert.equal(actor.chosen, actor.choices[0])
    }
  }
})

test('difficulty is set by the teacher in the lobby and available in practice', async t => {
  const { open } = await setup(t)
  const teacher = await open(), student = await open(), solo = await open()
  teacher.send('create', {pin:process.env.TEACHER_PIN})
  const lobby = await teacher.next('room')
  assert.equal(lobby.difficulty, 'normal')
  student.send('join', {code:lobby.code, name:'하늘'})
  await student.next('room')
  student.send('settings', {key:'difficulty', value:'hard'})
  teacher.send('settings', {key:'teacherPlays', value:true})
  assert.equal((await teacher.next('room', r => r.teacherPlays)).difficulty, 'normal')
  teacher.send('settings', {key:'difficulty', value:'hard'})
  await student.next('room', r => r.difficulty === 'hard')
  teacher.send('start')
  assert.equal((await student.next('room', r => r.phase === 'play')).difficulty, 'hard')
  teacher.send('settings', {key:'difficulty', value:'normal'})
  teacher.send('stop')
  assert.equal((await teacher.next('room', r => r.phase === 'end')).difficulty, 'hard')
  solo.send('solo', {role:'hide', difficulty:'hard'})
  assert.equal((await solo.next('room')).difficulty, 'hard')
})

test('only prop mode deals transformations and both cards are new furniture', () => {
  for (const hard of [true,false]) for (const midpoint of [true,false]) {
    for (let n=0; n<5; n++) {
      const actor = {hard}
      deal(actor, midpoint, () => n)
      assert.ok(!actor.choices.some(m=>disguises.includes(m)))
      assert.equal(actor.choices.some(m=>propMotions.includes(m)), hard ? n<4 : midpoint && n===0)
      const prop = {hard, propMode:true, form:'radio', choices:['planter','bookshelf']}
      deal(prop, midpoint)
      assert.equal(new Set([...prop.choices, 'radio','planter','bookshelf']).size, 5)
      assert.ok(prop.choices.every(m=>disguises.includes(m)))
      assert.equal(prop.form,'radio')
    }
  }
})

test('a disguise survives release, walking, jumping and midpoint until the next choice', () => {
  const now = Date.now()
  const a = { id:0, x:400, y:560, tx:400, ty:560, special:true,
    propMode:true, choices:['armchair','radio'], period:15000, clue:now+60000 }
  const host = {hunter:{id:-1,x:400,y:740,tx:400,ty:740}}
  const player = {actor:a}
  const room = {host, players:[player], actors:[a], detectives:[host], started:now-29500,
    end:now+30500, phase:'play', mode:'props', nextSignal:now+20000, signalEnd:0}
  for (const p of [host,player]) {
    p.room = room
    p.ws = {user:p,readyState:1,send:msg=>{p.frame=JSON.parse(msg)}}
  }
  const send = (cmd,move) => handle(player.ws,{cmd,move})
  send('choose','armchair')
  send('perform')
  assert.ok(!a.perform)
  send('release')
  send('calm')
  assert.equal(a.clue,now+60000)
  a.tx+=60
  tick(room,now+100)
  assert.equal(host.frame.actors[0][3],'walk')
  assert.equal(host.frame.actors[0][7],'armchair')
  send('bunnyJump')
  tick(room,now+250)
  assert.notEqual(player.frame.actors[0][3],'bunnyJump')
  assert.equal(player.frame.actors[0][7],'armchair')
  tick(room,now+1500)
  assert.equal(player.frame.secondHalf,true)
  assert.equal(player.frame.locked,false)
  assert.equal(host.frame.actors[0][7],'armchair')
  send('choose','armchair')
  assert.equal(a.form,'armchair')
  const other = a.choices[1]
  send('choose',other)
  tick(room,now+1600)
  assert.equal(host.frame.actors[0][7],other)
  assert.equal(a.form,other)
})

// Mark cells where a full player fits and flood from the central concourse.
function reachableStore(furniture) {
  const width=257, depth=161
  const cells=new Uint8Array(width*depth)
  for (const b of [...walls,...furniture]) {
    const x=b.x+880, y=b.y+526
    const left=Math.max(0,Math.ceil((x-b.w-18)/10))
    const right=Math.min(width-1,Math.floor((x+b.w+18)/10))
    for(let j=Math.max(0,Math.ceil((y-b.d-18)/10));j<=Math.min(depth-1,(y+b.d+18)/10);j++)
      cells.fill(1,j*width+left,j*width+right+1)
  }
  const queue=[100*width+128]
  for(const i of queue)
    for(const j of [i-width,i+width,i-1,i+1])
      if (cells[j]===0) {
        cells[j]=2
        queue.push(j)
      }
  return ({x,y})=>cells[Math.round((y+526)/10)*width+Math.round((x+880)/10)]===2
}

test('themed prop displays have reachable hiding places with two local matching cards', () => {
  for (const mode of ['classic','rescue','infection']) assert.deepEqual(furnish({mode}),[])
  for (let trial=0;trial<8;trial++) {
    const map = {mode:'props',indoor:true}
    const vacancies = []
    const furniture = furnish(map,vacancies)
    assert.equal(vacancies.length,44)
    assert.equal(furniture.length,176)
    assert.equal(disguises.length,22)
    for(const form of disguises)
      assert.ok(furniture.filter(b=>b.form===form).length>=3,form)
    // Even with all the other hiding spots filled, each starter can escape.
    const filled=vacancies.map(b=>({...b,w:18,d:18}))
    for (const [index,spot] of vacancies.entries()) {
      const reachable=reachableStore([...furniture,...filled.filter((_,i)=>i!==index)])
      const {x,y,angle}=spot
      assert.ok(reachable(spot),JSON.stringify(spot))
      const a={...map,x,y,propMode:true,furniture}
      deal(a)
      assert.equal(new Set(a.choices).size,2)
      for(const form of a.choices)
        assert.ok(furniture.some(b=>b.form===form && Math.hypot(x-b.x,y-b.y)<100))
      const dx=48*Math.round(Math.sin(angle)),dy=48*Math.round(Math.cos(angle))
      moveBody(a,dx,dy)
      constrain(a)
      assert.deepEqual([a.x,a.y],[x+dx,y+dy])
    }
    const all=[...furniture,...vacancies]
    for(const [i,b] of all.entries()) {
      const p=constrain({...map,x:b.x,y:b.y},32)
      assert.deepEqual([p.x,p.y],[b.x,b.y])
      for(const other of all.slice(i+1))
        assert.ok(Math.max(Math.abs(b.x-other.x),Math.abs(b.y-other.y))>=40)
    }
  }
})

test('all prop forms and their copies have identical scan footprints',()=>{
  const hunter={x:376,y:480,indoor:true}
  for (const form of disguises) {
    const item={x:400,y:380,form}
    const actor={...item,special:true}
    const real=scan({...hunter,furniture:[item]},[],0,0.3)
    const copy=scan(hunter,[actor],0,0.3)
    assert.equal(real.target,item,form)
    assert.equal(copy.target,actor,form)
    assert.equal(real.y,copy.y)
    assert.equal(real.height,copy.height)
  }
})

test('ordinary furniture attracts the same scan as a disguised player and shields targets behind it', () => {
  const chair = {x:400,y:510,form:'armchair'}
  const player = {...chair,special:true}
  const h = {x:376,y:610}
  const real = scan({...h,furniture:[chair]},[{...player,y:420}],0,0.2)
  const disguised = scan(h,[player],0,0.2)
  assert.equal(real.target,chair)
  assert.equal(disguised.target,player)
  assert.equal(real.y,disguised.y)
})

test('camping warning resets outside seven metres and relocates to the safest available site', () => {
  const [x,y] = pads[0]
  const h = {x:x+140,y}
  const other = {x:1240,y:874}
  const room = {host:{},players:[],actors:[],detectives:[h,other].map(hunter=>({hunter,ws:{}}))}
  rescueTick(room,0)
  rescueTick(room,7999)
  assert.equal(h.padWarning,undefined)
  rescueTick(room,8000)
  assert.deepEqual(h.padWarning,{label:'A',seconds:4})
  h.x++
  rescueTick(room,11000)
  assert.equal(h.padWarning,undefined)
  h.x--
  rescueTick(room,12000)
  rescueTick(room,23999)
  assert.deepEqual(room.pads,pads)
  assert.equal(h.padWarning.seconds,1)
  rescueTick(room,24000)
  const distance = ([a,b]) => Math.min(...[h,other].map(p=>Math.hypot(a-p.x,b-p.y)))
  const sites = rescueSites.filter(([a,b])=>pads.every(([u,v])=>Math.hypot(a-u,b-v)>=480))
  assert.equal(distance(room.pads[0]),Math.max(...sites.map(distance)))
  assert.equal(room.pads[1],pads[1])
  assert.notEqual(room.pads[0],pads[0])
  assert.equal(h.padWarning,undefined)
  assert.deepEqual(pads,[[160,-86],[640,634]])
})

test('two hunters can move both pads, but a runner charging one protects it', () => {
  const detectives = pads.map(([x,y])=>({ws:{},hunter:{x,y:y+100}}))
  const helper = {ws:{},actor:{x:400,y:274}}
  const room = {host:{},players:[helper],actors:[{caught:1,period:15000}],total:3,found:1,rescues:0,detectives}
  rescueTick(room,0)
  rescueTick(room,12000)
  assert.equal(room.pads.length,2)
  for (const p of room.pads) assert.ok(!pads.includes(p))
  const [[x,y],[u,v]] = room.pads
  assert.ok(Math.hypot(x-u,y-v)>=480)
  Object.assign(detectives[0].hunter,{x,y:y+100})
  rescueTick(room,13000)
  Object.assign(helper.actor,{x,y})
  rescueTick(room,24000)
  rescueTick(room,25000)
  assert.equal(room.pads[0],helper.actor.pad)
  assert.equal(detectives[0].hunter.padWarning,undefined)
  rescueTick(room,28999)
  assert.equal(room.found,1)
  rescueTick(room,29000)
  assert.equal(room.found,0)
  assert.equal(room.actors[0].x,-440)
})

test('all rescue destinations have room for the whole button on candy island', () => {
  const furniture = furnish({mode:'rescue'})
  for (const [x,y] of rescueSites) {
    const p = constrain({x,y,rescue:true,furniture},72)
    assert.deepEqual([p.x,p.y],[x,y])
  }
})

test('prop rooms share a showroom, preserve it on resume and restore prior settings', async t => {
  t.mock.timers.enable({apis:['Date'],now:1000000})
  const { open } = await setup(t)
  const host = await open(), student = await open()
  host.send('create', {pin:process.env.TEACHER_PIN})
  const {code} = await host.next('room')
  student.send('join',{code,name:'소품'})
  const {token} = await student.next('room')
  async function set(key,value) {
    host.send('settings',{key,value})
    return host.next('room', m=>m[key]===value)
  }
  await set('teacherPlays', true)
  await set('selected','teacher')
  await set('difficulty','hard')
  host.send('settings',{key:'map',value:'festival'})
  await host.next('room',m=>m.festival)
  await set('mode','rescue')
  const store = await set('mode','props')
  assert.ok(store.indoor && !store.station && !store.festival)
  host.send('start')
  const shop = await host.next('room',m=>m.phase==='play')
  assert.equal(shop.furniture.length,211)
  const first = await student.next('frame')
  assert.equal(first.actors.length,1)
  assert.ok(first.choices.every(m=>disguises.includes(m)))
  assert.equal(first.actors[0][7],first.choices[0])
  assert.equal(shop.blind,20)
  assert.equal(first.hiding,20)
  assert.equal(first.charge,undefined)
  assert.ok(!first.carrot)
  t.mock.timers.tick(19999)
  assert.deepEqual((await host.next('frame',m=>m.blind===1)).actors,[])
  t.mock.timers.tick(1)
  await host.next('frame',m=>!m.blind)
  const hidden = await student.next('frame',m=>!m.hiding)
  assert.equal(hidden.signal,0)
  assert.equal(hidden.actors[0][7],first.choices[0])
  student.close()
  const again = await open()
  again.send('resume',{code,token})
  assert.deepEqual((await again.next('room')).furniture,shop.furniture)
  host.send('stop')
  await host.next('room',m=>m.phase==='end')
  host.send('again')
  await host.next('room',m=>m.phase==='lobby')
  const normal = await set('mode','classic')
  assert.ok(normal.festival && !normal.indoor)
  assert.equal(normal.difficulty,'hard')
})

import {port, plaza, moon, candy} from './public/layout.js'

test('each shoreline has real cutouts and players stay on the floor at every turn', () => {
  for (const [plan,map] of [[port,{indoor:true,station:true}],[plaza,{}],[moon,{festival:true}],[candy,{rescue:true}]]) {
    assert.ok(new Set(plan.rows.map(([n,s,l,r])=>r-l)).size >= 3)
    for (const [n,s,l,r] of plan.rows) {
      for (const sign of [-1,1]) {
        const edge = sign === 1 ? r : l
        const z=(n+s)/2
        assert.ok(!plan.contains(edge+sign,z))
        const p=constrain({...map,x:400+20*(edge+sign*3),y:274+20*z})
        assert.ok(plan.contains((p.x-400)/20,(p.y-274)/20))
        for(let i=0;i<40;i++) {
          moveBody(p,sign*7,i<20 ? 6 : -6)
          constrain(p)
          assert.ok(plan.contains((p.x-400)/20,(p.y-274)/20))
        }
      }
    }
  }
})

test('size cards are passive until a new selection and leave an active alternative', t=>{
  const now=1000000
  t.mock.timers.enable({apis:['Date'],now})
  for (const move of sizeMotions) {
    const a={id:0,x:400,y:560,tx:400,ty:560,special:true,period:15000,clue:now+15000}
    deal(a,false,()=>1,()=>0)
    assert.ok(regularMotions.includes(a.choices[0]))
    assert.ok(sizeMotions.includes(a.choices[1]))
    a.choices[1]=move
    const host={hunter:{id:-1,x:400,y:620,tx:400,ty:620}}
    const player={actor:a}
    const room={host,players:[player],actors:[a],detectives:[host],started:now,
      end:now+60000,phase:'play',mode:'classic',nextSignal:now+20000,signalEnd:0}
    for (const p of [host,player]) {
      p.room=room
      p.ws={user:p,readyState:1,send:msg=>{p.frame=JSON.parse(msg)}}
    }
    handle(player.ws,{cmd:'choose',move})
    handle(player.ws,{cmd:'perform'})
    tick(room,now+20000)
    const size=move==='grow'?1.5:0.6
    assert.equal(host.frame.actors[0][8],size)
    assert.equal(player.frame.size,size)
    assert.equal(player.frame.signal,0)
    assert.equal(player.frame.charge,undefined)
    assert.ok(!player.frame.performing)
    tick(room,now+30000)
    assert.equal(player.frame.locked,false)
    assert.equal(player.frame.size,size)
    t.mock.timers.setTime(now+30100)
    handle(player.ws,{cmd:'choose',move:a.choices[0]})
    tick(room,now+30100)
    assert.equal(player.frame.size,undefined)
    assert.equal(player.frame.charge,0)
    t.mock.timers.setTime(now)
  }
})

test('the reticle can look over a miniature and hit the tip of a tall prop',()=>{
  const h={x:376,y:439}
  for (const item of [{form:'mug'},{size:0.6}]) {
    const a={x:400,y:360,...item}
    assert.equal(scan(h,[a],0,0.1).target,null)
    assert.equal(scan(h,[a],0,0.35).target,a)
  }
  for (const item of [{form:'pencil'},{size:1.5}]) {
    const a={x:400,y:360,...item}
    assert.equal(scan(h,[a],0,-0.1).target,a)
  }
})

test('free jumps preserve movement and disguises, reject repeats, and sync to both roles', t => {
  const now = 100000
  t.mock.timers.enable({apis:['Date'],now})
  const a = {id:0, x:400, y:560, tx:520, ty:560, propMode:true, special:true,
    form:'mug', sprint:true, locked:true}
  const h = {id:-1, x:400, y:720, tx:400, ty:720, blindUntil:now+100}
  const host = {hunter:h}, player = {actor:a}
  const room = {host,players:[player],actors:[a],detectives:[host],started:now,
    end:now+60000,phase:'play',mode:'props',signalEnd:0}
  for (const p of [host,player]) {
    p.room=room
    p.ws={user:p, readyState:1, send:msg=>{p.frame=JSON.parse(msg)}}
  }
  const jump = p => handle(p.ws,{cmd:'jump'})
  jump(host)
  assert.equal(h.jumpStart,undefined)
  jump(player)
  t.mock.timers.tick(100)
  jump(host)
  t.mock.timers.tick(jumpMs/2-100)
  jump(player)
  tick(room,Date.now())
  assert.equal(jumpLift(a,Date.now()),1.35)
  assert.equal(host.frame.actors[0][9],jumpMs/2)
  assert.equal(player.frame.hunter[9],jumpMs/2-100)
  assert.equal(player.frame.actors[0][7],'mug')
  assert.equal(player.frame.actors[0][3],'run')
  assert.ok(a.x>400)
  t.mock.timers.tick(jumpMs/2)
  jump(player)
  tick(room,Date.now())
  assert.equal(jumpLift(a,Date.now()),0)
  assert.equal(a.jumpStart,now)
  assert.equal(host.frame.actors[0][9],undefined)
  t.mock.timers.tick(jumpCooldownMs-jumpMs)
  jump(player)
  assert.equal(a.jumpStart,Date.now())
  a.caught=Date.now()
  t.mock.timers.tick(1000)
  jump(player)
  assert.equal(a.jumpStart,now+jumpCooldownMs)
})

test('a free jump raises the scan origin and target and returns them to the floor',()=>{
  const h={x:376,y:480,indoor:true}
  const a={x:400,y:380,form:'mug'}
  const hit = (time,pitch)=>scan(h,[a],0,pitch,time).target
  assert.equal(hit(0,0.17),null)
  a.jumpStart=0
  assert.equal(hit(jumpMs/2,0.17),a)
  assert.equal(hit(jumpMs/2,0.33),null)
  h.jumpStart=0
  assert.equal(hit(jumpMs/2,0.33),a)
  assert.equal(hit(jumpMs,0.17),null)
  assert.equal(hit(jumpMs,0.33),a)
})

test('a jumper must land before charging the rescue button again',()=>{
  const [x,y]=pads[0]
  const helper={ws:{},actor:{x,y}}
  const friend={caught:100,period:15000}
  const room={host:{},players:[helper],actors:[helper.actor,friend],found:1,rescues:0}
  rescueTick(room,500)
  helper.actor.jumpStart=5200
  rescueTick(room,5500)
  assert.equal(friend.caught,100)
  assert.equal(helper.actor.pad,null)
  rescueTick(room,6000)
  assert.equal(helper.actor.since,6000)
})

test('prop pulse is private, limited to a sector, and respects hiding time and cooldown', t => {
  const now = 100000
  t.mock.timers.enable({apis:['Date'],now})
  const a = {id:0,x:550,y:611,tx:550,ty:611,propMode:true,special:true,form:'mug'}
  const h = {id:-1,x:400,y:630,tx:400,ty:630,blindUntil:now+20000}
  const host = {hunter:h}, player = {actor:a}
  const room = {host,players:[player],actors:[a,{...a,id:1,y:400,ty:400},{...a,id:2,x:405,caught:now}],
    detectives:[host],started:now,end:now+60000,phase:'play',mode:'props',signalEnd:0}
  for (const p of [host,player]) {
    p.room=room
    p.ws={user:p, readyState:1, send:msg=>{p.frame=JSON.parse(msg)}}
  }
  const pulse = () => handle(host.ws,{cmd:'ping'})
  pulse()
  assert.equal(h.bearing,undefined)
  t.mock.timers.tick(20000)
  pulse()
  tick(room,Date.now())
  assert.equal(host.frame.bearing,6)
  assert.equal(host.frame.pingWait,12)
  assert.equal(player.frame.bearing,undefined)
  a.x = a.tx = 250
  t.mock.timers.tick(3500)
  pulse()
  tick(room,Date.now())
  assert.equal(host.frame.bearing,undefined)
  t.mock.timers.tick(8500)
  pulse()
  assert.equal(h.bearing,2)
  handle(player.ws,{cmd:'anchor'})
  for (const cmd of ['jump','run','steer','move']) handle(player.ws,{cmd,x:1,y:0})
  tick(room,Date.now())
  assert.equal(player.frame.anchored,true)
  assert.equal(host.frame.anchored,undefined)
  assert.deepEqual([a.x,a.y,a.jumpStart,a.sprint],[250,611,undefined,false])
  handle(player.ws,{cmd:'anchor'})
  handle(player.ws,{cmd:'steer',x:1,y:0})
  tick(room,Date.now())
  assert.ok(a.x>250)
})

test('detectives never push props and anchored props also resist teammates', () => {
  for (const anchored of [true,false]) for (const reverse of [true,false]) {
    const prop = {id:0,x:400,y:720,propMode:true,anchored}
    const other = {id:-1,x:430,y:720}
    const bodies = reverse ? [other,prop] : [prop,other]
    for (let i=0; i<20; i++) {
      other.x -= 12
      separate(bodies)
      assert.equal(prop.x,400)
      assert.equal(other.x,436)
    }
    if (anchored) {
      Object.assign(other,{id:1,propMode:true,x:421})
      separate(bodies)
      assert.equal(prop.x,400)
      assert.equal(other.x,436)
    }
  }
})

test('orbit eases before cover without crossing it during a full turn', () => {
  const h = {x:400,y:345}
  let last
  for (let i=0; i<=360; i++) {
    const angle = i*Math.PI/180
    const x = 107*Math.sin(angle), y = 107*Math.cos(angle)
    const limit = orbitLimit(h,x,y)
    assert.ok(limit>0 && limit<=islandCamera(h.x,h.y,x,y,zones))
    if (last != null) assert.ok(Math.abs(last-limit)<0.08)
    last = limit
  }
})

test('a captured anchored prop enters free flight alongside the teacher, without giving players the roster', t => {
  const now = 100000
  t.mock.timers.enable({apis:['Date'],now})
  const [host, hunter, captive, helper] = ['선생님','가','나','다'].map(name => {
    const p = {name,id:name}
    p.ws = {user:p,readyState:1,send:msg=>{p.last=JSON.parse(msg)}}
    return p
  })
  const room = {host,players:[hunter,captive,helper],phase:'lobby',selectedIds:[hunter.id],
    mode:'props',hunterCount:1,indoor:true,duration:180}
  for (const p of [host,...room.players]) p.room = room
  handle(host.ws,{cmd:'start'})
  tick(room,now)
  assert.equal(host.last.ghost.length,3)
  assert.equal(captive.last.ghost,undefined)
  t.mock.timers.tick(20000)
  Object.assign(hunter.hunter,{x:376,y:439,indoor:false,furniture:[]})
  Object.assign(captive.actor,{x:400,y:360,form:'armchair'})
  Object.assign(helper.actor,{x:600,y:360})
  handle(captive.ws,{cmd:'anchor'})
  assert.ok(captive.actor.anchored)
  handle(hunter.ws,{cmd:'scan',yaw:0,pitch:0.25})
  tick(room,Date.now())
  assert.equal(captive.last.anchored,undefined)
  assert.deepEqual(captive.last.ghost,[[-1,'가'],[helper.actor.id,'다']])
  assert.deepEqual(host.last.ghost,captive.last.ghost)
  assert.equal(hunter.last.ghost,undefined)
  assert.equal(helper.last.ghost,undefined)
})
