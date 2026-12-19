import { randomInt } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { serve } from './server.js'
process.env.TEACHER_PIN = String(randomInt(1000,10000))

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
test('teacher PIN and room access', async (t) => {
  const { open, base } = await setup(t)
  assert.equal((await fetch('http://' + base + '/server.js')).status, 404)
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
test('two students play, reconnect, calm, find and restart', async (t) => {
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
  const i = roles.findIndex((p) => p.role === 'hide')
  const find = players[1 - i],
    hide = players[i]
  assert.equal(roles[1 - i].role, 'find')
  const first = await hide.next('frame')
  assert.ok(first.carrot)
  assert.equal(new Set(roles[i].choices).size, 2)
  hide.send('choose', { move: roles[i].choices[1] })
  await hide.next('frame', (m) => m.chosen === roles[i].choices[1])
  assert.equal((await find.next('frame')).carrot, undefined)
  hide.send('calm')
  const calm = await hide.next('frame', (m) => m.calm === 0)
  assert.ok(calm.clue >= first.clue + 8)
  hide.close()
  const rejoin = await open()
  rejoin.send('resume', { code, token: roles[i].token })
  const { me } = await rejoin.next('room')
  assert.equal(me, roles[i].me)
  rejoin.send('move', { x: 400, y: 439 })
  rejoin.send('stop')
  const current = await rejoin.next('frame')
  const [, x, y] = current.actors.find((a) => a[0] === me)
  find.send('move', { x, y })
  await find.next('frame', (m) => {
    const [, x, y] = m.actors.find((a) => a[0] === me)
    return Math.hypot(m.hunter[1] - x, m.hunter[2] - y) < 267
  })
  const result = host.next('room', (m) => m.phase === 'end')
  find.send('guess', { id: me })
  assert.equal((await result).result.found, 1)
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
  assert.equal(frame.actors.length, 16)
  assert.equal(frame.hunter[0], -1)
  const far = frame.actors.find(
    (a) => Math.hypot(frame.hunter[1] - a[1], frame.hunter[2] - a[2]) > 320,
  )
  solo.send('guess', { id: far[0] })
  assert.match((await solo.next('notice')).text, /다가가/)
  solo.send('move', { x: 450, y: 439 })
  await solo.next('frame', (m) => m.hunter[1] > 415)
  const join = await open()
  join.send('join', { code, name: '체리' })
  await join.next('error')
})

test('a full class gets one detective, 29 runners and a spectator host', async (t) => {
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
  const frames = await Promise.all(students.map((s) => s.next('frame')))
  assert.ok(frames.every((m) => m.total === 29 && m.actors.length === 39))
})
