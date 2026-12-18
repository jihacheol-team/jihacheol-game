// ③ 게임 시스템·UI 담당: 진행(역/단계), 조작, 점수, 눈치 게이지, 시작·결과 화면, 기록
// world.js와 passengers.js의 함수를 불러서 게임을 돌림

const $ = i => document.getElementById(i);
const STATIONS = ['신림', '봉천', '서울대입구', '낙성대', '사당', '방배', '서초', '교대', '강남'];
const TIMING = { move: 9, brake: 2, stop: 4.5 }; // 초 단위, 밸런스 조절용

let player, st, phase, pt, score, gauge, over;

function reset() {
  resetPassengers();
  player = { x: -2, z: 0, yaw: 0, seat: null, tx: 0 };
  st = 0; phase = 'move'; pt = 0; score = 0; gauge = 0; over = false;
  updateStationText();
}

// ---- 조작 ----
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = 1;
  if (!$('start').classList.contains('hide')) { // 시작 화면: Enter / Space로 시작
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); startIntro(); }
    return;
  }
  if ((e.code === 'KeyE' || e.code === 'Space') && !over) { e.preventDefault(); act(); }
});
addEventListener('keyup', e => keys[e.code] = 0);
let drag = null;
R.domElement.addEventListener('pointerdown', e => drag = e.clientX);
addEventListener('pointerup', () => drag = null);
addEventListener('pointermove', e => { if (drag !== null) { player.yaw += (e.clientX - drag) * -.006; drag = e.clientX; } });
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
  if (intro) { introBoard(); return; }
  if (player.seat) {
    const s = player.seat; s.occ = null; player.seat = null; player.z = Math.sign(s.z) * .9; player.yaw = s.z > 0 ? 0 : Math.PI;
    if (granny && granny.state === 'stand' && Math.abs(granny.g.position.x - s.x) < 3) {
      granny.target = s; s.occ = 'res'; score += 300; msg('할머니께 양보! +300');
    }
    return;
  }
  let best = null, bd = 1.1;
  // 가까운 빈자리: 앞뒤 거리 + 통로 반대편이면 조금 멀게 침
  for (const s of seats) { const d = Math.abs(s.x - player.x) + (Math.sign(s.z) === Math.sign(player.z) ? 0 : Math.abs(player.z) * .5); if (!s.occ && d < bd) { bd = d; best = s; } }
  if (!best) { msg('가까운 빈자리가 없어요'); return; }
  best.occ = 'player'; player.seat = best; player.x = best.x; player.yaw = best.z > 0 ? 0 : Math.PI; // 앉으면 통로 건너편을 봄
  msg('앉았다! 🪑');
}

function updateStationText() {
  $('st').textContent = st >= STATIONS.length - 1 ? STATIONS[st] : `${STATIONS[st]} → ${STATIONS[st + 1]}`;
}

// 결과 화면 (칭호는 여기에 추가)
function end(win, why) {
  over = true;
  $('et').textContent = win ? '강남 도착!' : '게임 오버';
  let best = 0;
  try {
    best = +localStorage.getItem('subwayBest') || 0;
    if (win && score > best) { best = Math.round(score); localStorage.setItem('subwayBest', best); }
  } catch (e) {}
  $('ed').textContent = (why ? why + ' ' : '') + `점수 ${Math.round(score)}점 · 최고 기록 ${best}점`;
  $('end').classList.remove('hide');
}

function arrive() {
  st++; updateStationText(); msg(`이번 역은 ${STATIONS[st]}입니다`);
  if (st >= STATIONS.length - 1) { end(!!player.seat || score > 0, player.seat ? '앉아서 출근 성공!' : '결국 서서 왔네요…'); return; }
  const m = onArrive(st, player.x);
  if (m) msg(m);
}

// ---- 인트로: 신림역 승강장을 걸어 다니다가 열린 문으로 타면 게임 시작 ----
let intro = null; // { x, z, path, inside, close }
function startIntro() {
  $('start').classList.add('hide');
  intro = { x: -3, z: -6.5, path: null, inside: false, close: 0 };
  player.yaw = Math.PI; // 열차 쪽을 봄
  $('st').textContent = '신림역 승강장 · 열린 문으로 타세요';
  banner('신림역', '열린 문으로 열차에 타세요  ·  W A S D 걷기  ·  E 타기', 3600);
}
// 문 안으로 걸어 들어가기. door를 안 주면(E키) 가까운 열린 문으로 감
function introBoard(door) {
  const it = intro;
  if (it.path || it.inside) return;
  if (door === undefined) {
    door = [-8.6, 8.6].reduce((a, b) => Math.abs(b - it.x) < Math.abs(a - it.x) ? b : a);
    if (Math.abs(door - it.x) > 3) { msg('열린 문 앞으로 가세요'); return; }
  }
  const s = Math.sign(it.z) || -1;
  it.path = Math.abs(it.z) > 3 ? [[door, s * 3], [door * .96, 0]] : [[door * .96, 0]];
}
function updateIntro(dt) {
  const it = intro;
  let moving = false, doorOpen = 1;
  player.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 2 * dt;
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
      intro = null;
      player.x = Math.max(-9.5, Math.min(9.5, it.x)); player.z = 0; player.seat = null;
      phase = 'move'; pt = 0;
      updateStationText();
      banner('출발!', '내릴 사람을 찾아서 강남까지 앉아서 가 보세요', 2600);
      return;
    }
  } else { // 자유롭게 걷기: W/S 앞뒤, A/D 옆, 마우스·←→ 둘러보기
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + player.tx;
    if (f || r) {
      const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), sp = 2.8 * dt;
      const door = walkStation(it, (-sy * f + cy * r) * sp, (-cy * f - sy * r) * sp);
      if (door !== null) introBoard(door);
      if (it.blocked && T - (it.warned || -9) > 2.5) { // 계단·엘리베이터로는 못 나감
        msg(it.blocked === 'stair' ? '지금은 출근길! 나가지 말고 열차를 타세요 🚇' : '엘리베이터 점검 중이에요');
        it.warned = T;
      }
      moving = true;
    }
  }
  updateWorld(dt, 0, doorOpen);
  updateWalkCamera(it, player.yaw, T, moving);
  for (const p of P) animateP(p, dt, player); // 열차 안 승객들 움직임 (passengers.js 함수를 부르기만 함)
  $('sit').textContent = '열차 타기 (E)';
}

// ---- 메인 루프 ----
let last = performance.now(), T = 0;
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  requestAnimationFrame(loop);
  resizeIfNeeded();
  const started = $('start').classList.contains('hide');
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
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + player.tx;
    player.walking = !!(f || r);
    if (player.walking) {
      const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), sp = 2.8 * dt;
      walkCar(player, (-sy * f + cy * r) * sp, (-cy * f - sy * r) * sp);
    }
  } else player.walking = false;
  player.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 2 * dt;
  updateCamera(player, speed, T);

  // 승객
  const { maxAnger, exploded } = updatePassengers(dt, player, phase, pt);
  if (exploded) end(false, `${TYPES[exploded.type].n}: "왜 쳐다봐요?!" 💥`);

  // 할머니 시선 게이지
  const grannyNear = granny && granny.state === 'stand' && player.seat && Math.abs(granny.g.position.x - player.x) < 3;
  gauge = Math.max(0, Math.min(100, gauge + (grannyNear ? 14 : -8) * dt));
  if (gauge >= 100 && !over) end(false, '할머니 앞에서 버티다가 칸 전체가 적이 됐어요.');

  // HUD
  const shown = Math.max(maxAnger, gauge);
  $('gf').style.width = shown + '%';
  $('gf').style.background = shown > 75 ? '#ff4d4d' : shown > 50 ? '#ff9f1a' : '#ffd400';
  if (player.seat) score += 10 * dt;
  $('score').textContent = Math.round(score) + '점';
  $('sit').textContent = player.seat ? '일어나기 (E)' : '앉기 (E)';
  R.render(S, C);
}

reset();
requestAnimationFrame(loop);
$('go').onclick = () => startIntro();
$('again').onclick = () => { $('end').classList.add('hide'); reset(); msg('다시 출발!'); };
