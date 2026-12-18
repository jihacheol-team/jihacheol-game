// ③ 게임 시스템·UI 담당: 진행(역/단계), 조작, 점수, 눈치 게이지, 시작·결과 화면, 기록
// world.js와 passengers.js의 함수를 불러서 게임을 돌림

const $ = i => document.getElementById(i);
const STATIONS = ['신림', '봉천', '서울대입구', '낙성대', '사당', '방배', '서초', '교대', '강남'];
const TIMING = { move: 20, brake: 2, stop: 4.5 }; // 초 단위, 밸런스 조절용

// ---- 단계 (물품보관함 한 칸 = 한 단계). 위로 갈수록 어려움 ----
// goal: 강남 도착 때 필요한 점수, sitMax: 한 번에 앉아 있을 수 있는 초 (0 = 제한 없음, 넘으면 눈치 게이지가 참)
// glare: 노약자가 내 앞에서 노려볼 때 초당 오르는 눈치, 나머지는 passengers.js DIFF 값 (needy, needyMax, crowd, ajumma, fish, fakeTell)
const LEVELS = [ // 자리가 54개로 늘어서 사람도 훨씬 많이 타고, 목표 점수도 크게 올림 (끝까지 앉아 있어도 최대 약 2100점. 역 사이 20초라 안내 방송이 끝까지 나옴)
  { n: '첫 출근',       d: '몸풀기. 빈자리를 찾아 앉아 보세요',  goal: 480, sitMax: 0,  glare: 0,  needy: 0,   needyMax: 0, crowd: 1, ajumma: 1,   fish: .8 },
  { n: '평범한 화요일', d: '가끔 노약자 승객이 타요',            goal: 620, sitMax: 0,  glare: 12, needy: .35, needyMax: 2, crowd: 1, ajumma: 1.1, fish: 1 },
  { n: '경로당 가는 길', d: '할머니·할아버지가 자주 타요',       goal: 720, sitMax: 0,  glare: 15, needy: .6,  needyMax: 3, crowd: 2, ajumma: 1.15, fish: 1.1 },
  { n: '월요병',        d: '한 번에 40초 넘게 앉으면 눈치가 보여요', goal: 740, sitMax: 40, glare: 15, needy: .5, needyMax: 3, crowd: 2, ajumma: 1.2, fish: 1.2 },
  { n: '비 오는 날',    d: '사람이 훨씬 많이 타요',             goal: 790, sitMax: 35, glare: 17, needy: .6,  needyMax: 3, crowd: 4, ajumma: 1.25, fish: 1.2 },
  { n: '환승 지옥',     d: '아줌마가 빨라지고 낚시가 늘어요',   goal: 820, sitMax: 30, glare: 18, needy: .6,  needyMax: 4, crowd: 4, ajumma: 1.45, fish: 1.5 },
  { n: '경로우대의 날', d: '노약자가 한꺼번에 타요',             goal: 820, sitMax: 30, glare: 21, needy: .9,  needyMax: 5, crowd: 3, ajumma: 1.35, fish: 1.4 },
  { n: '아줌마 군단',   d: '보라색 아줌마가 엄청 빨라요',        goal: 850, sitMax: 25, glare: 21, needy: .7,  needyMax: 4, crowd: 4, ajumma: 1.8, fish: 1.4 },
  { n: '장날',          d: '노약자 최대 6명, 사람도 꽉 차요',    goal: 890, sitMax: 25, glare: 23, needy: .9,  needyMax: 6, crowd: 6, ajumma: 1.55, fish: 1.5 },
  { n: '낚시터',        d: '가짜 단서에 …? 표시가 거의 없어요',  goal: 890, sitMax: 22, glare: 24, needy: .8, needyMax: 5, crowd: 5, ajumma: 1.55, fish: 2.1, fakeTell: .12 },
  { n: '지옥철',        d: '20초만 앉아도 눈치가 보여요',        goal: 960, sitMax: 20, glare: 27, needy: .9,  needyMax: 6, crowd: 7, ajumma: 1.75, fish: 1.9, fakeTell: .15 },
  { n: '전설의 출근러', d: '모든 게 최악. 15초 제한',            goal: 1030, sitMax: 15, glare: 30, needy: 1,   needyMax: 7, crowd: 8, ajumma: 1.95, fish: 2.2, fakeTell: .08 },
];
const SAVE = 'subwayLevels'; // localStorage: { open: 열린 마지막 단계 번호, clear: [클리어한 단계들], best: {단계: 점수} }
function loadSave() {
  try { const v = JSON.parse(localStorage.getItem(SAVE)); if (v && typeof v.open === 'number') return { open: v.open, clear: v.clear || [], best: v.best || {} }; } catch (e) {}
  return { open: 0, clear: [], best: {} };
}
function writeSave(v) { try { localStorage.setItem(SAVE, JSON.stringify(v)); } catch (e) {} }
let save = loadSave(), lv = 0, LV = LEVELS[0];
const who = p => TYPES[p.type].n.replace(/^\S+ /, ''); // '🤰 임산부' → '임산부'
function applyLevel(i) {
  lv = i; LV = LEVELS[i];
  Object.assign(DIFF, { needy: LV.needy, needyMax: LV.needyMax, crowd: LV.crowd, ajumma: LV.ajumma, fish: LV.fish, fakeTell: LV.fakeTell ?? FAKE_TELL });
  $('line').textContent = `${i + 1}단계`;
}

let player, st, phase, pt, score, gauge, over, sitT, warnT;

function reset() {
  resetPassengers();
  player = { x: -2, z: 0, yaw: 0, pitch: 0, seat: null, tx: 0 };
  st = 0; phase = 'move'; pt = 0; score = 0; gauge = 0; over = false; sitT = 0; warnT = -9;
  updateStationText();
}

// ---- 조작 ----
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = 1;
  if (!$('start').classList.contains('hide')) { // 시작 화면: Enter / Space로 보관함(단계 선택)
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); openLockers(); }
    return;
  }
  if (!$('lock').classList.contains('hide')) { // 보관함: 방향키로 고르고 Enter로 출발, Esc로 처음 화면
    const mv = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.code];
    if (mv) { e.preventDefault(); const j = pickLv + mv; if (j >= 0 && j < LEVELS.length) selectLocker(j); }
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (pickLv <= save.open) playLevel(pickLv); }
    if (e.code === 'Escape') closeLockers();
    return;
  }
  if ((e.code === 'KeyE' || e.code === 'Space') && !over) { e.preventDefault(); act(); }
  if (e.code === 'KeyL' && !over) openLockers(true); // L: 게임 중에 단계 바꾸기
});
addEventListener('keyup', e => keys[e.code] = 0);
let drag = null;
const PITCH_MAX = 1.1; // 고개 들기/숙이기 한계 (약 63도)
const clampPitch = () => player.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, player.pitch || 0));
R.domElement.addEventListener('pointerdown', e => drag = { x: e.clientX, y: e.clientY });
addEventListener('pointerup', () => drag = null);
addEventListener('pointermove', e => {
  if (drag === null) return;
  player.yaw += (e.clientX - drag.x) * -.006;
  player.pitch = (player.pitch || 0) + (e.clientY - drag.y) * -.006; // 위로 끌면 위를 봄
  clampPitch();
  drag = { x: e.clientX, y: e.clientY };
});
// ←→ 좌우, ↑↓ 위아래로 둘러보기
function turnHead(dt) {
  player.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 2 * dt;
  player.pitch = (player.pitch || 0) + ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)) * 1.5 * dt;
  clampPitch();
}
for (const [id, d] of [['bl', -1], ['br', 1]]) {
  const b = $(id);
  b.onpointerdown = e => { e.stopPropagation(); player.tx = d; };
  b.onpointerup = b.onpointerleave = () => player.tx = 0;
}
$('sit').onclick = () => act();

let msgTimer;
function msg(t) {
  const m = $('msg'); m.textContent = t; m.style.opacity = 1;
  clearTimeout(msgTimer); msgTimer = setTimeout(() => m.style.opacity = 0, 1800);
}
// 화면 가운데 큰 글씨 (역 이름, 출발 등)
let bannerTimer;
function banner(big, small, ms = 3200) {
  const b = $('banner');
  $('bbig').textContent = big; $('bsmall').textContent = small;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => b.classList.remove('show'), ms);
}

// 앉기 / 일어나기 (할머니 근처에서 일어나면 양보)
function act() {
  if (intro) {
    if (nearLocker()) { openLockers(true); return; } // 승강장 물품보관함 앞: 단계 선택
    introBoard(); return;
  }
  if (atOpenDoor()) { getOff(); return; } // 정차 중 열린 문 앞: 이 역에서 내리기
  if (player.seat) {
    const s = player.seat; s.occ = null; player.seat = null; player.z = Math.sign(s.z) * AISLE * .9; player.yaw = s.z > 0 ? 0 : Math.PI;
    // 내 앞에서 노려보던 노약자가 있으면 그분께 자리 양보
    const n = P.find(p => p.glare && !p.resv && Math.abs(p.g.position.x - s.x) < 1.5);
    if (n) {
      n.resv = s; n.glare = false; n.rides = 99; s.occ = 'res'; score += YIELD_BONUS;
      msg(`${who(n)}께 양보! +${YIELD_BONUS}`);
    }
    return;
  }
  const best = nearestSeat();
  if (!best) { msg('가까운 빈자리가 없어요'); return; }
  best.occ = 'player'; player.seat = best; player.x = best.x; player.yaw = best.z > 0 ? 0 : Math.PI; // 앉으면 통로 건너편을 봄
  if (best.prio) { score -= PRIO_PENALTY; msg(`노약자석에 앉았어요… 주변 시선이 싸늘해요 -${PRIO_PENALTY}`); }
  else msg('앉았다! 🪑');
}
const YIELD_BONUS = 150; // 노려보던 노약자께 양보하면 받는 점수
const PRIO_PENALTY = 300; // 노약자석에 앉으면 깎이는 점수 (앉아서 30초 버는 만큼)
// 가까운 빈자리: 앞뒤 거리 + 통로 반대편이면 조금 멀게 침
function nearestSeat() {
  let best = null, bd = 1.1;
  for (const s of seats) { const d = Math.abs(s.x - player.x) + (Math.sign(s.z) === Math.sign(player.z) ? 0 : Math.abs(player.z) * .5); if (!s.occ && d < bd) { bd = d; best = s; } }
  return best;
}

function updateStationText() {
  $('st').textContent = st >= STATIONS.length - 1 ? STATIONS[st] : `${STATIONS[st]} → ${STATIONS[st + 1]}`;
}

// 결과 화면 (칭호는 여기에 추가)
// win: 이 단계를 클리어했는지. 클리어하면 다음 보관함(단계)이 열린다
function end(win, why) {
  over = true; save = loadSave(); // 저장된 기록을 다시 읽고 나서 갱신
  const sc = Math.round(score), first = win && !save.clear.includes(lv);
  if (win) {
    if (first) save.clear.push(lv);
    if (lv + 1 < LEVELS.length && save.open < lv + 1) save.open = lv + 1;
  }
  if (sc > (save.best[lv] || 0) && win) save.best[lv] = sc;
  writeSave(save);
  $('et').textContent = win ? `${lv + 1}단계 클리어!` : '게임 오버';
  const unlocked = win && first && lv + 1 < LEVELS.length ? ` 🔓 ${lv + 2}번 보관함이 열렸어요!` : '';
  $('ed').textContent = (why ? why + ' ' : '') + `점수 ${sc}점 (목표 ${LV.goal}점) · 최고 ${save.best[lv] || 0}점.` + unlocked;
  $('next').classList.toggle('hide', !(win && lv + 1 < LEVELS.length));
  $('end').classList.remove('hide');
}

function arrive() {
  st++; updateStationText(); msg(`이번 역은 ${STATIONS[st]}입니다`);
  if (st >= STATIONS.length - 1) {
    const ok = score >= LV.goal;
    end(ok, ok ? (player.seat ? '앉아서 출근 성공!' : '강남 도착!') : `점수가 모자라요… (목표 ${LV.goal}점)`);
    return;
  }
  const m = onArrive(st, player.x);
  if (m) msg(m);
}

// ---- 승강장: 처음엔 신림역에서 타고, 중간 역에서 내렸으면 다음 열차를 기다렸다가 탐 ----
// intro = { x, z: 승강장 위 위치, stn: 역 번호, sx: 역이 열차에서 떨어진 거리 (열차가 떠나고 들어오는 연출),
//           tr: 'here' 열차 정차 | 'leaving' 떠나는 중 | 'gone' 다음 열차 기다림 | 'coming' 들어오는 중,
//           tt: 지금 상태가 된 뒤 지난 초, left: 문 닫힐 때까지 남은 초, off: 중간에 내린 거면 true, path·inside·close: 타는 중 }
// 다음 열차까지 기다리는 초, 문 열려 있는 초, 열차가 터널로 사라지는 거리, 떠날 때 가속도, 들어올 때 감속도·시작 거리 (m, m/s²)
const NEXT_TRAIN = 4, DOOR_TIME = 9, RUN = 150, LEAVE_A = 1.3, ARRIVE_A = 1.5, ARRIVE_D = 150;
const ARRIVE_V = Math.sqrt(2 * ARRIVE_A * ARRIVE_D), ARRIVE_T = ARRIVE_V / ARRIVE_A; // 들어올 때 처음 속도(약 76km/h), 걸리는 초
let intro = null;
function startIntro() {
  save = loadSave(); setLockerLeds(save.open, save.clear); // 승강장 보관함 LED = 단계 잠금 상태
  $('start').classList.add('hide');
  intro = { x: -3, z: -6.5 + GAP, stn: 0, sx: 0, tr: 'here', tt: 9, left: Infinity, path: null, inside: false, close: 0, open: 1 };
  player.yaw = Math.PI; // 열차 쪽을 봄
  banner(LV.n, `${lv + 1}단계 · 신림역에서 열린 문으로 타세요  ·  W A S D 걷기  ·  E 타기`, 3600);
  setTimeout(() => intro && intro.stn === 0 && msg('뒤에 있는 물품보관함에서 단계를 바꿀 수 있어요 (E)'), 3800);
}
// 승강장 물품보관함 앞인지
function nearLocker() { return !!intro && !intro.path && !intro.inside && Math.hypot(intro.x - LOCKER.x, intro.z - LOCKER.s * LOCKER.z) < 1.7; }
// 열차 안: 정차 중이고 문이 열려 있고, 문 앞에 서 있는지
function atOpenDoor() {
  return !intro && !player.seat && phase === 'stop' && pt > .5 && pt < TIMING.stop - 1.2 && Math.abs(player.x - nearDoor(player.x)) < .55 && Math.abs(player.z) > AISLE + .25;
}
// 이 역에서 내리기 → 승강장으로 나감. 열차는 원래 시간에 떠난다
function getOff() {
  setLockerLeds(save.open, save.clear);
  const side = Math.sign(player.z) || 1;
  intro = { x: nearDoor(player.x), z: side * (3.2 - GAP), stn: st, sx: 0, tr: 'here', tt: 9, left: TIMING.stop - pt, path: null, inside: false, close: 0, open: 1, off: true };
  player.yaw = side > 0 ? Math.PI : 0; // 승강장 쪽을 봄
  player.seat = null; player.walking = false; sitT = 0;
  for (const p of P) p.glare = false;
  msg(`${STATIONS[st]}역에서 내렸어요. 다음 열차를 타도 돼요`);
}
// 문 안으로 걸어 들어가기. door를 안 주면(E키) 가까운 열린 문으로 감
function introBoard(door) {
  const it = intro;
  if (it.path || it.inside) return;
  if (it.tr !== 'here' || it.open < .9) { msg(it.tr === 'here' ? '문이 닫히고 있어요' : '열차가 아직 안 왔어요'); return; }
  if (door === undefined) {
    door = nearDoor(it.x);
    if (Math.abs(door - it.x) > 3) { msg('열린 문 앞으로 가세요'); return; }
  }
  const s = Math.sign(it.z) || -1;
  const edge = 3 - GAP; // 안전문 바로 앞
  it.path = Math.abs(it.z) > edge ? [[door, s * edge], [door, 0]] : [[door, 0]];
}
// 열차: 정차 → (문 닫힘) 떠남 → 다음 열차 기다림 → 들어옴 → 정차
function updateTrain(it, dt) {
  it.tt += dt;
  const sx0 = it.sx;
  if (it.tr === 'here') {
    if (!it.path && !it.inside) it.left -= dt; // 타고 있는 중엔 문을 잡아 둠
    if (it.left <= 0) { it.tr = 'leaving'; it.tt = 0; if (it.off) msg('열차가 떠나요… 다음 열차를 기다리세요'); }
  } else if (it.tr === 'leaving') {
    it.sx = -.5 * LEAVE_A * it.tt * it.tt; // 서서히 빨라지며 멀어짐
    if (it.sx < -RUN) { it.tr = 'gone'; it.tt = 0; it.off = true; resetPassengers(); } // 다음 열차는 새 승객들
  } else if (it.tr === 'gone') {
    if (it.tt > NEXT_TRAIN) { it.tr = 'coming'; it.tt = 0; it.sx = ARRIVE_D; msg('열차가 들어옵니다. 안전문 뒤로 물러서 주세요'); }
  } else if (it.tr === 'coming') {
    const t = Math.min(ARRIVE_T, it.tt);
    it.sx = ARRIVE_D - (ARRIVE_V * t - .5 * ARRIVE_A * t * t); // 같은 힘으로 브레이크를 밟아 딱 맞춰 섬
    if (it.tt >= ARRIVE_T) { it.sx = 0; it.tr = 'here'; it.tt = 0; it.left = DOOR_TIME; }
  }
  if (it.tr !== 'gone' && it.sx !== sx0 && Math.abs(it.sx - sx0) < 20) spinWheels(sx0 - it.sx); // 바퀴 굴리기
  // 문: 멈추고 조금 뒤 열리고, 떠나기 전에 닫힘
  it.open = it.tr === 'here' ? Math.max(0, Math.min(1, (it.tt - .4) * 2, (it.left - .2) * 1.2)) : 0;
  // 승강장 안내 글씨
  const name = STATIONS[it.stn] + '역 승강장 · ';
  $('st').textContent = name + (it.tr === 'here' ? (it.left === Infinity ? '열린 문으로 타세요' : `문 닫히기까지 ${Math.max(0, Math.ceil(it.left))}초`)
    : it.tr === 'coming' ? '열차가 들어오고 있어요' : `다음 열차 ${Math.max(1, Math.ceil(NEXT_TRAIN - (it.tr === 'gone' ? it.tt : 0)))}초 뒤 도착`);
}
function updateIntro(dt) {
  const it = intro;
  let moving = false;
  updateTrain(it, dt);
  let doorOpen = it.open;
  turnHead(dt);
  if (it.path) { // 정해진 길로 걸어서 탑승
    const [tx, tz] = it.path[0], dx = tx - it.x, dz = tz - it.z, d = Math.hypot(dx, dz), step = 2.4 * dt;
    if (d <= step) { it.x = tx; it.z = tz; it.path.shift(); if (!it.path.length) { it.path = null; it.inside = true; } }
    else { it.x += dx / d * step; it.z += dz / d * step; }
    if (d > .05) { // 가는 쪽으로 고개 돌리기
      const want = Math.atan2(-dx, -dz);
      player.yaw += Math.atan2(Math.sin(want - player.yaw), Math.cos(want - player.yaw)) * Math.min(1, dt * 5);
    }
    moving = true;
  } else if (it.inside) { // 탔으면 문 닫히고 출발
    it.close += dt;
    doorOpen = Math.max(0, 1 - it.close * 1.6);
    if (it.close > 1.1) {
      const again = it.off;
      intro = null;
      player.x = Math.max(-9.5, Math.min(9.5, it.x)); player.z = 0; player.seat = null;
      st = it.stn; phase = 'move'; pt = 0;
      if (again) onDepart();
      updateStationText();
      if (again) banner('다시 출발!', `${STATIONS[st]} → ${STATIONS[st + 1]} · 새 열차에서 빈자리를 노려 보세요`, 2600);
      else banner('출발!', `강남까지 ${LV.goal}점을 모으세요${LV.sitMax ? ` · 한 번에 ${LV.sitMax}초까지만 앉기` : ''}`, 2800);
      return;
    }
  } else { // 자유롭게 걷기: W/S 앞뒤, A/D 옆, 마우스·방향키 둘러보기
    if (doorOpen < .9 && Math.abs(it.z) < 3.05 - GAP) it.z = (Math.sign(it.z) || -1) * (3.05 - GAP); // 문이 닫히면 안전문 밖으로
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + player.tx;
    if (f || r) {
      const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), sp = 2.8 * dt;
      const door = walkStation(it, (-sy * f + cy * r) * sp, (-cy * f - sy * r) * sp, doorOpen > .9);
      if (door !== null) introBoard(door);
      if (it.blocked && T - (it.warned || -9) > 2.5) { // 계단·엘리베이터로는 못 나감
        msg(it.blocked === 'stair' ? '지금은 출근길! 나가지 말고 열차를 타세요 🚇' : '엘리베이터 점검 중이에요');
        it.warned = T;
      }
      moving = true;
    }
  }
  updateWorld(dt, 0, doorOpen);
  updateWalkCamera({ x: it.x + it.sx, z: it.z }, player.yaw, player.pitch, T, moving); // 역이 sx만큼 밀려 있음
  for (const p of P) animateP(p, dt, player); // 열차 안 승객들 움직임 (passengers.js 함수를 부르기만 함)
  $('sit').textContent = nearLocker() ? '보관함 열기 (E)' : '열차 타기 (E)';
}

// ---- 메인 루프 ----
let last = performance.now(), T = 0;
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  requestAnimationFrame(loop);
  resizeIfNeeded();
  const started = $('start').classList.contains('hide') && $('lock').classList.contains('hide');
  if (!started) { // 시작 화면 뒤: 승강장에서 열차를 보여줌
    updateWorld(dt, 0, 1);
    updateTitleCamera(T);
    for (const p of P) animateP(p, dt, player);
    return R.render(S, C);
  }
  if (over) return R.render(S, C);
  if (intro) { updateIntro(dt); return R.render(S, C); }

  // 열차 단계: move → brake → stop → move
  pt += dt; let speed = 0, doorOpen = 0;
  if (phase === 'move') { speed = 1; if (pt > TIMING.move) { phase = 'brake'; pt = 0; } }
  else if (phase === 'brake') { speed = 1 - pt / TIMING.brake; if (pt > TIMING.brake) { phase = 'stop'; pt = 0; arrive(); } }
  else if (phase === 'stop') {
    doorOpen = Math.min(1, pt * 2) * (pt < 4 ? 1 : Math.max(0, (TIMING.stop - pt) * 2));
    if (pt > TIMING.stop) { phase = 'move'; pt = 0; onDepart(); msg('문이 닫힙니다'); }
  }
  if (over) return R.render(S, C);
  updateWorld(dt, speed, doorOpen);

  // 플레이어
  if (!player.seat) {
    // W/S 앞뒤, A/D 옆으로 (보는 방향 기준)
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + player.tx;
    player.walking = !!(f || r);
    if (player.walking) {
      const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), sp = 2.8 * dt;
      const dz = (-cy * f - sy * r) * sp;
      walkCar(player, (-sy * f + cy * r) * sp, dz);
      // 정차 중 열린 문 밖으로 걸어 나가면 이 역에서 내림
      if (atOpenDoor() && Math.abs(player.z) >= CAR_W - .11 && Math.sign(dz) === Math.sign(player.z)) { getOff(); return R.render(S, C); }
    }
  } else player.walking = false;
  turnHead(dt);
  updateCamera(player, speed, T);

  // 승객
  const { maxAnger, exploded } = updatePassengers(dt, player, phase, pt);
  if (exploded) end(false, `${TYPES[exploded.type].n}: "왜 쳐다봐요?!" 💥`);

  // 눈치 게이지: 노약자가 내 앞에서 노려보거나, 한 번에 너무 오래 앉아 있으면 찬다
  const glarer = player.seat && P.find(p => p.glare);
  if (player.seat) sitT += dt; else sitT = Math.max(0, sitT - dt * 1.5); // 서 있으면 앉은 시간이 천천히 풀림
  const tooLong = LV.sitMax && player.seat && sitT > LV.sitMax;
  if (tooLong && T - warnT > 4) { msg('너무 오래 앉아 있어요! 주변 시선이 따가워요…'); warnT = T; }
  if (glarer && T - warnT > 4) { msg(`${who(glarer)}가 노려보고 있어요… (E로 양보)`); warnT = T; }
  const up = (glarer ? LV.glare : 0) + (tooLong ? 15 : 0);
  gauge = Math.max(0, Math.min(100, gauge + (up || -8) * dt));
  if (gauge >= 100 && !over) end(false, glarer ? `${who(glarer)} 앞에서 버티다가 칸 전체가 적이 됐어요.` : '자리를 너무 오래 차지해서 칸 전체가 적이 됐어요.');
  // 앉은 시간 표시 (제한이 있는 단계만)
  $('sitT').classList.toggle('hide', !LV.sitMax);
  if (LV.sitMax) {
    const left = Math.ceil(LV.sitMax - sitT);
    $('sitT').textContent = left > 0 ? `🪑 ${left}초` : '🪑 눈치!';
    $('sitT').classList.toggle('warn', left <= 5);
  }

  // HUD
  const shown = Math.max(maxAnger, gauge);
  $('gf').style.width = shown + '%';
  $('gf').style.background = shown > 75 ? '#ff4d4d' : shown > 50 ? '#ff9f1a' : '#ffd400';
  if (player.seat) score += 10 * dt;
  $('score').textContent = `${Math.round(score)} / ${LV.goal}점`;
  const ns = !player.seat && nearestSeat();
  $('sit').textContent = player.seat ? '일어나기 (E)' : atOpenDoor() ? '이 역에서 내리기 (E)' : ns && ns.prio ? `노약자석 앉기 (E) · -${PRIO_PENALTY}점` : '앉기 (E)';
  R.render(S, C);
}

reset();
requestAnimationFrame(loop);
// ---- 단계 선택: 지하철 물품보관함. 잠긴 칸은 자물쇠, 클리어하면 다음 칸이 열림 ----
let pickLv = 0, lockGame = false; // lockGame: 게임 중에 연 거면 true (돌아가기 가능)
function openLockers(fromGame = false) {
  save = loadSave(); lockGame = fromGame && !over;
  $('lback').textContent = lockGame ? '← 게임으로 돌아가기' : '← 처음으로';
  keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = 0;
  $('start').classList.add('hide'); $('end').classList.add('hide'); $('lock').classList.remove('hide');
  const cab = $('cab'); cab.innerHTML = '';
  // 가운데 키오스크 (터치스크린 + 카드 리더). 보관함 문은 키오스크 양옆으로 줄마다 01~04
  const k = document.createElement('div'); k.className = 'kiosk';
  k.innerHTML = '<div class="kscr"><div class="kt">스마트 보관함</div><b id="knum"></b><span id="kname"></span><em id="kstate"></em></div><div class="kcard"></div><div class="kslot"></div><div class="kspk"></div>';
  cab.append(k);
  LEVELS.forEach((L, i) => {
    const locked = i > save.open, clear = save.clear.includes(i);
    const b = document.createElement('button');
    b.className = 'lk' + (locked ? ' locked' : '') + (clear ? ' clear' : '');
    b.innerHTML = `<div class="inside"><b>${i + 1}단계</b><span>${L.n}</span><i>🎫</i></div>
      <div class="door"><div class="num">${String(i + 1).padStart(2, '0')}</div>
      <div class="lcd">${locked ? '사용중' : clear ? '★ 클리어' : '비어있음'}</div>
      <div class="vent"></div><div class="key">${locked ? '🔒' : '<em></em>'}</div>
      <div class="dname">${locked ? '? ? ?' : L.n}</div></div>`;
    b.onclick = () => locked ? lockedShake(b, i) : (pickLv === i && b.classList.contains('sel') ? playLevel(i) : selectLocker(i));
    cab.append(b);
  });
  selectLocker(Math.min(save.open, LEVELS.length - 1));
}
function lockedShake(b, i) {
  b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
  selectLocker(i);
}
function selectLocker(i) {
  pickLv = i;
  const L = LEVELS[i], locked = i > save.open;
  const doors = [...$('cab').querySelectorAll('.lk')];
  doors.forEach((b, j) => b.classList.toggle('sel', j === i && !locked));
  doors.forEach((b, j) => b.classList.toggle('focus', j === i));
  $('knum').textContent = String(i + 1).padStart(2, '0');
  $('kname').textContent = locked ? '잠겨 있어요' : L.n;
  $('kstate').textContent = locked ? '🔒 사용 중' : save.clear.includes(i) ? '★ 클리어' : '● 이용 가능';
  $('kstate').className = locked ? 'no' : '';
  const rules = [
    `🎯 목표 ${L.goal}점 (앉아 있으면 초당 10점)`,
    L.sitMax ? `🪑 한 번에 ${L.sitMax}초까지만 앉기 (넘으면 눈치↑)` : '🪑 앉는 시간 제한 없음',
    L.needy ? `👵 노약자 탑승 ${['드묾', '가끔', '자주', '아주 자주'][Math.min(3, Math.floor(L.needy * 4))]} · 최대 ${L.needyMax}명` : '👵 노약자 없음',
    L.ajumma > 1.2 ? '💜 아줌마가 빨라요' : '💜 아줌마 보통',
  ];
  $('lnum').textContent = `${String(i + 1).padStart(2, '0')}번 보관함`;
  $('lname').textContent = locked ? '잠겨 있어요' : L.n;
  $('ldesc').textContent = locked ? `${i}단계를 클리어하면 열려요` : L.d;
  $('lrules').innerHTML = locked ? '' : rules.map(r => `<li>${r}</li>`).join('');
  $('lbest').textContent = !locked && save.best[i] ? `최고 기록 ${save.best[i]}점` : '';
  $('lgo').disabled = locked;
  $('lgo').textContent = locked ? '🔒 잠김' : '이 단계로 출근 ▶';
}
function playLevel(i) {
  applyLevel(i);
  $('lock').classList.add('hide'); $('end').classList.add('hide');
  reset();
  startIntro();
}

applyLevel(Math.min(save.open, LEVELS.length - 1));
$('go').onclick = () => openLockers();
$('lgo').onclick = () => playLevel(pickLv);
// 보관함 닫기: 게임 중에 열었으면 하던 게임으로, 아니면 처음 화면으로
function closeLockers() {
  $('lock').classList.add('hide');
  if (!lockGame) $('start').classList.remove('hide');
}
$('lback').onclick = closeLockers;
$('lvbtn').onclick = e => { e.stopPropagation(); if (!over) openLockers(true); };
$('again').onclick = () => playLevel(lv);
$('next').onclick = () => playLevel(lv + 1);
$('tolock').onclick = () => openLockers();
