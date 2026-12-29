import { stationArea, onLane } from './station.js'
import { settings, toggle, setPlaying, cue } from './audio.js'
import qrcode from './qr.js'
import { area } from './museum.js'
import { createWorld } from './world.js'
import { moves, festivalArea, sizeScales } from './rules.js'
const $ = (s) => document.querySelector(s)
const sensitivity = { touch: 100, mouse: 100 }
for (const device of Object.keys(sensitivity)) {
  const value = Number(localStorage.getItem('sensitivity.' + device))
  if (value >= 30 && value <= 200 && value % 5 === 0)
    sensitivity[device] = value
}
// Touch-capable laptops can switch input devices during a round.
let touchInput = matchMedia('(pointer: coarse)').matches
function inputMode(touch) {
  touchInput = touch
  document.documentElement.classList.toggle('usingTouch', touch)
}
inputMode(touchInput)
window.addEventListener(
  'pointerdown',
  (event) => inputMode(event.pointerType === 'touch'),
  true,
)
window.addEventListener('keydown', (event) => {
  if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey)
    inputMode(false)
})
let world
try {
  world = createWorld($('#world'), send, sensitivity)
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
  previous,
  toast = '',
  until = 0
function settingsPanel() {
  show(`<div class="preferences">
    <h2>게임 설정</h2>
    <div class="sensitivityTitle">화면 회전 · 조준 감도<button id="resetAim">감도 초기화</button></div>
    ${Object.keys(sensitivity)
      .map(
        (device) => `<div class="sliderRow">
      <label for="${device}Aim">${device === 'touch' ? '터치' : '마우스'}</label>
      <input type="range" id="${device}Aim" min="30" max="200" step="5" value="${sensitivity[device]}">
      <output for="${device}Aim">${sensitivity[device]}%</output>
    </div>`,
      )
      .join('')}
    <p>터치패드는 마우스 감도로 조절해요.</p>
    <div class="practiceRoles"><button id="musicToggle"></button><button id="fxToggle"></button></div>
    </div>`)
  for (const device of Object.keys(sensitivity)) {
    const slider = $('#' + device + 'Aim')
    slider.oninput = () => {
      sensitivity[device] = slider.valueAsNumber
      slider.nextElementSibling.value = slider.value + '%'
      localStorage.setItem('sensitivity.' + device, slider.value)
    }
  }
  $('#resetAim').onclick = () => {
    for (const slider of content.querySelectorAll('input[type=range]')) {
      slider.value = 100
      slider.oninput()
    }
  }
  for (const [id, key, label] of [
    ['#musicToggle', 'music', '배경 음악'],
    ['#fxToggle', 'sound', '효과음'],
  ]) {
    const button = $(id)
    function refresh() {
      button.textContent = label + (settings[key] ? ' · 켜짐' : ' · 꺼짐')
      button.classList.toggle('gold', settings[key])
      button.setAttribute('aria-pressed', String(settings[key]))
    }
    refresh()
    button.onclick = () => {
      toggle(key)
      refresh()
      if (key === 'sound') cue('tap')
    }
  }
}
$('#sound').onclick = settingsPanel
function show(html) {
  content.innerHTML = html + '<div role="alert" class="error"></div>'
  if (!dialog.open) dialog.showModal()
  content.querySelector('input')?.focus()
}
$('.close').onclick = () => dialog.close()
dialog.addEventListener('close', () => {
  if (!dialog.open && !state && !room.hidden) reset()
})
$('#help').onclick = () => {
  cue('tap')
  show(`<h2>게임 방법</h2><div style="text-align:left">
 <p>① 선생님이 만든 방의 번호 6자리와 별명을 입력해요. 선생님도 같이 할 수 있어요. 술래보다 참가자가 한 명 이상 더 있어야 시작해요.</p>
 <p>② 게임 화면을 한 번 클릭한 뒤 마우스로 둘러봐요. Esc를 누르면 커서가 돌아와요. WASD나 방향키로 움직여요. 태블릿에서는 드래그로 둘러보고 왼쪽 스틱으로 움직여요. 달리기 버튼이나 Shift를 꾹 누르고 움직여요. 모두 스페이스바나 점프 버튼으로 뛰어올라요. 우주 정거장의 민트색 통로에서는 모두 1.5배 빨라져요. 걸을 때나 쉴 때 스태미나가 다시 차요.</p>
 <p>③ 교실 대전에서 탐정은 처음 5초 동안 기다려요. 소품 모드는 20초예요. <b>빨간 탐정</b>은 제한 시간 안에 특별한 동작을 하는 노란 로봇을 찾아요. 중앙 조준선을 맞추고 클릭이나 C키로 스캔해요. 키보드로는 J·L로 좌우, I·K로 위아래를 조준하고 F로 확대해요. 터치 화면에서는 스캔 버튼을 누른 채 조준하고 손을 떼면 스캔해요. 틀리면 5초 쉬어요. 마지막 15초에는 스캔 버튼이나 C키를 길게 눌러 쉬지 않고 쏠 수 있어요.</p>
 <p>④ <b>숨는 친구</b>는 벽과 진열대를 이용해 숨을 수 있어요. 룰렛이 멈추면 로봇 두 대를 보고 하나를 골라요. 고른 동작은 계속 유지돼요. 경기 절반이 지나면 딱 한 번 다시 골라요. 고르지 않으면 첫 동작 때 1번으로 정해져요. E키나 동작 버튼을 누르는 동안 동작을 하며 게이지가 줄어요. 떼면 멈추고 게이지가 다시 차요. 꽉 차면 선택한 동작이 더 크고 길게 나와요. 친구 머리 위 민트색 ◆ 표시는 숨는 친구끼리만 보여요. 진정하기는 한 번만 10초, 당근은 3초씩 늦춰요.</p>
 <p><b>하드 모드</b>에서는 시작과 중간에 각각 80% 확률로 웃긴 소품 동작이 하나 나와요. 두 카드를 보고 골라요!</p>
 <p><b>크기 카드</b>가 나오면 1.5배로 커지거나 0.6배로 작아질 수 있어요. 다음 카드를 고를 때까지 버튼을 누르지 않아도 유지돼요.</p>
 <p><b>소품 모드</b>에서는 소품 백화점에 숨어요. 근처에 있는 물건이 카드로 나와요. 하나를 골라 똑같이 변신해 보세요. 교실 대전에서 처음 20초 동안 숨고, 중반에 새 카드를 고를 때까지 모습을 유지해요. 동작 게이지와 토끼 신호는 없어요. 주변 가구 옆에 멈추면 같은 방향을 바라봐요. 진짜 물건에도 조준선이 반응하니 탐정은 움직임을 잘 살펴보세요!</p>
 <p>⑤ <b>토끼 점프 미션</b> 신호음이 울리면 주민들이 귀를 쫑긋 세우고 한 번 뛰어요. 숨는 친구는 5초 안에 점프 버튼이나 R을 한 번 눌러요. 혼자 뛰지 않으면 탐정의 눈에 띌 수 있어요!</p>
 <p>구출 작전에서는 민트색 탈출 버튼 A·B 중 하나를 5초 동안 밟아요. 혼자 남으면 3초면 돼요! 탐정이 버튼 7m 안에 머물면 8초 뒤에 경고가 뜨고 12초가 되면 버튼이 옮겨져요. 구출 중인 버튼은 그대로 있어요. 먼저 잡힌 친구 한 명이 풀려나고 4초간 보호받아요.</p>
 <p>감염 술래잡기에서는 잡히면 빨간 탐정으로 변해요. 5초 뒤부터 친구를 찾아요!</p>
 <p>잡히면 유령으로 자유롭게 구경해요. ◀ ▶로 친구를 바꾸고, 이동하면 자유 비행으로 돌아와요. 구출되면 다시 참가해요.</p>
 <p>⑥ 모두 찾으면 탐정 승리! 한 명이라도 남으면 숨는 친구들이 이겨요.</p></div>
 <button style="width:100%" class="gold" id="ok">알겠어요!</button>`)
  $('#ok').onclick = () => dialog.close()
}
function entry(teacher) {
  cue('tap')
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
  cue('tap')
  show(`<h2>혼자 연습하기</h2>
    <div class="practiceRoles" role="group" aria-label="역할 선택">
      <button data-role="find">탐정</button>
      <button data-role="hide">숨는 친구</button>
    </div>
    <div class="practiceRoles" role="group" aria-label="난이도">
      <button data-level="normal" aria-pressed="true">일반</button>
      <button data-level="hard" aria-pressed="false">하드 모드</button>
    </div>
    <p id="practiceTip" aria-live="polite"></p>
    <div class="stack"><button class="gold" id="museum">별빛 쇼핑몰 · 실내 탐험</button><button id="station">우주 정거장 · 가속 통로</button><button id="festival">달빛 등불축제 · 연꽃다리</button><button id="tutorial">구름마을 광장 · 튜토리얼</button><button id="props">소품 모드 · 소품 백화점</button></div>`)
  let role, difficulty = 'normal'
  const levels = content.querySelectorAll('[data-level]')
  const choices = content.querySelectorAll('[data-role]')
  function select(value) {
    role = value
    for (const button of choices)
      button.setAttribute('aria-pressed', String(button.dataset.role === role))
    $('#practiceTip').textContent =
      difficulty === 'hard'
        ? role === 'find' ? '웃긴 소품 동작을 자주 하는 로봇 세 명을 찾아봐!' : '룰렛에 80% 확률로 웃긴 소품 동작이 나와요!'
        : role === 'find'
        ? '특별한 동작을 하는 로봇 세 명을 찾아봐!'
        : '술래와 시간 제한 없이 동작을 연습하고 당근을 모아 봐!'
  }
  select('find')
  for (const button of choices)
    button.onclick = () => {
      select(button.dataset.role)
      cue('tap')
    }
  for (const level of levels)
    level.onclick = () => {
      difficulty = level.dataset.level
      for (const button of levels) button.setAttribute('aria-pressed', String(button === level))
      select(role)
      cue('tap')
    }
  for (const map of ['tutorial', 'festival', 'station', 'museum', 'props'])
    $('#' + map).onclick = () => connect({ cmd: 'solo', role, map, difficulty })
}
function send(cmd, extra = {}) {
  if (socket?.readyState !== 1) return
  if (cmd === 'scan') cue('scan')
  socket.send(JSON.stringify({ cmd, ...extra }))
}
function reset(msg) {
  setPlaying(false)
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
      const change = state?.phase !== m.phase || state?.role !== m.role || state?.token !== m.token
      state = m
      if (!change && m.host && m.phase === 'lobby') {
        teacherLobby()
        return
      }
      if (!change && m.host && m.phase === 'play') {
        roster()
      }
      if (change || m.phase === 'lobby') {
        dialog.close()
        home.hidden = true
        room.hidden = false
        render()
      }
      return
    }
    if (m.type === 'notice') {
      if ($('#status')) $('#status').textContent = m.text
      toast = m.text
      until = performance.now() + 1600
      return
    }
    if (m.type === 'frame') {
      previous = frame
      frame = m

      if (m.found > previous?.found) cue('found')
      if (m.collected > previous?.collected) {
        toast = '당근 획득! 다음 동작 +3초'
        until = performance.now() + 1000
        cue('carrot')
      }
      update()
    }
  }
  ws.onclose = (e) => {
    if (ws !== socket) return
    setPlaying(false)
    if (e.code === 1000 || e.code === 1005)
      return reset('다른 탭에서 접속했거나 연결이 끝났어요.')
    const resume = savedSession()
    if (resume && (state || data.cmd === 'resume')) {
      show('<p>다시 연결하고 있어요…</p>')
      state = null
      setTimeout(() => {
        if (socket === ws) connect(resume)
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
const durationLabel = (n) => Math.floor(n / 60) + '분' + (n % 60 ? ' 30초' : '')
function invitation() {
  const url = new URL('/', location.origin)
  url.hash = 'room=' + state.code
  return url.href
}
function displayQR() {
  const qr = qrcode(0, 'M')
  qr.addData(invitation())
  qr.make()
  const size = qr.getModuleCount()
  show(
    `<h2>우리 반 초대 · ${state.code}</h2><canvas id="qr" width="${(size + 8) * 12}" height="${(size + 8) * 12}" aria-label="학생 입장 QR 코드"></canvas><p>카메라로 읽고 별명을 입력하세요.</p><div id="joined"></div>`,
  )
  const c = $('#qr').getContext('2d')
  c.fillStyle = 'white'
  c.fillRect(0, 0, c.canvas.width, c.canvas.height)
  c.fillStyle = '#10192c'
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (qr.isDark(y, x)) c.fillRect((x + 4) * 12, (y + 4) * 12, 12, 12)
  $('#joined').textContent = state.names.length + '명 입장'
}
async function copyInvite() {
  const url = invitation()
  try {
    await navigator.clipboard.writeText(url)
    if ($('#copy')) $('#copy').textContent = '복사 완료 ✓'
  } catch {
    show(
      '<h2>초대 링크</h2><input readonly id="address" aria-label="초대 링크"><p>주소를 길게 누르거나 Ctrl+C로 복사하세요.</p>',
    )
    $('#address').value = url
    $('#address').select()
  }
}
function change(key, value) {
  send('settings', { key, value })
}
function kick(q) {
  const detective =
    state.phase === 'play' &&
    state.detectives?.includes(q.name) &&
    state.detectives.length === 1
  show(`<h2>${q.name} 학생을 내보낼까요?</h2>
 <p>${detective ? '현재 술래를 내보내면 라운드가 종료됩니다.' : '기존 접속과 재접속 권한이 해제됩니다.'}</p>
 <p>입장을 잠그면 대기실에서 다시 열 때까지 새 학생도 입장할 수 없습니다.</p>
 <div class="stack"><button id="removeLock" class="gold">내보내고 입장 잠그기</button><button id="remove">내보내기만</button><button id="cancel">취소</button></div>`)
  $('#cancel').onclick = () => dialog.close()
  for (const id of ['removeLock', 'remove'])
    $('#' + id).onclick = () => {
      dialog.close()
      send('kick', { id: q.id, lock: id === 'removeLock' })
    }
}
function roster() {
  const list = $('#students')
  if (!list) return
  const scroll = list.scrollTop
  list.replaceChildren()
  if (!state.roster.length) list.textContent = '링크나 QR로 학생을 초대하세요.'
  for (const q of state.roster) {
    const row = document.createElement('div')
    row.className = 'studentRow'
    row.innerHTML = `<span>${q.name}${!q.online ? ' · 연결 중' : ''}</span><button class="remove" aria-label="${q.name} 내보내기">내보내기</button>`
    row.querySelector('button').onclick = () => kick(q)
    list.append(row)
  }
  list.scrollTop = scroll
}
function teacherLobby() {
  const {
    names,
    limit,
    locked,
    selectedIds,
    indoor,
    duration,
    teacherPlays,
    roster: people,
  } = state
  const count = people.length + Number(teacherPlays)
  const rescue = state.mode === 'rescue'
  const props = state.mode === 'props'
  const ready = count >= state.hunterCount + (rescue ? 2 : 1) && people.every((q) => q.online)
  for (const button of document.querySelectorAll('#teacherMode button')) {
    const play = button.id === 'participate'
    button.setAttribute('aria-pressed', String(teacherPlays === play))
    button.onclick = () => {
      if (teacherPlays !== play) change('teacherPlays', play)
    }
  }
  $('#joinedCount').textContent = '참가 학생 ' + names.length + ' / ' + limit
  $('#lock').textContent = locked ? '입장 잠김 · 열기' : '입장 허용 중 · 잠그기'
  $('#lock').onclick = () => change('locked', !locked)
  $('#start').disabled = !ready
  $('#status').textContent = people.some((q) => !q.online)
    ? '연결 중인 학생을 기다리거나 내보내세요.'
    : ready
      ? teacherPlays
        ? '선생님 포함 ' + count + '명이 참가해요.'
        : '선생님은 관전하고 학생 ' + count + '명이 참가해요.'
      : teacherPlays
        ? '학생 1명부터 함께 시작할 수 있어요.'
        : '학생 2명부터 시작할 수 있어요.'
  if (state.hunterCount > 1)
    $('#status').textContent = !ready
      ? '술래 ' +
        state.hunterCount +
        '명 · 참가자 ' +
        (state.hunterCount + 1) +
        '명 이상 모두 연결해야 해요.'
      : '술래 ' +
        state.hunterCount +
        '명 · 숨는 친구 ' +
        (count - state.hunterCount) +
        '명'
  if (rescue) $('#status').textContent = count < state.hunterCount + 2
    ? '술래 외에 숨는 친구가 2명 이상 필요해요.'
    : '구출은 5초, 마지막 한 명은 3초! 버튼을 지키면 위치가 바뀌어요.'
  if (props && ready) $('#status').textContent = '처음 20초 동안 매장에 있는 물건과 어울리게 숨어요!'
  if ($('#joined')) $('#joined').textContent = names.length + '명 입장'
  function options(id, pairs, value) {
    const sel = $('#' + id)
    const html = pairs
      .map(([k, v]) => '<option value="' + k + '">' + v + '</option>')
      .join('')
    if (sel.innerHTML !== html) sel.innerHTML = html
    sel.value = String(value)
    sel.onchange = () => change(id, ['map', 'mode', 'difficulty'].includes(id) ? sel.value : Number(sel.value))
  }
  options(
    'map',
    props ? [['props','소품 백화점 · 변신 전용']] : rescue ? [['island', '캔디섬 · 구출 전용']] : [
      ['museum', '별빛 쇼핑몰'],
      ['station', '우주 정거장'],
      ['festival', '달빛 등불축제'],
      ['tutorial', '구름마을 광장'],
    ],
    props ? 'props' : rescue ? 'island' : state.festival ? 'festival' : state.station ? 'station' : indoor ? 'museum' : 'tutorial',
  )
  $('#map').disabled = rescue || props
  $('#difficulty').closest('label').hidden = props
  options(
    'limit',
    Array.from({ length: 31 - Math.max(2, names.length) }, (_, i) => [
      30 - i,
      30 - i + '명',
    ]),
    limit,
  )
  options(
    'duration',
    [60, 120, 150, 180, 240, 300, 420, 600].map((n) => [n, durationLabel(n)]),
    duration,
  )
  options('difficulty', [['normal', '일반'], ['hard', '하드 · 소품 동작 80%']], state.difficulty)
  options('mode', [['classic', '기본 숨바꼭질'], ['infection', '감염 술래잡기'], ['rescue', '구출 작전'], ['props', '소품 모드']], state.mode)
  options(
    'hunterCount',
    (state.mode === 'infection' ? [1, 2] : [1, 2, 3, 4, 5]).map((n) => [n, n + '명']),
    state.hunterCount,
  )
  const slots = $('#hunterSlots')
  const candidates = [
    ...(teacherPlays ? [['teacher', '선생님 (나)']] : []),
    ...people.map((q) => [q.id, q.name]),
  ]
  if (slots.children.length !== state.hunterCount) {
    slots.innerHTML = selectedIds.map((_, i) =>
      '<label>술래 ' + (i + 1) + '<select id="selected' + i + '"></select></label>'
    ).join('')
  }
  selectedIds.forEach((current, slot) => {
    const id = 'selected' + slot
    const available = candidates.filter(([k]) => k === current || !selectedIds.includes(k))
    options(id, [['', '무작위 · 새 술래 우선'], ...available], current ?? '')
    const select = $('#' + id)
    select.onchange = () => send('settings', { key: 'selected', slot, value: select.value || null })
  })
  roster()
}
function teacherPanel(out) {
  room.innerHTML = `<section id="dashboard" class="panel">
 <div class="deskHead"><h2>선생님 대기실</h2>${out}</div>
 <div class="invite"><div>방 번호<div id="code">${state.code}</div></div>
 <button id="copy">초대 링크 복사</button><button id="showQR" class="gold">QR 크게 보기</button></div>
 <div class="deskGrid"><section><h3>게임 설정</h3>
 <div id="teacherMode" role="group" aria-label="선생님 참여 방식">
 <button id="watch">관전하기</button><button id="participate">직접 참가</button></div>
 <label>게임 방식<select id="mode"></select></label>
 <label>난이도<select id="difficulty"></select></label>
 <label>맵<select id="map"></select></label>
 <label>제한 시간<select id="duration"></select></label>
 <label>학생 정원<select id="limit"></select></label>
 <label>술래 수<select id="hunterCount"></select></label>
 <div id="hunterSlots"></div>
 </section><section><div class="deskHead"><h3 id="joinedCount"></h3><button id="lock"></button></div><div id="students"></div></section></div>
 <div class="deskHead"><span id="status" role="status"></span><button id="start" class="gold">게임 시작</button></div></section>`
  $('#copy').onclick = copyInvite
  $('#showQR').onclick = displayQR
  $('#start').onclick = () => send('start')
  teacherLobby()
}

function render() {
  frame = previous = null
  world?.setRound(null)
  until = 0
  const { phase, host, code, names, solo, role, detective, result } = state
  const props = state.mode === 'props'
  setPlaying(phase === 'play')
  const out =
    '<button id="exit">' + (host && !solo ? '방 닫기' : '나가기') + '</button>'
  if (phase === 'lobby') {
    if (host) teacherPanel(out)
    else
      room.innerHTML = `<section class="panel stack"><div>${state.mode === 'infection' ? '감염 술래잡기 · 잡히면 5초 뒤 술래가 돼요!<br>' : ''}${state.mode === 'props' ? '소품 모드 · 소품 백화점' : state.mode === 'rescue' ? '구출 작전 · 캔디섬' : state.festival ? '달빛 등불축제' : state.station ? '우주 정거장' : state.indoor ? '별빛 쇼핑몰' : '구름마을 광장'} · ${durationLabel(state.duration)} · 술래 ${state.hunterCount}명</div><div id="code">${code}</div>
 ${state.mode !== 'props' && state.difficulty === 'hard' ? '<strong>하드 모드 · 웃긴 소품 동작이 자주 나와요!</strong>' : ''}
 <div>${state.teacherPlays ? '선생님도 함께해요!' : '선생님은 관전해요.'}</div>
 <div>참가한 친구 · ${names.length} / ${state.limit}</div><div class="list">${names.map((n) => '<span>' + n + '</span>').join('')}</div>
 <p>선생님이 시작할 때까지 기다려 주세요.</p>${out}</section>`
  } else if (phase === 'end') {
    const win = result.total > 0 && result.found === result.total
    const label = win
      ? '탐정 승리!'
      : result.reason.includes('시간')
        ? '숨는 친구들 승리!'
        : '라운드 종료'
    room.innerHTML = `<section class="panel stack"><h2>${label}</h2><div>${result.reason}</div>
 ${result.champions?.length ? '<strong>🏆 최후의 생존자 · ' + result.champions.join(', ') + '</strong>' : ''}
 ${state.mode === 'rescue' ? '<strong>구출 성공 ' + result.rescues + '회</strong>' : ''}
 <p>탐정 · ${detective}<br>찾은 친구 ${result.found} / ${result.total}명 · 실수 ${result.miss}번 · ${result.points}점</p>
 <div class="list">${result.scores.map((s) => '<span>' + s.name + ' · ' + (s.saves ? '구출 ' + s.saves + '회 · ' : '') + (s.found ? '발견' : '숨기 성공') + (solo || props ? '' : ' · 당근 ' + s.collected + '개') + ' · ' + s.points + '점</span>').join('')}</div>
 ${host ? '<button class="gold" id="again">' + (solo ? '다시 연습하기' : '대기실로 돌아가기') + '</button>' : '<p>선생님이 다음 판을 준비하고 있어요.</p>'}${out}</section>`
    if (host) $('#again').onclick = () => send('again')
    cue('finish')
  } else {
    const label =
      role === 'find'
        ? solo
          ? '연습 · 탐정'
          : '탐정'
        : role === 'watch'
          ? '교사 관전'
          : solo
            ? '연습 · 숨는 친구'
            : '숨는 친구'
    room.innerHTML = `<section id="arena">
      ${state.blind ? `<div id="headStart"><div>친구들이 숨고 있어요<strong>${state.blind}</strong>잠시 후 탐정 출발!</div></div>` : ''}
      <div class="hud"><strong>${label}</strong> <span id="area"></span><div id="count"></div></div>
      <div id="time"></div>
      ${role !== 'watch' ? `<div id="mobility">
        ${props ? '<button id="propTool" aria-keyshortcuts="Q" hidden></button>' : ''}
        <button id="run" aria-label="달리기" aria-keyshortcuts="Shift" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 4h6l6 8-6 8H2l6-8zm10 0h5l6 8-6 8h-5l6-8z"/></svg><span></span><meter id="stamina" aria-label="스태미나" max="100" value="100"></meter></button><button id="jump" aria-keyshortcuts="Space" aria-label="점프" hidden></button></div>` : ''}
      ${props && role === 'find' ? '<div id="direction" hidden><svg id="directionArrow" viewBox="0 0 48 48" aria-label="탐색 방향"><path d="M24 4L41 40L24 32L7 40Z"/></svg>이쪽 근처!</div>' : ''}
      ${role === 'hide' && !props ? '<button id="bunnyJump" class="gold" aria-keyshortcuts="R" hidden></button>' : ''}
      <div id="corner"><div><button id="playSound"></button>${host && !solo ? '<button id="manage">학생 관리</button><button id="stop">라운드 종료</button>' : out}</div>
      <canvas id="radar" width="200" height="116"></canvas></div>
      <div id="hint"><span id="info" role="status"></span></div>
      ${role === 'find' ? '<div id="reticle"></div><div id="scanner"><button id="zoom">확대</button><button id="fire" aria-keyshortcuts="C">스캔</button></div>' : ''}
      <div id="keys">WASD 이동 · <span id="lookHint"></span></div>
      <div id="stick"><div></div></div>
      ${
        role !== 'find'
          ? `<section id="ghost" hidden aria-label="자유 관전">
      <div><button id="ghostPrev" aria-label="이전 사람">◀</button>
      <span id="ghostName" aria-live="polite"></span>
      <button id="ghostNext" aria-label="다음 사람">▶</button></div>
      <div><button id="ghostFree" class="gold">자유 비행</button>
      <button id="ghostUp">↑ 위로</button><button id="ghostDown">↓ 아래로</button></div>
      </section>` : ''
      }
      ${role === 'hide' ? `<section id="control">
      <div class="rollHeader"><span id="charge"></span>${solo ? '<button id="reroll" disabled>↻ 다시 돌리기</button>' : ''}</div>
      ${props ? '' : '<div id="meter"><div></div></div>'}
      <div id="reels">${[1, 2].map((n) => '<button disabled data-move=""><span>' + n + '</span></button>').join('')}</div>
      ${props ? '' : '<div class="choices"><button id="perform" disabled>E 꾹 누르기</button><button id="calm">Q 진정하기</button></div>'}</section>`
          : ''
      }
    </section>`
    if ($('#propTool')) $('#propTool').onclick = () => send(role === 'find' ? 'ping' : 'anchor')
    if ($('#jump')) {
      const button = $('#jump')
      button.onpointerdown = e => {
        if (e.button === 0) send('jump')
      }
      button.onclick = e => { if (!e.detail) send('jump') }
    }
    if ($('#bunnyJump')) $('#bunnyJump').onclick = () => send('bunnyJump')
    if ($('#manage'))
      $('#manage').onclick = () => {
        show('<h2>학생 관리</h2><div id="students"></div>')
        roster()
      }
    if ($('#stop')) $('#stop').onclick = () => send('stop')
    if ($('#reels')) {
      if ($('#reroll')) $('#reroll').onclick = () => send('reroll')
      if ($('#calm')) $('#calm').onclick = () => send('calm')
      for (const b of document.querySelectorAll('[data-move]'))
        b.onclick = () => {
          send('choose', { move: b.dataset.move })
          cue('tap')
        }
    }
    world.setRound(state)
    $('#playSound').innerHTML = $('#sound').innerHTML
    $('#playSound').ariaLabel = $('#playSound').title = '게임 설정'
    $('#playSound').onclick = settingsPanel
    cue('start')
  }
  if ($('#exit')) $('#exit').onclick = exit
}
let rollingUntil = 0
function updateReels(acting, freePractice) {
  const cards = document.querySelectorAll('[data-move]')
  const now = performance.now()
  if (
    cards[0].dataset.move !== frame.choices[0] ||
    cards[1].dataset.move !== frame.choices[1]
  ) {
    rollingUntil = frame.locked ? now : now + 900
    world.spinReels(frame.choices, now / 1000 - (frame.locked ? 1 : 0))
    if (!frame.locked) cue('roll')
    cards.forEach((card, i) => {
      card.dataset.move = frame.choices[i]
      const scale = sizeScales[frame.choices[i]]
      card.querySelector('span').textContent = scale ? scale + '×' : i + 1
      card.ariaLabel = i + 1 + '번 ' + moves[frame.choices[i]]
    })
  }
  const rolling = now < rollingUntil
  cards.forEach((card) => {
    const picked = frame.locked && card.dataset.move === frame.chosen
    card.disabled = rolling || frame.locked
    card.classList.toggle('selected', picked)
    card.setAttribute('aria-pressed', String(picked))
  })
  if (freePractice) $('#reroll').disabled = rolling
  if (frame.size) {
    $('#charge').textContent = rolling ? '돌리는 중…' : frame.locked ? moves[frame.chosen] : '새 카드 선택'
    return
  }
  if (state.mode === 'props') {
    $('#charge').textContent = rolling ? '돌리는 중…' : frame.locked ? '변신 완료' : '물건 선택'
    return
  }
  $('#charge').textContent = rolling
    ? '돌리는 중…'
    : (frame.locked ? '게이지' : frame.secondHalf ? '다시 선택' : '동작 선택') +
      ' · ' + frame.charge + '%'
  const perform = $('#perform')
  perform.textContent = frame.performing ? '동작 중 · 떼기' : touchInput ? '동작 꾹 누르기' : 'E 꾹 누르기'
  perform.classList.toggle('selected', frame.performing)
  perform.disabled =
    rolling ||
    (frame.secondHalf && !frame.locked) ||
    frame.signal > 0 ||
    (acting && !frame.performing)
}
function update() {
  if (!$('#arena') || !state) return
  const curtain = $('#headStart')
  if (frame.blind) {
    if (curtain) curtain.querySelector('strong').textContent = frame.blind
    return
  }
  curtain?.remove()
  world.frame(frame)
  const [, x, y] = frame.actors.find((a) => a[0] === state.me) ?? frame.hunter
  $('#area').textContent = state.mode === 'rescue'
    ? x < 180 ? '서쪽 케이크길' : x > 620 ? '동쪽 케이크길' : '캔디 감옥'
    : state.festival
    ? festivalArea(x, y)
    : state.indoor
    ? state.station ? stationArea((x - 400) / 20, (y - 274) / 20) : area(x, y, state.mode === 'props')
    : x < 0
      ? '서쪽 정원'
      : x > 800
        ? '동쪽 거리'
        : y < 34
          ? '시계탑 길'
          : y > 514
            ? '남쪽 길'
            : '분수 광장'
  if (frame.signal && !previous?.signal) cue('signal')
  if (frame.rapid && !previous?.rapid) cue('rapid')
  $('#time').classList.toggle('rapid', frame.rapid)
  const run = $('#run')
  if (run) {
    run.hidden = !!frame.joining ||
      state.role === 'hide' && !frame.actors.some(([id]) => id === state.me)
    const jump = $('#jump')
    jump.hidden = run.hidden
    const tool = $('#propTool')
    if (tool) {
      tool.hidden = run.hidden
      run.disabled = jump.disabled = !!frame.anchored
      const key = touchInput ? '' : 'Q '
      if (state.role === 'find') {
        tool.disabled = !!frame.pingWait
        tool.textContent = key + '방향 탐색' + (frame.pingWait ? ' · ' + frame.pingWait + '초' : '')
        $('#direction').hidden = frame.bearing == null
      } else {
        tool.setAttribute('aria-pressed', !!frame.anchored)
        tool.textContent = key + (frame.anchored ? '고정 해제' : '자리 고정')
      }
    }
    jump.textContent = touchInput ? '↑ 점프' : 'Space 점프'
    run.classList.toggle('running', frame.running)
    run.classList.toggle('tired', frame.exhausted)
    $('#stamina').value = frame.stamina
    run.querySelector('span').textContent = frame.exhausted
      ? '회복 중'
      : touchInput ? '달리기' : 'Shift 달리기'
  }
  if ($('#fire')) {
    $('#fire').disabled = frame.cooldown > 0
    $('#fire').textContent = frame.rapid
      ? '∞ 연사'
      : frame.cooldown
        ? frame.cooldown + '초'
        : touchInput ? '스캔' : 'C 스캔'
    if (
      frame.beam &&
      !frame.beam.hit &&
      frame.beam.until !== previous?.beam?.until
    )
      cue('miss')
  }
  const freePractice = state.solo && state.role === 'hide'
  if (!freePractice && frame.seconds <= 5 && frame.seconds < previous?.seconds)
    cue('tick')
  $('#time').textContent = freePractice
    ? '자유 연습'
    : Math.floor(frame.seconds / 60) +
      ':' +
      String(frame.seconds % 60).padStart(2, '0')
  const count = $('#count')
  count.hidden = freePractice
  const status = state.mode === 'rescue'
    ? '감옥 ' + frame.found + '명 · 남은 친구 ' + (frame.total - frame.found) + '명'
    : '발견 ' + frame.found + ' / ' + frame.total
  count.textContent = freePractice ? '' : status +
    (state.role === 'hide' ? '' : ' · ' + frame.points + '점')
  const locked = !!document.pointerLockElement
  const mouseLook = world.canLock()
  $('#arena').classList.toggle('aimWalk', locked && state.role === 'hide' && !run.hidden)
  $('#lookHint').textContent = locked
    ? '마우스 시점 · Esc 커서 열기'
    : mouseLook
      ? '화면 클릭으로 시점 전환'
      : '드래그 또는 J L · I K'
  let info =
    state.role === 'watch'
      ? '◀ ▶ 학생 보기 · 이동하면 자유 비행'
      : frame.cooldown
        ? '스캔 충전 중 · ' + frame.cooldown + '초'
        : touchInput
          ? '스캔 버튼을 누른 채 조준하고 떼면 스캔!'
          : mouseLook && !locked
            ? '화면 클릭으로 조준 시작 · C 스캔 · F 확대'
            : '클릭 또는 C키로 스캔 · F 확대'
  if (!freePractice && state.solo && !state.indoor && !state.festival && !frame.cooldown) {
    info =
      frame.seconds > 142
        ? '① WASD, 방향키 또는 스틱으로 이동해 봐!'
        : frame.seconds > 135
          ? '② 주위를 둘러보고 특별한 동작을 찾아봐!'
          : frame.seconds > 125
            ? '③ 조준선이 청록색이면 스캔! 일반 주민은 피하세요.'
            : info
  }
  if (state.role === 'hide') {
    const self = frame.actors.find((a) => a[0] === state.me)
    const alive = !!self
    const acting = !!moves[self?.[3]] || self?.[3] === 'bunnyJump'
    $('.hud strong').textContent = frame.ghost ? '유령 관전' : state.solo ? '연습 · 숨는 친구' : '숨는 친구'
    info = alive ? '' : '◀ ▶ 친구 보기 · 이동하면 자유 비행'
    if (freePractice && !state.station) info = '자유 연습 · 술래와 시간 제한이 없어요.'
    const props = state.mode === 'props'
    $('#control').hidden = !alive || ((props || frame.size) && frame.locked && !freePractice)
    if (alive) updateReels(acting, freePractice)
    if (props && alive) {
      info = frame.hiding ? '탐정 출발까지 ' + frame.hiding + '초 · 숨을 곳을 찾아요!' :
        frame.locked ? '' : '변신할 물건을 골라요!'
    }
    if (!props) {
      $('#meter').hidden = $('.choices').hidden = !!frame.size
      const bunnyJump = $('#bunnyJump')
      bunnyJump.hidden = !alive || !frame.signal
      if (!bunnyJump.hidden)
        bunnyJump.textContent = (touchInput ? '토끼 점프' : 'R 토끼 점프') +
          ' · ' + frame.signal + '초'
      const full = acting && self[6] && self[3] !== 'bunnyJump'
      $('#meter').classList.toggle('full', !!full)
      if (!frame.size) $('#meter div').style.width = frame.charge + '%'
      $('#calm').disabled = !frame.calm || full || frame.performing
    }
    $('#stick').hidden = !!frame.anchored || (!alive && !frame.ghost)
  }
  if (state.station && !frame.cooldown && onLane((x - 400) / 20, (y - 274) / 20))
    info = '⚡ 이동 속도 1.5배'
  if (frame.rapid)
    info =
      state.role === 'find'
        ? '무제한 스캔! 버튼이나 C키를 꾹 눌러요'
        : '탐정의 무제한 스캔 시간!'
  if (state.mode === 'rescue' && state.role === 'hide') {
    if (!frame.actors.some(([id]) => id === state.me)) info = '구출 대기 중 · ◀ ▶ 친구 보기 · 이동하면 자유 비행'
    else if (frame.safe) info = '구출 성공! 보호 중 · ' + frame.safe + '초'
    else if (frame.rescueProgress != null) info = '구출 ' + frame.rescueProgress + '% · ' + frame.rescueSeconds + '초간 밟아요!'
    else if (frame.found) info = frame.rescueSeconds === 3
      ? '마지막 한 명! A나 B를 3초간 밟아요!'
      : '지도 속 탈출 버튼 A나 B를 5초간 밟아 친구를 구출해요!'
  }
  if ($('#ghost')) $('#ghost').hidden = !frame.ghost
  if (frame.ghost) {
    $('#area').textContent = ''
    if (state.mode === 'props' && state.role === 'hide')
      info = '소품 발견! 자유 비행으로 친구들을 구경해요'
  }
  if (frame.ghost && !touchInput)
    $('#lookHint').textContent = '[ ] 친구 전환 · Q/E 높이'
  const message = frame.padWarning
    ? '버튼 ' + frame.padWarning.label + '에서 멀어져요! ' + frame.padWarning.seconds + '초 뒤 버튼 이동'
    : frame.signal && !frame.ghost
    ? $('#bunnyJump') && !$('#bunnyJump').hidden
      ? ''
      : '토끼 점프 신호 · ' + frame.signal + '초'
    : performance.now() < until
      ? toast
      : info
  $('#info').textContent = frame.joining ? '감염! ' + frame.joining + '초 뒤 술래로 출발해요' : message
  $('#hint').hidden = !message && !frame.joining
}
function readInvitation() {
  const code = new URLSearchParams(location.hash.slice(1)).get('room')
  if (!/^[0-9]{6}$/.test(code)) return
  history.replaceState(null, '', location.pathname + location.search)
  return code
}
function savedSession() {
  try {
    const saved = JSON.parse(sessionStorage.game || 'null')
    if (
      saved?.cmd === 'resume' &&
      typeof saved.token === 'string' &&
      /^[0-9]{6}$/.test(saved.code)
    )
      return { cmd: 'resume', token: saved.token, code: saved.code }
  } catch {
    sessionStorage.removeItem('game')
  }
}
function openInvitation(code) {
  entry(false)
  $('[name=code]').value = code
  $('[name=name]').focus()
}
const inviteCode = readInvitation()
const saved = savedSession()
if (inviteCode && inviteCode !== saved?.code) openInvitation(inviteCode)
else if (saved) connect(saved)
window.addEventListener('hashchange', () => {
  if (state || socket) return
  const code = readInvitation()
  if (code) openInvitation(code)
})
