// ① 월드·연출 담당: 지하철 칸, 조명, 문, 창밖(터널·역), 흔들림, 카메라
// 다른 파일에서 쓰는 것: S(씬), C(카메라), R(렌더러), box(), label(), updateWorld(), updateCamera()
// 객차는 서울 2호선 신형 전동차, 역은 스크린도어가 있는 지하 상대식 승강장을 본떴다.
// 좌표: x = 열차 진행 방향(+x 쪽으로 달림), z = 양쪽 벽(±2.3), y = 높이(바닥 0). 1 ≈ 1m
// game.js의 STATIONS, st, phase, pt, TIMING을 읽기만 한다 (역 위치·안내 방송 맞추기용)

const R = new THREE.WebGLRenderer({ antialias: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.prepend(R.domElement);

const S = new THREE.Scene();
S.background = new THREE.Color(0x050608);
S.fog = new THREE.Fog(0x050608, 30, 90);

const C = new THREE.PerspectiveCamera(70, 1, 0.05, 140);
S.add(new THREE.HemisphereLight(0xf4f7ff, 0x5c5852, 0.8));
const sun = new THREE.DirectionalLight(0xffffff, 0.35);
sun.position.set(0, 5, 2);
S.add(sun);
for (const x of [-7, 0, 7]) { // 천장 LED 조명 느낌
  const l = new THREE.PointLight(0xeef4ff, .5, 9, 2);
  l.position.set(x, 2.2, 0);
  S.add(l);
}

const mat = c => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, c, x, y, z, parent = S) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// ---- 만들기 도구 ----
const FONT = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
const LINE2 = '#00a84d';
const V = 18; // 달릴 때 속도 (초당 거리)

function ctex(w, h, draw, rx = 1, ry = 1) { // 캔버스로 그린 텍스처
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  if (draw) draw(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = R.capabilities.getMaxAnisotropy();
  if (rx !== 1 || ry !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
  t.cv = cv; t.g = g;
  return t;
}
function speckle(g, w, h, n, colors, size = 1.6) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length];
    g.globalAlpha = .2 + Math.random() * .5;
    const r = .4 + Math.random() * size;
    g.fillRect(Math.random() * w, Math.random() * h, r, r);
  }
  g.globalAlpha = 1;
}
function fit(g, txt, x, y, maxW, px, weight = 'bold') { // 칸에 맞게 글자 크기 줄이기
  let s = px;
  do { g.font = `${weight} ${s}px ${FONT}`; s -= 2; } while (g.measureText(txt).width > maxW && s > 8);
  g.fillText(txt, x, y);
}
function poly(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); }

// 금속·유리 반사용 환경맵 (밝은 조명 줄이 있는 방)
const ENV = (() => {
  const es = new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.BoxGeometry(20, 6, 8), new THREE.MeshBasicMaterial({ color: 0x6b7078, side: THREE.BackSide })));
  for (const z of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(18, .1, .4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    l.position.set(0, 2.8, z); es.add(l);
  }
  const f = new THREE.Mesh(new THREE.BoxGeometry(20, .1, 8), new THREE.MeshBasicMaterial({ color: 0x3a3c3e }));
  f.position.y = -2.9; es.add(f);
  const pm = new THREE.PMREMGenerator(R);
  const t = pm.fromScene(es, .02).texture;
  pm.dispose();
  return t;
})();

const lam = (c, map) => new THREE.MeshLambertMaterial({ color: c, map: map || null });
const basic = (c, map) => new THREE.MeshBasicMaterial({ color: c, map: map || null });
const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0xdde1e5, metalness: .9, roughness: .26, envMap: ENV }),
  brushed: new THREE.MeshStandardMaterial({ color: 0xb4b9be, metalness: .85, roughness: .45, envMap: ENV }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fb6c0, metalness: .3, roughness: .04, envMap: ENV, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }),
  panel: lam(0xeceeeb),
  ceil: new THREE.MeshLambertMaterial({ color: 0xeceeeb, emissive: 0x7a7c7c }), // 천장은 조명 받는 면이 아래라 스스로 밝게
  gray: lam(0x8d9296),
  dark: lam(0x2a2d31),
  rubber: lam(0x18191b),
  led: basic(0xffffff),
  yellow: lam(0xf2c418),
  red: lam(0xc0392b),
  cable: lam(0x161616),
};

function bx(w, h, d, m, x, y, z, p = S) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); p.add(o); return o;
}
function cyl(r, len, m, x, y, z, axis = 'y', p = S, seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z); p.add(o); return o;
}
const FACE = { pz: [0, 0, 0], nz: [0, Math.PI, 0], px: [0, Math.PI / 2, 0], nx: [0, -Math.PI / 2, 0], up: [-Math.PI / 2, 0, 0], down: [Math.PI / 2, 0, 0] };
function pl(w, h, m, x, y, z, face, p = S) { // 판. face = 앞면이 바라보는 방향
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.position.set(x, y, z); o.rotation.set(...FACE[face]); p.add(o); return o;
}
// 벽 단면 (z0,y0)→(z1,y1)을 x로 len만큼 늘인 비스듬한 판. s = 벽 쪽(±1), 통로 쪽을 바라봄
function slab(xc, len, z0, y0, z1, y1, s, m, off = 0) {
  const dz = z1 - z0, dy = y1 - y0;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(len, Math.hypot(dz, dy)), m);
  o.position.set(xc, (y0 + y1) / 2, s * (z0 + z1) / 2);
  let nz = -dy, ny = dz;
  if (nz > 0) { nz = -nz; ny = -ny; }
  o.lookAt(xc, o.position.y + ny, o.position.z + s * nz);
  o.translateZ(off);
  S.add(o); return o;
}
const wallFace = s => s > 0 ? 'nz' : 'pz'; // 양쪽 벽이 통로(가운데)를 바라보는 방향

// ---- 역 정보 (신림 → 강남, 2호선 내선순환) ----
const STN = {
  신대방: { en: 'Sindaebang', no: 231 },
  신림: { en: 'Sillim', no: 230, wall: 0xdccdb4, tr: ['신림선', '#6789ca'] },
  봉천: { en: 'Bongcheon', no: 229, wall: 0xc6d4df },
  서울대입구: { en: "Seoul Nat'l Univ.", no: 228, wall: 0xd3d8cc },
  낙성대: { en: 'Nakseongdae', no: 227, wall: 0xe4d6c0 },
  사당: { en: 'Sadang', no: 226, wall: 0xc3d2dd, tr: ['4호선', '#00a5de'] },
  방배: { en: 'Bangbae', no: 225, wall: 0xd2dccc },
  서초: { en: 'Seocho', no: 224, wall: 0xd2d2d2 },
  교대: { en: "Seoul Nat'l Univ. of Education", no: 223, wall: 0xe2d2c0, tr: ['3호선', '#ef7c1c'] },
  강남: { en: 'Gangnam', no: 222, wall: 0xdedfe2 },
  역삼: { en: 'Yeoksam', no: 221 },
};
const ORDER = Object.keys(STN);

// ---- 텍스처 ----
const floorTex = ctex(512, 512, (g, w, h) => {
  g.fillStyle = '#8e908b'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 9000, ['#6c6e6a', '#b6b8b2', '#a39c8d', '#5a5c58']);
}, 8, 2);
function fabric(g, w, h) {
  g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 7000, ['#b9b9b9', '#f0f0f0', '#a5a5a5'], 1.2);
  g.fillStyle = 'rgba(255,255,255,.28)';
  for (let y = 6; y < h; y += 14) for (let x = (y / 14 % 2) * 7; x < w; x += 14) g.fillRect(x, y, 4, 4);
  g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h); // 좌석 사이 이음매
  const gr = g.createLinearGradient(0, 0, w, 0); // 엉덩이 자리 오목한 느낌
  gr.addColorStop(0, 'rgba(0,0,0,.12)'); gr.addColorStop(.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.12)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
const seatTex = ctex(256, 256, fabric, 6, 1);
const prioTex = ctex(256, 256, fabric, 2, 1);
const ventTex = ctex(512, 128, (g, w, h) => {
  g.fillStyle = '#eceeed'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c5c9cb'; g.fillRect(0, 44, w, 40);
  g.fillStyle = '#8c9296';
  for (let x = 6; x < w; x += 12) g.fillRect(x, 50, 6, 28);
  g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, 0, 2, h);
}, 11, 1);
const concreteTex = ctex(256, 256, (g, w, h) => {
  g.fillStyle = '#3d3f41'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 6000, ['#2a2b2c', '#55585a', '#4a4a46'], 2.2);
  g.fillStyle = 'rgba(0,0,0,.25)';
  for (let i = 0; i < 6; i++) g.fillRect(Math.random() * w, 0, 3 + Math.random() * 20, h); // 물 자국
  g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, 96, w, 3); g.fillRect(0, 190, w, 3);
});
function tiles(g, w, h, n, base, grout, vary) {
  g.fillStyle = grout; g.fillRect(0, 0, w, h);
  const t = w / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = base - Math.floor(Math.random() * vary);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(i * t + 1.5, j * t + 1.5, t - 3, t - 3);
  }
}
const tileTex = ctex(256, 256, (g, w, h) => tiles(g, w, h, 4, 250, '#a8a8a8', 14), 80 / 1.2, 3.6 / 1.2);
const pillarTex = tileTex.clone(); pillarTex.needsUpdate = true; pillarTex.repeat.set(.5, 3);
const graniteTex = ctex(512, 512, (g, w, h) => {
  g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 30000, ['#7d7a74', '#d8d5cd', '#9a968e', '#5d5b57'], 2.4);
  g.fillStyle = '#8a877f'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(0, h / 2, w, 2); g.fillRect(w / 2, 0, 2, h);
}, 80 / 1.2, 6.1 / 1.2);
const tactileTex = ctex(64, 64, (g, w, h) => {
  g.fillStyle = '#f2c200'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#d4a700';
  for (const x of [16, 48]) for (const y of [16, 48]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
}, 80 / .3, 1);

const ADS = [ // 가상의 광고 (실제 회사 아님)
  ['한빛어학원', '토익 900+ 한 달 완성반 모집', '#1f4fa3', '#ffffff', '#ffd23f'],
  ['미소치과', '임플란트 · 교정 · 스케일링 상담', '#e6f5f1', '#16695c', '#16695c'],
  ['안전한 지하철', '닫히는 문에 무리하게 타지 마세요', '#ffd400', '#222222', '#c0392b'],
  ['아침한알', '출근길, 하루 한 알 종합비타민', '#ff7a1a', '#ffffff', '#fff3b0'],
  ['서울 겨울 빛 축제', '12월, 청계천에서 만나요', '#2a1f5c', '#ffffff', '#ffcf5a'],
  ['지하철 문고', '한 정거장에 한 페이지', '#1d7a4c', '#ffffff', '#c9f2d9'],
];
function drawAd(g, w, h, i) {
  const [t, sub, bg, fg, ac] = ADS[i % ADS.length];
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.09)'; g.beginPath(); g.arc(w * .86, h * .1, h * .95, 0, 7); g.fill();
  g.fillStyle = ac; g.fillRect(w * .04, h * .2, Math.max(4, w * .012), h * .6);
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = fg; fit(g, t, w * .08, h * .38, w * .84, h * .3);
  g.fillStyle = ac; fit(g, sub, w * .08, h * .7, w * .84, h * .17, '600');
}
const carAds = ADS.map((_, i) => basic(0xe8e8e8, ctex(1024, 140, (g, w, h) => drawAd(g, w, h, i))));
const stationAds = ADS.map((_, i) => basic(0xffffff, ctex(512, 226, (g, w, h) => drawAd(g, w, h, i + 1))));

// ---- 객차 ----
pl(22, 4.6, lam(0xffffff, floorTex), 0, 0, 0, 'up'); // 바닥
pl(22, 1.7, new THREE.MeshLambertMaterial({ map: ventTex, emissive: 0x6a6c6c, emissiveMap: ventTex }), 0, 2.5, 0, 'down'); // 천장 가운데 (환기구)

const seatMat = lam(0x3d66b5, seatTex), prioMat = lam(0xd9603b, prioTex);
const heaterMat = lam(0x55595d);
const ringGeo = new THREE.TorusGeometry(.065, .013, 6, 3); ringGeo.rotateZ(Math.PI / 2); // 세모 손잡이
const strapGeo = new THREE.BoxGeometry(.03, .2, .01);
const ringMat = lam(0xf4f4f0), strapMat = lam(0x9a9ea2);
const ledTex = ctex(1024, 128);
const ledMat = basic(0xffffff, ledTex);
const mapTex = { 1: ctex(1024, 300), '-1': ctex(1024, 300) };
const lamps = [];
const stickerMat = basic(0xffffff, ctex(256, 96, (g, w, h) => {
  g.fillStyle = '#ffd400'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c0392b'; g.beginPath(); g.arc(48, 48, 34, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.fillRect(26, 42, 44, 12);
  g.fillStyle = '#222'; g.textAlign = 'left'; g.textBaseline = 'middle';
  fit(g, '기대지 마세요', 92, 36, 156, 30); fit(g, 'Do not lean', 92, 68, 156, 22, '600');
}));
const prioSign = basic(0xffffff, ctex(512, 128, (g, w, h) => {
  g.fillStyle = '#d9603b'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fit(g, '노약자 · 장애인 · 임산부 보호석', w / 2, 50, w - 40, 40); fit(g, 'Priority Seats', w / 2, 96, w - 40, 26, '600');
}));

// 문 한 짝 (가운데에서 양쪽으로 열림)
function leaf(p, w, h, z, face, sticker) {
  const g = new THREE.Group(); p.add(g);
  bx(w, h * .53, .04, M.steel, 0, h * .265, z, g);
  bx(w, h * .08, .04, M.steel, 0, h * .96, z, g);
  bx(.07, h * .39, .04, M.steel, -w / 2 + .035, h * .725, z, g);
  bx(.07, h * .39, .04, M.steel, w / 2 - .035, h * .725, z, g);
  pl(w - .14, h * .39, M.glass, 0, h * .725, z, face, g);
  if (sticker) pl(.3, .11, stickerMat, 0, h * .58, z + (face === 'nz' ? -.025 : .025), face, g);
  return g;
}
const doorLeaves = []; // { g, x0, o }

for (const s of [-1, 1]) {
  const z = 2.3 * s, f = wallFace(s);
  // 가운데 벽 (창문 3개)
  bx(15.9, .98, .05, M.panel, 0, .49, z);
  bx(15.9, .17, .05, M.panel, 0, 1.965, z);
  for (const e of [-1, 1]) bx(.85, .9, .05, M.panel, 7.525 * e, 1.43, z); // 문 주머니
  for (const e of [-1, 1]) bx(.25, .9, .05, M.panel, 2.408 * e, 1.43, z); // 창 기둥
  bx(14.2, .025, .08, M.brushed, 0, .99, 2.27 * s); // 창틀
  for (const cx of [-4.817, 0, 4.817]) {
    pl(4.567, .9, M.glass, cx, 1.43, 2.31 * s, f);
    bx(4.567, .03, .03, M.rubber, cx, 1.875, 2.285 * s); bx(4.567, .03, .03, M.rubber, cx, .985, 2.285 * s);
  }
  // 위쪽 광고판 띠, 천장 비탈면, LED 조명 줄
  slab(0, 22, 2.3, 2.05, 1.95, 2.32, s, M.ceil);
  slab(0, 22, 1.95, 2.32, .85, 2.5, s, M.ceil);
  bx(22, .02, .14, M.led, 0, 2.47, .97 * s);
  bx(22, .015, .02, M.brushed, 0, 2.47, 1.06 * s);
  for (let i = 0; i < 6; i++) {
    const x = -6 + 2.4 * i;
    const fr = slab(x, 2.22, 2.3 - .35 * .1, 2.05 + .27 * .1, 2.3 - .35 * .9, 2.05 + .27 * .9, s, M.brushed, .002);
    slab(x, 2.15, 2.3 - .35 * .14, 2.05 + .27 * .14, 2.3 - .35 * .86, 2.05 + .27 * .86, s, carAds[(i + (s > 0 ? 0 : 3)) % 6], .004);
  }

  // 좌석 (가운데 6자리), 히터, 등받이
  bx(14.4, .15, .55, seatMat, 0, .57, 1.85 * s);
  cyl(.075, 14.4, seatMat, 0, .565, 1.58 * s, 'x');
  bx(14.2, .3, .42, heaterMat, 0, .2, 1.95 * s);
  bx(14.2, .05, .5, M.brushed, 0, .47, 1.86 * s);
  const back = bx(14.4, .56, .1, seatMat, 0, .9, 2.1 * s);
  back.rotation.x = .07 * s;
  // 칸막이 (유리 + 봉), 가운데 기둥
  for (const e of [-1, 1]) {
    cyl(.022, 2.38, M.steel, 7.3 * e, 1.19, 1.5 * s);
    cyl(.022, .78, M.steel, 7.3 * e, 1.45, 1.89 * s, 'z');
    pl(.75, 1.05, M.glass, 7.3 * e, .9, 1.89 * s, 'px');
    cyl(.018, .75, M.steel, 7.3 * e, .37, 1.89 * s, 'z');
  }
  cyl(.022, 2.38, M.steel, 0, 1.19, 1.5 * s);
  // 손잡이 봉, 손잡이, 선반
  cyl(.018, 14.6, M.steel, 0, 1.95, 1.5 * s, 'x');
  for (let x = -6.9, k = 0; x <= 6.95; x += .6, k++) {
    const dy = k % 3 === 1 ? -.08 : 0; // 높이를 조금씩 다르게
    const st = new THREE.Mesh(strapGeo, strapMat); st.position.set(x, 1.83 + dy / 2, 1.5 * s); st.scale.y = 1 - dy * 3; S.add(st);
    const r = new THREE.Mesh(ringGeo, ringMat); r.position.set(x, 1.68 + dy, 1.5 * s); S.add(r);
  }
  for (const zz of [1.92, 2.0, 2.08, 2.16, 2.24]) cyl(.009, 14.4, M.steel, 0, 1.93, zz * s, 'x', S, 6);
  for (let x = -7.2; x <= 7.21; x += 2.4) bx(.03, .05, .42, M.brushed, x, 1.92, 2.08 * s);

  // 객차 양 끝 (노약자석 쪽)
  for (const e of [-1, 1]) {
    const xc = 10.125 * e;
    bx(1.75, .98, .05, M.panel, xc, .49, z);
    bx(1.75, .17, .05, M.panel, xc, 1.965, z);
    bx(.75, .9, .05, M.panel, 9.625 * e, 1.43, z);
    bx(.15, .9, .05, M.panel, 10.925 * e, 1.43, z);
    pl(.85, .9, M.glass, 10.425 * e, 1.43, 2.31 * s, f);
    bx(1.5, .15, .55, prioMat, 10.2 * e, .57, 1.85 * s);
    cyl(.075, 1.5, prioMat, 10.2 * e, .565, 1.58 * s, 'x');
    bx(1.5, .3, .42, heaterMat, 10.2 * e, .2, 1.95 * s);
    const b = bx(1.5, .56, .1, prioMat, 10.2 * e, .9, 2.1 * s); b.rotation.x = .07 * s;
    cyl(.022, 2.38, M.steel, 9.4 * e, 1.19, 1.5 * s);
    cyl(.022, .78, M.steel, 9.4 * e, 1.45, 1.89 * s, 'z');
    pl(.75, 1.05, M.glass, 9.4 * e, .9, 1.89 * s, 'px');
    cyl(.018, 1.6, M.steel, 10.2 * e, 1.95, 1.5 * s, 'x');
    slab(10.15 * e, 1.5, 2.3 - .35 * .15, 2.05 + .27 * .15, 2.3 - .35 * .85, 2.05 + .27 * .85, s, prioSign, .004);
  }

  // 출입문 (x = ±8.6): 문틀, 두 짝 문, 문 위 LED 안내판, 노선도, 닫힘 경고등
  for (const e of [-1, 1]) {
    const dx = 8.6 * e;
    bx(1.3, .15, .05, M.panel, dx, 1.975, z);
    for (const o of [-1, 1]) bx(.06, 1.9, .1, M.steel, dx + o * .68, .95, z);
    bx(1.42, .05, .1, M.steel, dx, 1.915, z);
    pl(1.3, .24, M.brushed, dx, .003, 2.2 * s, 'up');
    pl(1.3, .07, M.yellow, dx, .004, 2.03 * s, 'up');
    for (const o of [-1, 1]) {
      const g = leaf(S, .66, 1.9, 0, f, true);
      g.position.set(dx + o * .33, 0, 2.36 * s);
      bx(.025, 1.9, .05, M.rubber, -o * .32, .95, 0, g);
      doorLeaves.push({ g, x0: dx, o, w: .66 });
    }
    bx(.92, .14, .04, M.dark, dx, 1.975, (2.3 - .04) * s);
    pl(.86, .1, ledMat, dx, 1.975, (2.3 - .065) * s, f);
    const lamp = bx(.05, .05, .03, basic(0x3a0a0a), dx + .55 * e * s, 1.975, (2.3 - .04) * s);
    lamps.push(lamp);
    slab(dx, 1.25, 2.3 - .35 * .1, 2.05 + .27 * .1, 2.3 - .35 * .9, 2.05 + .27 * .9, s, basic(0xffffff, mapTex[s]), .004);
  }
}

// 객차 끝벽: 연결문(유리 너머 옆 칸), 소화기, 비상인터폰
const nextCar = ctex(256, 512, (g, w, h) => {
  const vx = w / 2, vy = h * .46;
  g.fillStyle = '#c9ccca'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#eef0ef'; poly(g, [[0, 0], [w, 0], [vx + 34, vy - 46], [vx - 34, vy - 46]]);
  g.fillStyle = '#8f918c'; poly(g, [[0, h], [w, h], [vx + 34, vy + 70], [vx - 34, vy + 70]]);
  g.fillStyle = '#3d66b5';
  poly(g, [[0, h * .66], [vx - 34, vy + 36], [vx - 34, vy + 48], [0, h * .76]]);
  poly(g, [[w, h * .66], [vx + 34, vy + 36], [vx + 34, vy + 48], [w, h * .76]]);
  g.strokeStyle = '#ffffff'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(w * .22, 0); g.lineTo(vx - 14, vy - 46); g.moveTo(w * .78, 0); g.lineTo(vx + 14, vy - 46); g.stroke();
  g.fillStyle = '#a3a9ae'; g.fillRect(vx - 34, vy - 46, 68, 116);
  g.fillStyle = '#26292d'; g.fillRect(vx - 20, vy - 30, 40, 46);
});
for (const e of [-1, 1]) {
  const xw = 11 * e, f = e > 0 ? 'nx' : 'px';
  for (const zz of [-1.4, 1.4]) pl(1.8, 2.5, M.panel, xw, 1.25, zz, f);
  pl(1.0, .5, M.panel, xw, 2.25, 0, f);
  bx(.05, 1.0, 1.0, M.steel, xw, .5, 0);
  bx(.05, .25, 1.0, M.steel, xw, 1.875, 0);
  for (const zz of [-.45, .45]) bx(.05, .75, .1, M.steel, xw, 1.375, zz);
  pl(.8, .75, M.glass, xw - .03 * e, 1.375, 0, f);
  pl(1.0, 2.0, basic(0xffffff, nextCar), xw + .4 * e, 1.0, 0, f);
  bx(.1, .55, .32, M.red, xw - .05 * e, .45, -1.7); // 소화기함
  bx(.03, .32, .22, M.brushed, xw - .02 * e, 1.35, 1.3); // 비상인터폰
  cyl(.035, .02, M.red, xw - .04 * e, 1.4, 1.3, 'x');
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.rubber);
  dome.rotation.x = Math.PI; dome.position.set(xw - .5 * e, 2.5, 0); S.add(dome); // CCTV
}

// ---- 창밖: 터널 (조각을 이어 붙여서 계속 흘러가게) ----
const SEG = 4, TUN = 52; // 조각 길이, 터널 범위(±)
const tunnel = [];
const concMat = lam(0x8a8a8a, concreteTex); // 터널은 어둡게
const tunLamp = basic(0xffe2a0), exitGreen = basic(0x22dd66);
for (const s of [-1, 1]) for (let i = 0; i < (TUN * 2) / SEG; i++) {
  const g = new THREE.Group(); S.add(g);
  g.position.x = -TUN + SEG / 2 + i * SEG;
  pl(SEG, 6, concMat, 0, 1.5, 3.5 * s, wallFace(s), g);
  cyl(.06, SEG, M.cable, 0, 1.12, 3.42 * s, 'x', g, 6);
  cyl(.035, SEG, M.cable, 0, 1.26, 3.44 * s, 'x', g, 6);
  cyl(.03, SEG, lam(0x4a3a20), 0, 1.36, 3.45 * s, 'x', g, 6);
  bx(.06, .4, .12, M.gray, 0, 1.2, 3.42 * s, g);
  if (i % 3 === 0) bx(.55, .07, .07, tunLamp, 1, 1.6, 3.44 * s, g);
  if (i % 7 === 3) bx(.3, .14, .03, exitGreen, -1, 2.1, 3.47 * s, g);
  tunnel.push(g);
}

// ---- 역 승강장 (양쪽 상대식, 스크린도어) ----
const SL = 40; // 승강장 반 길이
const ST = new THREE.Group(); S.add(ST);
const wallMat = lam(0xd9d9d9, tileTex), pillarMat = lam(0xd9d9d9, pillarTex);
const signTex = { 1: ctex(1024, 300), '-1': ctex(1024, 300) };
const signMat = { 1: basic(0xffffff, signTex[1]), '-1': basic(0xffffff, signTex[-1]) };
const trTex = ctex(512, 160), trMat = basic(0xffffff, trTex), trMeshes = [];
const exitMat = basic(0xffffff, ctex(512, 110, (g, w, h) => {
  g.fillStyle = '#2b2c2e'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd200'; g.textAlign = 'left'; g.textBaseline = 'middle';
  fit(g, '나가는 곳', 24, 42, 220, 40); fit(g, 'Exit', 24, 84, 200, 26, '600');
  for (let i = 0; i < 4; i++) {
    g.fillStyle = '#ffd200'; g.beginPath(); g.arc(270 + i * 56, 55, 22, 0, 7); g.fill();
    g.fillStyle = '#2b2c2e'; g.textAlign = 'center'; fit(g, String(i + 1), 270 + i * 56, 57, 30, 28); g.textAlign = 'left';
  }
  g.fillStyle = '#fff'; poly(g, [[w - 70, 30], [w - 30, 55], [w - 70, 80]]);
}));
const psdHead = basic(0xffffff, ctex(512, 64, (g, w, h) => {
  g.fillStyle = '#1b1d20'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#7fe3a6'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fit(g, '내선순환 · 강남 방면    안전문', w / 2, h / 2, w - 30, 30, '600');
}));
const poemMat = basic(0xffffff, ctex(256, 300, (g, w, h) => {
  g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#333'; g.textAlign = 'left'; g.textBaseline = 'top';
  fit(g, '빈자리', 24, 24, 200, 30);
  ['덜컹이는 아침에도', '누군가의 자리는', '한 정거장쯤 뒤에', '비어 있기 마련이다'].forEach((t, i) => fit(g, t, 24, 80 + i * 40, 210, 22, '500'));
  g.fillStyle = LINE2; g.fillRect(24, h - 30, 40, 4);
}));
const floorMat = lam(0xffffff, graniteTex), tactMat = lam(0xffffff, tactileTex);
const stCeil = lam(0x3b3e42), stLight = basic(0xf6f9ff);
const psdLeaves = [];
const psdDoors = [-35.4, -30.6, -13.4, -8.6, 8.6, 13.4, 30.6, 35.4]; // 열차 각 칸 문 위치에 맞춤

for (const s of [-1, 1]) {
  const f = wallFace(s), zc = 5.45 * s;
  pl(SL * 2, 6.1, floorMat, 0, 0, zc, 'up', ST);
  pl(SL * 2, .3, tactMat, 0, .004, 2.85 * s, 'up', ST);
  pl(SL * 2, 6.1, stCeil, 0, 3.6, zc, 'down', ST);
  for (let x = -SL + 2; x < SL; x += 4) for (const zz of [3.9, 7]) bx(3, .04, .22, stLight, x, 3.57, zz * s, ST);
  // 뒷벽: 타일, 2호선 초록 띠, 걸레받이
  pl(SL * 2, 3.6, wallMat, 0, 1.8, 8.5 * s, f, ST);
  pl(SL * 2, .14, basic(0x00a84d), 0, 2.62, 8.48 * s, f, ST);
  bx(SL * 2, .12, .04, M.dark, 0, .06, 8.48 * s, ST);
  // 스크린도어 위 머리 부분
  bx(SL * 2, .45, .3, M.brushed, 0, 2.33, 2.6 * s, ST);
  pl(SL * 2, 1.05, stCeil, 0, 3.08, 2.52 * s, f, ST);
  // 스크린도어: 고정 유리판 + 열리는 문
  const gaps = [-SL, ...psdDoors.flatMap(d => [d - .72, d + .72]), SL];
  let k = 0;
  for (let i = 0; i < gaps.length; i += 2) {
    const a = gaps[i], b = gaps[i + 1], n = Math.ceil((b - a) / 1.7), w = (b - a) / n;
    for (let j = 0; j < n; j++, k++) {
      const x = a + w * (j + .5);
      pl(w - .06, 1.98, M.glass, x, 1.09, 2.5 * s, f, ST);
      bx(.06, 2.1, .08, M.steel, a + w * j, 1.05, 2.5 * s, ST);
      if (k % 3 === 1) pl(.8, .235, signMat[s], x, 1.5, 2.48 * s, f, ST);
      else if (k % 3 === 2 && w > .9) pl(.42, .5, poemMat, x, 1.3, 2.48 * s, f, ST);
    }
    bx(b - a, .1, .1, M.steel, (a + b) / 2, .05, 2.5 * s, ST);
  }
  for (const d of psdDoors) {
    pl(1.3, .12, psdHead, d, 2.2, 2.445 * s, f, ST);
    for (const o of [-1, 1]) {
      const g = leaf(ST, .74, 2.08, 0, f, false);
      g.position.set(d + o * .37, 0, 2.58 * s);
      psdLeaves.push({ g, x0: d, o, w: .74 });
    }
  }
  // 기둥 (역 이름표 붙음)
  for (const x of [-30, -18, -6, 6, 18, 30]) {
    bx(.6, 3.6, .6, pillarMat, x, 1.8, 5.6 * s, ST);
    pl(.56, .164, signMat[s], x, 1.6, (5.6 - .302) * s, f, ST);
  }
  // 뒷벽 꾸미기: 역 이름판, 환승 안내, 나가는 곳, 광고, 의자, 쓰레기통, 소화전
  for (const c of [-32, -16, 0, 16, 32]) {
    bx(3.34, 1.06, .06, M.dark, c, 1.75, 8.47 * s, ST);
    pl(3.2, .94, signMat[s], c, 1.75, 8.43 * s, f, ST);
    const tr = pl(1.5, .47, trMat, c + 2.6, 1.75, 8.46 * s, f, ST); trMeshes.push(tr);
    pl(2.2, .47, exitMat, c - 3.4, 2.15, 8.46 * s, f, ST);
    if (c + 8 < SL - 2) {
      bx(3.6, 1.7, .12, M.brushed, c + 8, 1.45, 8.44 * s, ST);
      pl(3.4, 1.5, stationAds[(c / 16 + 2 + (s > 0 ? 0 : 3)) % 6], c + 8, 1.45, 8.37 * s, f, ST);
    }
    bx(2.4, .06, .45, M.steel, c - 4.5, .45, 8.0 * s, ST);
    bx(2.4, .4, .05, M.steel, c - 4.5, .72, 8.24 * s, ST);
    for (const o of [-1, 1]) bx(.06, .45, .4, M.brushed, c - 4.5 + o * 1.05, .22, 8.0 * s, ST);
    cyl(.22, .8, M.brushed, c + 4.4, .4, 8.1 * s, 'y', ST);
    if (Math.abs(c) === 16) {
      bx(.9, 1.2, .2, M.red, c + 5.6, .9, 8.38 * s, ST);
      bx(.5, .12, .02, M.led, c + 5.6, 1.35, 8.27 * s, ST);
    }
  }
  // 승강장 끝벽, 열차와 승강장 사이 틈
  for (const e of [-1, 1]) {
    const w = pl(6.1, 3.6, new THREE.MeshLambertMaterial({ map: concreteTex, side: THREE.DoubleSide }), SL * e, 1.8, zc, 'px', ST);
    w.material.color.set(0x8a8a8a);
  }
  bx(SL * 2, .05, .2, M.rubber, 0, -.3, 2.4 * s, ST);
}

function drawSign(g, w, h, name, nextLeft) { // 역 이름표 (서울 지하철 스타일)
  const i = ORDER.indexOf(name), info = STN[name];
  const prev = ORDER[i - 1], next = ORDER[i + 1];
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.fillStyle = LINE2; g.beginPath(); g.arc(92, 96, 56, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold 70px ${FONT}`; g.fillText('2', 92, 100);
  g.fillStyle = '#444'; g.font = `bold 32px ${FONT}`; g.fillText(String(info.no), 92, 186);
  g.fillStyle = '#111'; fit(g, name, w / 2 + 30, 92, w - 340, 120);
  g.fillStyle = '#555'; fit(g, info.en, w / 2 + 30, 180, w - 340, 42, '600');
  g.fillStyle = LINE2; g.fillRect(0, h - 64, w, 64);
  g.fillStyle = '#fff';
  const L = nextLeft ? next : prev, Rr = nextLeft ? prev : next;
  g.textAlign = 'left'; if (L) fit(g, `◀  ${L}  ${STN[L].en}`, 26, h - 32, w / 2 - 50, 34);
  g.textAlign = 'right'; if (Rr) fit(g, `${Rr}  ${STN[Rr].en}  ▶`, w - 26, h - 32, w / 2 - 50, 34);
}

let stName = '';
function setStation(name) {
  if (!STN[name] || name === stName) return;
  stName = name;
  const info = STN[name];
  for (const s of [1, -1]) { const t = signTex[s]; drawSign(t.g, 1024, 300, name, s > 0); t.needsUpdate = true; }
  wallMat.color.set(info.wall); pillarMat.color.set(info.wall);
  for (const m of trMeshes) m.visible = !!info.tr;
  if (info.tr) {
    const g = trTex.g, [line, col] = info.tr;
    g.fillStyle = col; g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
    fit(g, `${line} 갈아타는 곳`, 28, 62, 456, 54); fit(g, 'Transfer', 28, 120, 300, 32, '600');
    trTex.needsUpdate = true;
  }
}

// ---- 객차 안내판: LED 글자 흐르기, 노선도 ----
let ledMsg = '', ledX = 0, ledT = 1;
function drawLED(dt) {
  ledT += dt;
  if (ledT < .04) return;
  const g = ledTex.g, w = 1024, h = 128;
  ledX -= ledT * 150; ledT = 0;
  g.fillStyle = '#070707'; g.fillRect(0, 0, w, h);
  g.font = `bold 78px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
  const tw = g.measureText(ledMsg).width;
  if (ledX < -tw) ledX = w;
  g.fillStyle = '#ff8a1c'; g.fillText(ledMsg, ledX, h / 2 + 4);
  g.fillStyle = 'rgba(0,0,0,.55)'; // LED 점 무늬
  for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 2, h);
  for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
  ledTex.needsUpdate = true;
}
function setLED(m) { if (m !== ledMsg) { ledMsg = m; ledX = 1024; ledT = 1; } }

function drawMap(g, w, h, idx, stopped, flip) { // idx: 지금 서 있는 역 / 다음 역
  g.fillStyle = '#f6f6f3'; g.fillRect(0, 0, w, h);
  g.fillStyle = LINE2; g.fillRect(0, 0, w, 50);
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
  fit(g, '2호선  내선순환 · 강남 방면', 20, 26, w - 40, 30);
  const n = ORDER.length, x0 = 70, x1 = w - 70, y = 160;
  const X = i => flip ? x1 - (x1 - x0) * i / (n - 1) : x0 + (x1 - x0) * i / (n - 1);
  for (let i = 0; i < n - 1; i++) {
    g.fillStyle = i < idx - (stopped ? 0 : 1) ? '#b8b8b8' : LINE2;
    g.fillRect(Math.min(X(i), X(i + 1)), y - 9, Math.abs(X(i + 1) - X(i)), 18);
  }
  if (!stopped && idx > 0) { // 달리는 중: 지금 구간 화살표
    const a = X(idx - 1), b = X(idx), m = (a + b) / 2, d = Math.sign(b - a);
    g.fillStyle = '#e8312f'; poly(g, [[m - 16 * d, y - 18], [m + 16 * d, y], [m - 16 * d, y + 18]]);
  }
  for (let i = 0; i < n; i++) {
    const x = X(i), cur = i === idx;
    g.fillStyle = cur ? '#e8312f' : '#fff';
    g.strokeStyle = i < idx ? '#b8b8b8' : LINE2; g.lineWidth = 6;
    g.beginPath(); g.arc(x, y, cur ? 17 : 12, 0, 7); g.fill(); g.stroke();
    g.fillStyle = cur ? '#e8312f' : i < idx ? '#9a9a9a' : '#222';
    g.textAlign = 'center';
    fit(g, ORDER[i], x, i % 2 ? y + 52 : y - 48, 150, cur ? 32 : 26);
    if (STN[ORDER[i]].tr) {
      g.fillStyle = STN[ORDER[i]].tr[1];
      g.beginPath(); g.arc(x, i % 2 ? y + 92 : y - 86, 10, 0, 7); g.fill();
    }
  }
}
let mapKey = '';
function setMap(idx, stopped) {
  const key = idx + '/' + stopped;
  if (key === mapKey) return;
  mapKey = key;
  for (const s of [1, -1]) { const t = mapTex[s]; drawMap(t.g, 1024, 300, idx, stopped, s > 0); t.needsUpdate = true; }
}

// 지금 역이 열차 기준 어디 있는지 (game.js의 진행 단계로 계산)
// move 앞 절반 = 떠나온 역이 멀어짐, move 뒤 절반·brake = 다음 역이 다가옴, stop = 바로 옆
function stationNow() {
  if (typeof phase === 'undefined' || typeof STATIONS === 'undefined') return [0, '신림'];
  const Tb = TIMING.brake, Tm = TIMING.move;
  const cur = STATIONS[st], nxt = STATIONS[st + 1] || cur;
  if (phase === 'stop') return [0, cur];
  if (phase === 'brake') { const r = 1 - Math.min(1, pt / Tb); return [V * Tb / 2 * r * r, nxt]; }
  if (pt < Tm / 2) return [-V * pt, cur];
  return [V * (Tm - pt) + V * Tb / 2, nxt];
}

function placeOutside(x) {
  ST.position.x = x;
  ST.visible = Math.abs(x) < SL + 60;
  for (const g of tunnel) g.visible = Math.abs(g.position.x - x) >= SL + SEG / 2;
}

function slideDoors(list, open) {
  for (const d of list) d.g.position.x = d.x0 + d.o * (d.w / 2 + d.w * .98 * open);
}

// 처음 화면: 신림역에 서 있음
setStation('신림');
setMap(1, true);
setLED("신림역입니다.  This stop is Sillim.");
drawLED(0);
placeOutside(0);

// ---- 말풍선/이름표 (캔버스 글자 스프라이트) ----
function label(w = 256) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = 64;
  const tex = new THREE.CanvasTexture(cv);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sp.scale.set(w / 160, .4, 1);
  sp.renderOrder = 9;
  sp.set = (txt, bg = '#fff', fg = '#111') => {
    if (sp.txt === txt + bg) return;
    sp.txt = txt + bg;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, w, 64);
    if (txt) {
      g.font = 'bold 28px sans-serif';
      const tw = Math.min(w - 8, g.measureText(txt).width + 28);
      g.fillStyle = bg;
      g.beginPath();
      g.roundRect ? g.roundRect((w - tw) / 2, 6, tw, 52, 24) : g.rect((w - tw) / 2, 6, tw, 52);
      g.fill();
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, w / 2, 33);
    }
    tex.needsUpdate = true;
  };
  return sp;
}

// ---- 매 프레임 연출 ----
// speed: 0(정지)~1(달리는 중), doorOpen: 0~1
function updateWorld(dt, speed, doorOpen) {
  // 터널 조각 흘려보내기, 역 위치 맞추기
  for (const g of tunnel) {
    g.position.x -= speed * V * dt;
    if (g.position.x < -TUN) g.position.x += TUN * 2;
  }
  const [x, name] = stationNow();
  setStation(name);
  placeOutside(x);

  // 문 (열차 문과 스크린도어가 같이 열림)
  slideDoors(doorLeaves, doorOpen);
  slideDoors(psdLeaves, doorOpen);

  // 안내판
  if (typeof phase !== 'undefined') {
    const cur = STATIONS[st], nxt = STATIONS[st + 1];
    const en = n => STN[n] ? STN[n].en : n;
    const tr = n => STN[n] && STN[n].tr ? `  ${STN[n].tr[0]}으로 갈아타실 분은 이번 역에서 내리세요.` : '';
    if (phase === 'stop') {
      setLED(`${cur}역입니다.  This stop is ${en(cur)}.  내리실 문은 양쪽입니다.`);
      setMap(ORDER.indexOf(cur), true);
    } else if (nxt) {
      if (phase === 'brake' || pt > TIMING.move * .6) setLED(`이번 역은 ${nxt}역입니다.  This stop is ${en(nxt)}.${tr(nxt)}`);
      else setLED(`이 열차는 강남 방면 내선순환 열차입니다.  다음 역은 ${nxt}역입니다.  The next stop is ${en(nxt)}.`);
      setMap(ORDER.indexOf(nxt), false);
    }
    const closing = phase === 'stop' && pt > TIMING.stop - 1.2;
    for (const l of lamps) l.material.color.set(closing && Math.floor(pt * 4) % 2 ? 0xff2a2a : 0x3a0a0a);
  }
  drawLED(dt);
}

// 카메라: 서 있으면 통로, 앉아 있으면 좌석 위치. 열차 흔들림 포함
function updateCamera(player, speed, T) {
  const shake = speed * Math.sin(T * 9) * .012;
  if (player.seat) C.position.set(player.seat.x, 1.15 + shake, player.seat.z * .75);
  else C.position.set(player.x + shake, 1.6 + shake * .6, 0);
  C.rotation.set(0, player.yaw, Math.sin(T * 1.7) * .006 * speed);
}

function resizeIfNeeded() {
  const w = innerWidth, h = innerHeight;
  if (R.domElement.width !== Math.floor(w * R.getPixelRatio())) {
    R.setSize(w, h);
    C.aspect = w / h;
    C.updateProjectionMatrix();
  }
}
