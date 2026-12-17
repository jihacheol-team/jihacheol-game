// ③ 게임 시스템·UI 담당: 진행(역/단계), 조작, 점수, 눈치 게이지, 시작·결과 화면, 기록
// world.js와 passengers.js의 함수를 불러서 게임을 돌림

const $ = i => document.getElementById(i);
const STATIONS = ['신림', '봉천', '서울대입구', '낙성대', '사당', '방배', '서초', '교대', '강남'];
const TIMING = { move: 9, brake: 2, stop: 4.5 }; // 초 단위, 밸런스 조절용

let player, st, phase, pt, score, gauge, over;

function reset() {
  resetPassengers();
  player = { x: -2, yaw: 0, seat: null, tx: 0 };
  st = 0; phase = 'move'; pt = 0; score = 0; gauge = 0; over = false;
  updateStationText();
}

// ---- 조작 ----
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = 1;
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

// 앉기 / 일어나기 (할머니 근처에서 일어나면 양보)
function act() {
  if (player.seat) {
    const s = player.seat; s.occ = null; player.seat = null; player.yaw = s.z > 0 ? 0 : Math.PI;
    if (granny && granny.state === 'stand' && Math.abs(granny.g.position.x - s.x) < 3) {
      granny.target = s; s.occ = 'res'; score += 300; msg('할머니께 양보! +300');
    }
    return;
  }
  let best = null, bd = 1.1;
  for (const s of seats) { const d = Math.abs(s.x - player.x); if (!s.occ && d < bd) { bd = d; best = s; } }
  if (!best) { msg('가까운 빈자리가 없어요'); return; }
  best.occ = 'player'; player.seat = best; player.x = best.x; player.yaw = best.z > 0 ? Math.PI : 0;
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

// ---- 메인 루프 ----
let last = performance.now(), T = 0;
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  requestAnimationFrame(loop);
  resizeIfNeeded();
  const started = $('start').classList.contains('hide');
  if (over || !started) return R.render(S, C);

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
    const mv = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + player.tx;
    player.x = Math.max(-9.5, Math.min(9.5, player.x + mv * 2.8 * dt));
  }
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
$('go').onclick = () => { $('start').classList.add('hide'); msg('출발합니다! 내릴 사람을 찾아보세요'); };
$('again').onclick = () => { $('end').classList.add('hide'); reset(); msg('다시 출발!'); };
