// ② 승객 AI 담당: 승객 종류, 내릴 역, 단서, 낚시, 화내는 단계, 아줌마·할머니
// world.js의 S, C, box(), label()을 사용
// 공유 데이터: P(승객 배열), seats(좌석 배열), ajumma, granny

const XS = [-6, -3.6, -1.2, 1.2, 3.6, 6];
let P = [], seats = [], ajumma = null, granny = null;

// 승객 종류 (새 종류는 여기에 추가)
const TYPES = {
  worker:  { n: '직장인', c: 0x444b55 },
  student: { n: '학생', c: 0x1f3a68 },
  normal:  { n: '승객', c: 0x8a6d4b },
  ajumma:  { n: '경쟁자 아줌마', c: 0x8e3fb5 },
  granny:  { n: '할머니', c: 0xb0a8a0 },
};

// 화내는 단계 (대사 바꾸려면 여기만 수정)
const ANGER = [
  { min: 75, text: '크흠! 저기요…', bg: '#ff6b6b' },
  { min: 50, text: '하아… (한숨)', bg: '#ffb347' },
  { min: 25, text: '(째릿)', bg: '#ffe066' },
];

// 3D 모델로 바꿀 때는 이 함수 안의 box 부분만 교체 (assets/models/)
function mkP(type, x, z) {
  const g = new THREE.Group();
  const t = TYPES[type];
  const body = box(.5, .7, .35, t.c, 0, .95, 0, g);
  const head = box(.32, .34, .32, 0xf1c9a5, 0, 1.5, 0, g);
  const leg = box(.45, .45, .35, 0x2b2b33, 0, .4, 0, g);
  if (type === 'granny') box(.36, .1, .36, 0xdddddd, 0, 1.7, 0, g);
  const tag = label(); tag.position.y = 2.05; tag.set(t.n, '#0009', '#fff'); g.add(tag);
  const bub = label(320); bub.position.y = 2.45; g.add(bub);
  g.position.set(x, 0, z);
  S.add(g);
  const p = { g, type, head, leg, body, tag, bub, seat: null, stops: 0, anger: 0, state: 'stand', target: null, fake: false };
  P.push(p);
  return p;
}

function sitP(p, s) {
  p.seat = s; s.occ = p; p.state = 'seated';
  p.g.position.set(s.x, -.35, s.z * .88);
  p.g.rotation.y = s.z > 0 ? Math.PI : 0;
  p.leg.position.z = .2;
  p.stops = 1 + Math.floor(Math.random() * 5); // 몇 정거장 뒤에 내릴지 (몰래 정함)
  p.anger = 0;
}
function standP(p) {
  if (p.seat) p.seat.occ = null;
  p.seat = null; p.g.position.y = 0; p.leg.position.z = 0;
}
function rmP(p) { standP(p); S.remove(p.g); P.splice(P.indexOf(p), 1); }

function resetPassengers() {
  P.slice().forEach(rmP);
  seats = [];
  for (const z of [-1.7, 1.7]) for (const x of XS) seats.push({ x, z, occ: null });
  const kinds = ['worker', 'student', 'normal', 'normal', 'worker', 'student'];
  seats.forEach((s, i) => { const p = mkP(kinds[i % 6], s.x, s.z); sitP(p, s); if (i === 2) p.stops = 1; });
  ajumma = mkP('ajumma', 3, .4);
  granny = null;
}

// 역 도착: 내릴 사람 내리고, 새 승객 타고, 할머니 등장
function onArrive(station, playerX) {
  for (const p of P.slice()) if (p.state === 'seated' && p.stops <= 1) { standP(p); p.state = 'leave'; p.bub.set(''); }
  const n = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) {
    const k = ['worker', 'student', 'normal'][Math.floor(Math.random() * 3)];
    const p = mkP(k, Math.random() < .5 ? -8.6 : 8.6, 0);
    p.state = 'board'; p.delay = 1 + Math.random() * 1.5;
  }
  if (station === 3 && !granny) {
    granny = mkP('granny', 8.6, 0);
    granny.state = 'stand';
    return '할머니가 타셨습니다…';
  }
}
// 출발: 남은 정거장 줄이고, 학생은 낚시 여부 결정
function onDepart() {
  for (const p of P) if (p.state === 'seated') {
    p.stops--;
    p.fake = p.type === 'student' && p.stops > 1 && Math.random() < .4;
  }
}

function seekSeat(p, dt, spd) {
  if (!p.target || (p.target.occ && p.target.occ !== p)) {
    p.target = null; let bd = 99;
    for (const s of seats) if (!s.occ) { const d = Math.abs(s.x - p.g.position.x); if (d < bd) { bd = d; p.target = s; } }
  }
  if (!p.target) return;
  const dx = p.target.x - p.g.position.x;
  p.g.position.x += Math.sign(dx) * Math.min(Math.abs(dx), spd * dt);
  p.g.position.z = 0;
  if (Math.abs(dx) < .05) { const s = p.target; p.target = null; sitP(p, s); }
}

// 매 프레임: 이동, 쳐다보기 판정, 말풍선. 반환값: { maxAnger, exploded }
function updatePassengers(dt, player, phase, pt) {
  const fw = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  let maxAnger = 0, exploded = null;
  for (const p of P.slice()) {
    if (p.state === 'leave') {
      const tx = p.g.position.x > 0 ? 8.6 : -8.6;
      p.g.position.x += Math.sign(tx - p.g.position.x) * 1.5 * dt; p.g.position.z = 0;
      if (Math.abs(tx - p.g.position.x) < .1) rmP(p);
      continue;
    }
    if (p.state === 'board') { p.delay -= dt; if (p.delay < 0) seekSeat(p, dt, 1); }
    if (p === ajumma && p.state !== 'seated') seekSeat(p, dt, 1.5);
    if (p === granny && p.state === 'stand') updateGranny(p, dt, player);
    if (p.state !== 'seated') {
      p.bub.set(p === granny && player.seat && Math.abs(p.g.position.x - player.x) < 3 ? '아이고 다리야…' : '');
      continue;
    }
    // 쳐다보기: 서 있고, 3m 안, 화면 가운데에 머리가 있으면
    const hp = new THREE.Vector3(); p.head.getWorldPosition(hp);
    const v = hp.sub(C.position); const d = v.length(); v.y = 0; v.normalize();
    const stare = !player.seat && d < 3 && fw.dot(v) > .96;
    p.anger = Math.max(0, p.anger + (stare ? 28 : -10) * dt);
    maxAnger = Math.max(maxAnger, p.anger);
    if (p.anger >= 100) { exploded = p; break; }

    let b = '', bg = '#fff';
    const a = ANGER.find(s => p.anger > s.min);
    if (a) { b = a.text; bg = a.bg; }
    else if (phase === 'move' && pt > 3) {
      if (p.stops === 1) b = p.type === 'worker' ? '📱 폰 넣는 중' : (p.g.position.x > 0 ? '🎒 가방 챙김' : '👀 창밖 확인');
      else if (p.fake) b = '🎒 가방 챙김…?';
    }
    p.bub.set(b, bg);
  }
  return { maxAnger, exploded };
}

function updateGranny(p, dt, player) {
  if (p.target) {
    const dx = p.target.x - p.g.position.x;
    p.g.position.x += Math.sign(dx) * Math.min(Math.abs(dx), 1.2 * dt);
    if (Math.abs(dx) < .05) { const s = p.target; s.occ = null; sitP(p, s); p.stops = 99; }
  } else {
    const dx = player.x - .6 - p.g.position.x;
    if (Math.abs(dx) > .1) p.g.position.x += Math.sign(dx) * .6 * dt;
  }
}
