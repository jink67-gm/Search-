// Original eight-bar theme. Each column is an eighth note, zero is a rest.
const score = [
  [48, 64, 67, [72, 0, 76, 79, 0, 76, 74, 0]],
  [45, 60, 64, [0, 69, 72, 0, 76, 0, 0, 72]],
  [50, 65, 69, [74, 0, 77, 81, 0, 77, 76, 74]],
  [43, 62, 65, [71, 0, 0, 74, 0, 67, 69, 71]],
  [48, 64, 67, [72, 0, 76, 79, 0, 83, 81, 79]],
  [45, 60, 64, [76, 0, 72, 0, 0, 69, 72, 76]],
  [41, 60, 65, [77, 0, 0, 76, 74, 0, 72, 0]],
  [43, 62, 65, [71, 74, 0, 67, 0, 0, 0, 71]],
]
const cues = {
  tap: [76, 81],
  roll: [65, 69, 72, 74, 0, 76, 0, 0, 81],
  start: [60, 67, 72, 76],
  found: [72, 76, 79, 84],
  carrot: [79, 86, 91],
  tick: [72],
  signal: [67, 74, 79, 0, 69, 76, 81],
  success: [76, 83],
  rapid: [60, 64, 67, 72, 76, 79],
  finish: [67, 72, 76, 79, 0, 84],
}
export const settings = {
  sound: localStorage.sound !== 'off',
  music: (localStorage.music ?? localStorage.sound) !== 'off',
}
let ctx,
  music,
  effects,
  timer,
  next,
  step,
  playing = false
function unlock() {
  if (!window.AudioContext || (!settings.music && !settings.sound)) return
  if (!ctx) {
    ctx = new AudioContext()
    music = ctx.createGain()
    effects = ctx.createGain()
    music.connect(ctx.destination)
    effects.connect(ctx.destination)
    sync()
  }
  if (ctx.state === 'suspended' || ctx.state === 'interrupted')
    ctx.resume().catch(() => {})
}
for (const event of ['click', 'keydown', 'pointerdown'])
  window.addEventListener(event, unlock, { capture: true })
document.addEventListener('visibilitychange', sync)

function note(bus, midi, time, duration, volume, wave = 'sine', slide = 0) {
  const osc = ctx.createOscillator()
  const env = ctx.createGain()
  const hz = 440 * 2 ** ((midi - 69) / 12)
  osc.type = wave
  osc.frequency.setValueAtTime(hz, time)
  if (slide)
    osc.frequency.exponentialRampToValueAtTime(
      hz * 2 ** (slide / 12),
      time + duration,
    )
  env.gain.setValueAtTime(0, time)
  env.gain.linearRampToValueAtTime(volume, time + 0.009)
  env.gain.exponentialRampToValueAtTime(0.0001, time + duration)
  osc.connect(env).connect(bus)
  osc.start(time)
  osc.stop(time + duration)
}
function schedule() {
  // Skip missed beats after a slow frame instead of playing them all at once.
  next = Math.max(next, ctx.currentTime)
  while (next < ctx.currentTime + 0.45) {
    const [bass, third, fifth, tune] = score[Math.floor(step / 8)]
    const i = step % 8
    if (i === 0 || i === 4) {
      note(music, bass + (i ? 7 : 0), next, 0.64, 0.105, 'triangle')
      note(music, 45, next, 0.15, 0.08, 'sine', -17)
    }
    if (i === 2 || i === 6) {
      note(music, third, next, 0.31, 0.035)
      note(music, fifth, next, 0.31, 0.035)
    }
    if (i % 2) note(music, 94, next, 0.048, 0.012, 'triangle', -8)
    if (tune[i]) {
      note(music, tune[i], next, 0.49, 0.06)
      note(music, tune[i] + 12, next, 0.12, 0.014)
    }
    next += 30 / 106
    step = (step + 1) % (score.length * 8)
  }
}
function sync() {
  if (!ctx) return
  const play = playing && settings.music && !document.hidden
  music.gain.setTargetAtTime(play ? 0.65 : 0, ctx.currentTime, 0.025)
  effects.gain.setTargetAtTime(
    settings.sound && !document.hidden ? 1 : 0,
    ctx.currentTime,
    0.01,
  )
  if (play && !timer) {
    step = 0
    next = ctx.currentTime + 0.06
    schedule()
    timer = setInterval(schedule, 100)
  } else if (!play && timer) {
    clearInterval(timer)
    timer = null
  }
}
export function setPlaying(value) {
  playing = value
  sync()
}
export function toggle(key) {
  settings[key] = !settings[key]
  localStorage[key] = settings[key] ? 'on' : 'off'
  unlock()
  sync()
}
export function cue(name) {
  if (!ctx || !settings.sound || document.hidden) return
  const t = ctx.currentTime
  if (name === 'scan') {
    note(effects, 72, t, 0.16, 0.08, 'sine', 7)
    return note(effects, 84, t + 0.055, 0.14, 0.04, 'sine', 3)
  }
  if (name === 'miss') return note(effects, 62, t, 0.32, 0.09, 'sine', -7)
  const quick = name === 'tap' || name === 'tick'
  cues[name].forEach((pitch, i) => {
    if (pitch)
      note(
        effects,
        pitch,
        t + i * (quick ? 0.045 : 0.095),
        quick ? 0.13 : 0.35,
        name === 'roll' ? 0.045 : quick ? 0.07 : 0.12,
        'triangle',
      )
  })
}
