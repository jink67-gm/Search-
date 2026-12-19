import { area } from './museum.js'
import { createWorld } from './world.js'
import { moves } from './rules.js'
const $ = (s) => document.querySelector(s)
let world
try {
  world = createWorld($('#world'), send)
} catch (err) {
  console.error(err)
  document.querySelector('#tag').textContent =
    'WebGL 2를 지원하는 브라우저에서 열어 주세요.'
}

const dialog = $('dialog'),
  content = $('#content'),
  room = $('#room'),
  home = $('#home')
let socket,
  state,
  frame,
  sound = localStorage.sound !== 'off',
  audio,
  previous,
  toast = '',
  until = 0
function tone(freq = 520) {
  if (!sound || !window.AudioContext) return
  audio ??= new AudioContext()
  const osc = audio.createOscillator(),
    vol = audio.createGain()
  osc.type = 'triangle'
  osc.frequency.value = freq
  vol.gain.setValueAtTime(0.12, audio.currentTime)
  vol.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.16)
  osc.connect(vol).connect(audio.destination)
  osc.start()
  osc.stop(audio.currentTime + 0.18)
}
function speaker() {
  $('#sound').innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M2 9h4l6-5v16l-6-5H2z"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="' +
    (sound ? 'M16 8q4 4 0 8m3-11q7 7 0 14' : 'M16 9l6 6m0-6-6 6') +
    '"/></svg>'
  $('#sound').ariaLabel = sound ? '소리 끄기' : '소리 켜기'
}
speaker()
$('#sound').onclick = () => {
  sound = !sound
  localStorage.sound = sound ? 'on' : 'off'
  speaker()
  tone()
}
function show(html) {
  content.innerHTML = html + '<div role="alert" class="error"></div>'
  if (!dialog.open) dialog.showModal()
  content.querySelector('input')?.focus()
}
$('.close').onclick = () => dialog.close()
$('#help').onclick = () => {
  tone()
  show(`<h2>게임 방법</h2><div style="text-align:left">
 <p>① 선생님이 만든 방의 번호 6자리와 별명을 입력해요. 2~30명이 모이면 선생님이 시작해요.</p>
 <p>② 드래그로 둘러보고 바닥을 누르거나 WASD, 방향키로 움직여요. 휴대폰에서는 왼쪽 스틱도 쓸 수 있어요.</p>
 <p>③ <b>빨간 탐정</b>은 쇼핑몰에서 4분 안에 특별한 동작을 하는 노란 로봇을 찾아요. 드래그로 중앙 조준선을 맞추고 클릭이나 스페이스바로 스캔해요. 우클릭으로 확대할 수 있어요. 틀리면 5초 쉬어요.</p>
 <p>④ <b>숨는 친구</b>는 매장 진열대 뒤에서 동작을 하면 탐정에게 보이지 않아요. 두 동작 중 하나를 골라요. 게이지가 절반이면 미리 할 수 있고, 꽉 차면 자동으로 나와요. 진정하기는 한 번만 10초, 당근은 3초씩 늦춰요.</p>
 <p>⑤ 모두 찾으면 탐정 승리! 한 명이라도 남으면 숨은 친구들이 이겨요.</p></div>
 <button style="width:100%" class="gold" id="ok">알겠어요!</button>`)
  $('#ok').onclick = () => dialog.close()
}
function entry(teacher) {
  tone()
  show(`<h2>${teacher ? '선생님 방 만들기' : '학생으로 참가'}</h2><form>
 ${
   teacher
     ? `<label>선생님 PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="숫자 4자리" autocomplete="off" required></label>`
     : `<label>방 번호<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="숫자 6자리" required></label>
 <label>별명<input name="name" maxlength="8" placeholder="실명 대신 별명 1~8자" autocomplete="off" required></label>`
 }
 <button class="gold">${teacher ? '방 만들기' : '입장하기'}</button></form>`)
  $('form').onsubmit = (e) => {
    e.preventDefault()
    connect({
      cmd: teacher ? 'create' : 'join',
      ...Object.fromEntries(new FormData(e.target)),
    })
  }
}
$('#student').onclick = () => entry(false)
$('#teacher').onclick = () => entry(true)
$('#solo').onclick = () => {
  tone()
  show(
    '<h2>혼자 연습하기</h2><div class="stack"><button class="gold" id="museum">별빛 쇼핑몰 · 실내 탐험</button><button id="tutorial">구름마을 광장 · 튜토리얼</button></div>',
  )
  $('#tutorial').onclick = () => connect({ cmd: 'solo' })
  $('#museum').onclick = () => connect({ cmd: 'solo', map: 'museum' })
}
function send(cmd, extra = {}) {
  if (socket?.readyState === 1) socket.send(JSON.stringify({ cmd, ...extra }))
}
function reset(msg) {
  sessionStorage.removeItem('game')
  socket?.close()
  socket = null
  state = null
  frame = null
  world?.setRound(null)
  home.hidden = false
  room.hidden = true
  room.innerHTML = ''
  dialog.close()

  if (msg) show('<p>' + msg + '</p>')
}
function connect(data) {
  if (!world)
    return show(
      '<h2>3D 화면을 열 수 없어요</h2><p>브라우저의 그래픽 가속을 켜고 새로고침해 주세요.</p>',
    )
  socket?.close()
  const ws = (socket = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') +
      location.host +
      '/ws',
  ))
  ws.onopen = () => ws.send(JSON.stringify(data))
  ws.onmessage = (e) => {
    if (ws !== socket) return
    const m = JSON.parse(e.data)
    if (m.type === 'closed') return reset(m.text)
    if (m.type === 'error') {
      if (data.cmd === 'resume' || !dialog.open) return reset(m.text)
      $('.error').textContent = m.text
      ws.close()
      socket = null
      return
    }
    if (m.type === 'room') {
      sessionStorage.game = JSON.stringify({
        cmd: 'resume',
        code: m.code,
        token: m.token,
      })
      const change = state?.phase !== m.phase || state?.token !== m.token
      state = m
      if (change || m.phase === 'lobby') {
        dialog.close()
        home.hidden = true
        room.hidden = false
        render()
      }
      return
    }
    if (m.type === 'notice') {
      toast = m.text
      until = performance.now() + 1600
      tone(330)
      return
    }
    if (m.type === 'frame') {
      previous = frame
      frame = m

      if (m.found > previous?.found) tone(900)
      if (m.collected > previous?.collected) {
        toast = '당근 획득! 다음 동작 +3초'
        until = performance.now() + 1000
        tone(740)
      }
      update()
    }
  }
  ws.onclose = (e) => {
    if (ws !== socket) return
    if (e.code === 1000 || e.code === 1005)
      return reset('다른 탭에서 접속했거나 연결이 끝났어요.')
    if (sessionStorage.game) {
      show('<p>다시 연결하고 있어요…</p>')
      state = null
      setTimeout(() => {
        if (socket === ws && sessionStorage.game)
          connect(JSON.parse(sessionStorage.game))
      }, 1200)
    } else reset('서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
  }
}
function exit() {
  if (state.host && !state.solo) {
    show(
      '<h2>방을 닫을까요?</h2><p>모든 친구들이 방에서 나가게 돼요.</p><button id="yes" style="margin:auto">방 닫기</button>',
    )
    $('#yes').onclick = () => {
      send('leave')
      reset()
    }
  } else {
    send('leave')
    reset()
  }
}
function render() {
  frame = previous = null
  world?.setRound(null)
  until = 0
  const { phase, host, code, names, solo, role, detective, result } = state
  const out =
    '<button id="exit">' + (host && !solo ? '방 닫기' : '나가기') + '</button>'
  if (phase === 'lobby') {
    room.innerHTML = `<section class="panel stack"><div>별빛 쇼핑몰 · 우리 반 방 번호</div><div id="code">${code}</div>
 <div>참가한 친구 · ${names.length} / 30</div><div class="list">${names.map((n) => '<span>' + n + '</span>').join('')}</div>
 <p>${host ? '학생이 2명 이상 모이면 시작할 수 있어요.' : '선생님이 시작할 때까지 기다려 주세요.'}</p>
 ${host ? '<button class="gold" id="start" ' + (names.length < 2 ? 'disabled' : '') + '>게임 시작</button>' : ''}${out}</section>`
    if (host) $('#start').onclick = () => send('start')
  } else if (phase === 'end') {
    const win = result.found === result.total
    const label = win
      ? '탐정 승리!'
      : result.reason.includes('시간')
        ? '숨은 친구들 승리!'
        : '라운드 종료'
    room.innerHTML = `<section class="panel stack"><h2>${label}</h2><div>${result.reason}</div>
 <p>탐정 · ${detective}<br>찾은 친구 ${result.found} / ${result.total}명 · 실수 ${result.miss}번 · ${result.points}점</p>
 <div class="list">${result.scores.map((s) => '<span>' + s.name + ' · ' + (s.found ? '발견' : '숨기 성공') + (solo ? '' : ' · 당근 ' + s.collected + '개') + ' · ' + s.points + '점</span>').join('')}</div>
 ${host ? '<button class="gold" id="again">' + (solo ? '다시 연습하기' : '대기실로 돌아가기') + '</button>' : '<p>선생님이 다음 판을 준비하고 있어요.</p>'}${out}</section>`
    if (host) $('#again').onclick = () => send('again')
    tone(820)
  } else {
    const label =
      role === 'find'
        ? solo
          ? '연습 · 탐정'
          : '탐정'
        : role === 'watch'
          ? '관전 · ' + detective
          : '숨은 로봇'
    room.innerHTML = `<section id="arena">
      <div class="hud"><strong>${label}</strong> <span id="area"></span><div id="count"></div></div>
      <div id="time"></div>
      <div id="corner">${host && !solo ? '<button id="stop">라운드 종료</button>' : out}
      <canvas id="radar" width="200" height="116"></canvas></div>
      <div id="hint"><span id="info" role="status"></span></div>
      ${role === 'find' ? '<div id="reticle"></div><div id="scanner"><button id="zoom">확대</button><button id="fire">스캔</button></div>' : ''}
      <div id="keys">WASD 이동　·　드래그로 둘러보기　·　J / L 회전</div>
      ${role !== 'watch' ? '<div id="stick"><div></div></div>' : ''}
      ${
        role === 'hide'
          ? `<section id="control">
      <div id="charge"></div><div id="meter"><div></div></div>
      <div class="choices">${state.choices.map((m, i) => '<button data-move="' + m + '">' + (i + 1) + ' ' + moves[m] + '</button>').join('')}</div>
      <div class="choices"><button id="perform">E 미리 하기</button><button id="calm">Q 진정하기</button></div></section>`
          : ''
      }
    </section>`
    if ($('#stop')) $('#stop').onclick = () => send('stop')
    if ($('#calm')) {
      $('#calm').onclick = () => send('calm')
      $('#perform').onclick = () => send('perform')
      for (const b of document.querySelectorAll('[data-move]'))
        b.onclick = () => send('choose', { move: b.dataset.move })
    }
    world.setRound(state)
    tone(660)
  }
  if ($('#exit')) $('#exit').onclick = exit
}
function update() {
  if (!$('#arena') || !state) return
  world.frame(frame)
  const [, x, y] = frame.actors.find((a) => a[0] === state.me) ?? frame.hunter
  $('#area').textContent = state.indoor
    ? area(x, y)
    : x < 0
      ? '서쪽 정원'
      : x > 800
        ? '동쪽 거리'
        : y < 34
          ? '시계탑 길'
          : y > 514
            ? '남쪽 길'
            : '분수 광장'
  if ($('#fire')) {
    $('#fire').disabled = frame.cooldown > 0
    $('#fire').textContent = frame.cooldown ? frame.cooldown + '초' : '스캔'
    if (frame.beam && !previous?.beam) tone(frame.beam.hit ? 890 : 300)
  }
  $('#time').textContent =
    Math.floor(frame.seconds / 60) +
    ':' +
    String(frame.seconds % 60).padStart(2, '0')
  $('#count').textContent =
    '발견 ' +
    frame.found +
    ' / ' +
    frame.total +
    (state.role === 'hide'
      ? ' · 당근 ' + frame.collected + '/5'
      : ' · ' + frame.points + '점')
  let info =
    state.role === 'watch'
      ? '탐정의 시점으로 관전 중'
      : frame.cooldown
        ? '스캔 충전 중 · ' + frame.cooldown + '초'
        : '드래그로 조준 · 클릭 또는 스페이스로 스캔'
  if (state.solo && !state.indoor && !frame.cooldown) {
    info =
      frame.seconds > 142
        ? '① WASD나 스틱으로 이동해 봐!'
        : frame.seconds > 135
          ? '② 화면을 드래그해서 특별한 동작을 찾아봐!'
          : frame.seconds > 125
            ? '③ 조준선이 청록색이면 스캔! 일반 주민은 피하세요.'
            : info
  }
  if (state.role === 'hide') {
    const alive = frame.actors.some((a) => a[0] === state.me)
    info = alive
      ? '빨간 탐정을 피해 주민처럼 움직여 봐!'
      : '들켰어요! 탐정 시점으로 관전 중'
    if (alive && frame.sheltered)
      info =
        frame.charge >= 50
          ? '시야 차단 · 지금 미리 하기 가능!'
          : '시야 차단 · 벽 뒤에 숨었어요!'
    $('#hint').classList.toggle('safe', alive && frame.sheltered)
    $('#control').hidden = !alive
    $('#charge').textContent =
      moves[frame.chosen] + ' · ' + frame.clue + '초 후'
    $('#meter div').style.width = frame.charge + '%'
    for (const b of document.querySelectorAll('[data-move]'))
      b.classList.toggle('selected', b.dataset.move === frame.chosen)
    $('#calm').disabled = !frame.calm
    $('#perform').disabled = frame.charge < 50
    $('#stick').hidden = !alive
  }
  $('#info').textContent = performance.now() < until ? toast : info
}
if (sessionStorage.game) connect(JSON.parse(sessionStorage.game))
