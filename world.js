// ① 월드·연출 담당: 지하철 칸, 조명, 문, 창밖(터널·역), 흔들림, 카메라
// 다른 파일에서 쓰는 것: S(씬), C(카메라), R(렌더러), box(), label(), updateWorld(), updateCamera()
// 객차는 서울 2호선 신형 전동차, 역은 스크린도어가 있는 지하 상대식 승강장을 본떴다.
// 좌표: x = 열차 진행 방향(+x 쪽으로 달림), z = 양쪽 벽(±1.5), y = 높이(바닥 0). 1 ≈ 1m
// game.js의 STATIONS, st, phase, pt, TIMING을 읽기만 한다 (역 위치·안내 방송 맞추기용)

const R = new THREE.WebGLRenderer({ antialias: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2));
// 실제 카메라처럼: 아주 밝은 곳(흰 벽·조명)이 하얗게 날아가지 않고 부드럽게 눌리며, 명암 대비가 살아남
R.toneMapping = THREE.ACESFilmicToneMapping;
R.toneMappingExposure = .86; // r128의 ACES는 노출을 0.6으로 나눠 씀
document.body.prepend(R.domElement);

const S = new THREE.Scene();
S.background = new THREE.Color(0x050608);
S.fog = new THREE.Fog(0x050608, 30, 90);

const C = new THREE.PerspectiveCamera(70, 1, 0.05, 140);
C.rotation.order = 'YXZ'; // 좌우(y) 먼저 돌고 위아래(x) — 고개를 들어도 화면이 안 기움
S.add(new THREE.HemisphereLight(0xf4f7ff, 0x4a4640, 0.5));
const sun = new THREE.DirectionalLight(0xffffff, 0.22);
sun.position.set(0, 5, 2);
S.add(sun);
for (const x of [-8, -2.7, 2.7, 8]) for (const z of [-.6, .6]) { // 천장 LED 조명 줄 두 개 (위에서 아래로 떨어지는 빛)
  const l = new THREE.PointLight(0xf2f6ff, .36, 7, 2);
  l.position.set(x, 2.25, z);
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
  es.add(new THREE.Mesh(new THREE.BoxGeometry(20, 6, 8), new THREE.MeshBasicMaterial({ color: 0x8a9096, side: THREE.BackSide })));
  for (const z of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(18, .1, .4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    l.position.set(0, 2.8, z); es.add(l);
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(18, .05, .12), new THREE.MeshBasicMaterial({ color: 0xd8dde2 }));
    l2.position.set(0, 2.5, z * 2.4); es.add(l2);
  }
  for (const z of [-1, 1]) for (let x = -8; x <= 8; x += 4) { // 양옆 어두운 창 (반사에 띠가 생김)
    const w = new THREE.Mesh(new THREE.BoxGeometry(3, 1.4, .05), new THREE.MeshBasicMaterial({ color: 0x202428 }));
    w.position.set(x, .4, z * 3.95); es.add(w);
  }
  const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 1.2, 7.9), new THREE.MeshBasicMaterial({ color: 0xc4c8cc }));
  wall.position.y = -1.6; es.add(wall);
  const f = new THREE.Mesh(new THREE.BoxGeometry(20, .1, 8), new THREE.MeshBasicMaterial({ color: 0x3a3c3e }));
  f.position.y = -2.9; es.add(f);
  const pm = new THREE.PMREMGenerator(R);
  const t = pm.fromScene(es, .02).texture;
  pm.dispose();
  return t;
})();

// 텍스처의 밝기를 높이로 보고 요철 방향(노멀맵)을 만듦. k = 요철 세기, inv = 어두운 곳이 튀어나옴
const NMAP = new Map();
function normalOf(src, k = 2, inv = false) {
  const key = src.uuid + k + inv; if (NMAP.has(key)) return NMAP.get(key);
  const cv = src.cv || src.image, w = cv.width, h = cv.height;
  const d = cv.getContext('2d').getImageData(0, 0, w, h).data, H = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) H[i] = (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) / 255 * (inv ? -1 : 1);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const og = out.getContext('2d'), img = og.createImageData(w, h), o = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = H[y * w + (x + 1) % w] - H[y * w + (x - 1 + w) % w], dy = H[((y + 1) % h) * w + x] - H[((y - 1 + h) % h) * w + x];
    let nx = -dx * k, ny = dy * k, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; o[i] = (nx * .5 + .5) * 255; o[i + 1] = (ny * .5 + .5) * 255; o[i + 2] = (nz * .5 + .5) * 255; o[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.repeat.copy(src.repeat); t.anisotropy = src.anisotropy;
  NMAP.set(key, t); return t;
}
// 광택 재질: r = 거칠기(0 거울 ~ 1 무광), m = 금속성, e = 주변 반사 세기, n = 노멀맵
const lam = (c, map, o = {}) => new THREE.MeshStandardMaterial({ color: c, map: map || null, roughness: o.r ?? .6, metalness: o.m ?? 0, envMap: ENV, envMapIntensity: o.e ?? .45, normalMap: o.n || null });
const basic = (c, map) => new THREE.MeshBasicMaterial({ color: c, map: map || null, toneMapped: false }); // 글씨·화면·불빛은 색 그대로
const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0xdde1e5, metalness: .9, roughness: .26, envMap: ENV }),
  brushed: new THREE.MeshStandardMaterial({ color: 0xb4b9be, metalness: .85, roughness: .45, envMap: ENV }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fb6c0, metalness: .3, roughness: .04, envMap: ENV, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }),
  panel: lam(0xeceeeb, null, { r: .3, e: .7 }),
  ceil: new THREE.MeshStandardMaterial({ color: 0xeceeeb, emissive: 0x5a5c5c, roughness: .35, metalness: .05, envMap: ENV, envMapIntensity: .6 }), // 천장은 조명 받는 면이 아래라 스스로 밝게
  gray: lam(0x8d9296, null, { r: .4, m: .3, e: .7 }),
  dark: lam(0x2a2d31, null, { r: .45, e: .6 }),
  rubber: lam(0x18191b, null, { r: .85, e: .2 }),
  led: basic(0xffffff),
  yellow: lam(0xf2c418, null, { r: .35, e: .6 }),
  red: lam(0xc0392b, null, { r: .3, e: .6 }),
  cable: lam(0x161616, null, { r: .7, e: .3 }),
};

function bx(w, h, d, m, x, y, z, p = S) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); p.add(o); return o;
}
function cyl(r, len, m, x, y, z, axis = 'y', p = S, seg = 24) {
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

// ---- 둥근 모양 도구 ----
function rr(p, x, y, w, h, r) { // p(Shape/Path)에 둥근 사각형. (x,y) = 왼쪽 아래
  r = Math.min(r, w / 2, h / 2);
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  return p;
}
const rgeoCache = {};
function rboxGeo(w, h, d, r) { // 모서리가 둥근 상자 (가운데 기준)
  const key = [w, h, d, r].join();
  if (rgeoCache[key]) return rgeoCache[key];
  const b = Math.min(r, d / 2 - .001, w / 2 - .002, h / 2 - .002);
  const iw = w - 2 * b, ih = h - 2 * b;
  const sh = rr(new THREE.Shape(), -iw / 2, -ih / 2, iw, ih, Math.min(r * .6, iw / 2, ih / 2));
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 6, curveSegments: 8 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return rgeoCache[key] = g;
}
function rbox(w, h, d, r, m, x, y, z, p = S) {
  const o = new THREE.Mesh(rboxGeo(w, h, d, r), m);
  o.position.set(x, y, z); p.add(o); return o;
}
// 둥근 구멍(창문)이 뚫린 판. 판은 xy 평면, 두께 d, z = 두께 가운데. holes = [[cx, cy, w, h, r], ...]
function holed(x0, x1, y0, y1, holes, d, m, z, p = S) {
  const sh = new THREE.Shape();
  sh.moveTo(x0, y0); sh.lineTo(x1, y0); sh.lineTo(x1, y1); sh.lineTo(x0, y1); sh.lineTo(x0, y0);
  for (const [cx, cy, w, h, r] of holes) sh.holes.push(rr(new THREE.Path(), cx - w / 2, cy - h / 2, w, h, r));
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, z - d / 2);
  const o = new THREE.Mesh(g, m); p.add(o); return o;
}
function gasket(cx, cy, w, h, r, t, d, m, z, p = S) { // 둥근 테두리 (창문 고무 패킹)
  const sh = rr(new THREE.Shape(), cx - w / 2 - t, cy - h / 2 - t, w + 2 * t, h + 2 * t, r + t);
  sh.holes.push(rr(new THREE.Path(), cx - w / 2, cy - h / 2, w, h, r));
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, z - d / 2);
  const o = new THREE.Mesh(g, m); p.add(o); return o;
}
function tube(pts, r, m, closed = false, p = S, seg = 64) { // 구부러진 파이프
  const c = new THREE.CatmullRomCurve3(pts.map(a => new THREE.Vector3(...a)), closed, 'catmullrom', .25);
  const o = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 16, closed), m);
  p.add(o); return o;
}
const wallFace = s => s > 0 ? 'nz' : 'pz'; // 양쪽 벽이 통로(가운데)를 바라보는 방향

// ---- 역 정보 (신림 → 강남, 2호선 외선순환) ----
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
  강남: { en: 'Gangnam', no: 222, wall: 0xdedfe2, tr: ['신분당선', '#d4003b'] },
  역삼: { en: 'Yeoksam', no: 221 },
};
const ORDER = Object.keys(STN);

// ---- 텍스처 ----
const floorTex = ctex(512, 512, (g, w, h) => {
  g.fillStyle = '#8e908b'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 9000, ['#6c6e6a', '#b6b8b2', '#a39c8d', '#5a5c58']);
}, 8, 2);
function fabric(g, w, h) { // 좌석 모켓 천 (색은 재질 색으로 입힘)
  g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 9000, ['#b4b4b4', '#f2f2f2', '#a0a0a0'], 1.1);
  g.fillStyle = 'rgba(255,255,255,.22)';
  for (let y = 4; y < h; y += 10) for (let x = (y / 10 % 2) * 5; x < w; x += 10) g.fillRect(x, y, 3, 3);
}
// 텍스처 좌표가 실제 길이(1 = 1m)라서 repeat = 1m에 무늬 몇 번
const fabricTex = ctex(256, 256, fabric, 2.5, 2.5);
const quiltTex = ctex(256, 256, (g, w, h) => { // 등받이: 가로 누빔선
  fabric(g, w, h);
  for (let y = 0; y < h; y += 64) {
    g.fillStyle = 'rgba(0,0,0,.38)'; g.fillRect(0, y, w, 4);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, y + 4, w, 3);
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < w; x += 8) g.fillRect(x, y + 10, 4, 1.5); // 박음질
  }
}, 2.5, 2.5);
const grillTex = ctex(64, 64, (g, w, h) => { // 좌석 아래 히터 통풍구
  g.fillStyle = '#6a6e72'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1e2022';
  for (let y = 8; y < h; y += 16) for (let x = 4; x < w; x += 32) g.fillRect(x, y, 24, 5);
}, 12, 12);
const aoTex = ctex(64, 64, (g, w, h) => { // 바닥 그림자 (한쪽이 진함)
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});
const aoRoundTex = ctex(64, 64, (g, w, h) => { // 동그란 그림자
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});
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

// ---- 객차 (서울 2호선 신형 전동차를 본뜸) ----
// 폭 약 3.8m, 한쪽 벽에 문 4개, 문 사이마다 7인석, 객차 양 끝에 3인 노약자석 → 한쪽 27자리, 모두 54자리
const CAR_W = 1.8, CAR_OUT = 1.92;                 // 안쪽 벽 |z|, 바깥 차체 |z| (통로가 넓은 신형 전동차 느낌)
const DOORS_X = [-8.1, -2.7, 2.7, 8.1], DOOR_W = 1.3; // 문 가운데 x (양쪽 벽이 같음)
const SEAT_W = .48, SEAT_Z = 1.41;                 // 한 자리 폭, 방석 가운데 |z|
const AISLE = .8;                                  // 서서 다닐 수 있는 통로 |z| (문 앞은 더 들어감)
const GAP = .53;                                   // 예전(폭 4.9m) 객차에 맞춰 만든 승강장·터널을 선로 쪽으로 당기는 거리
const BENCHES = [[-7.08, -3.72], [-1.68, 1.68], [3.72, 7.08]]; // 7인석 x 범위
const PRIO_BENCHES = [[-10.64, -9.2], [9.2, 10.64]];           // 3인 노약자석 x 범위
const seatXs = bs => bs.flatMap(([a, b]) => Array.from({ length: Math.round((b - a) / SEAT_W) }, (_, i) => +(a + SEAT_W * (i + .5)).toFixed(3)));
const SEAT_XS = seatXs(BENCHES), PRIO_XS = seatXs(PRIO_BENCHES); // passengers.js가 자리 목록으로 씀
const nearDoor = x => DOORS_X.reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a);
// 문과 문 사이 벽 구간, 구간마다 창문 (긴 구간은 2개, 끝 구간은 1개). 창 = [cx, cy, w, h, r]
const PIERS = [[-10.95, -8.75], [-7.45, -3.35], [-2.05, 2.05], [3.35, 7.45], [8.75, 10.95]];
const WINDOWS = PIERS.flatMap(([a, b]) => { const c = (a + b) / 2; return b - a > 3 ? [[c - .86, 1.45, 1.5, .82, .11], [c + .86, 1.45, 1.5, .82, .11]] : [[c, 1.45, .95, .82, .11]]; });

// 단면 pts([[|z|, y], ...])를 x0~x1로 늘인 곡면 (s = 벽 쪽 ±1). 양면으로 그림
function ribbon(pts, x0, x1, s, m, p = S) {
  const pos = [], uv = [], idx = [];
  let acc = 0;
  pts.forEach(([z, y], i) => {
    if (i) acc += Math.hypot(z - pts[i - 1][0], y - pts[i - 1][1]);
    pos.push(x0, y, z * s, x1, y, z * s); uv.push(0, acc, x1 - x0, acc);
  });
  for (let i = 0; i < pts.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  m.side = THREE.DoubleSide;
  const o = new THREE.Mesh(g, m); p.add(o); return o;
}
function curve(a, c, b, n = 8) { // a → b 로 휘는 2차 곡선 위의 점들 (c = 당기는 점)
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
  });
}

// 재질: 흰 FRP 벽(살짝 광택), 천장, 반질반질한 바닥
const panelMat = new THREE.MeshStandardMaterial({ color: 0xeef0ec, roughness: .22, metalness: .05, envMap: ENV, envMapIntensity: 1 });
const carCeil = new THREE.MeshStandardMaterial({ color: 0xf2f3f0, emissive: 0x4a4c4c, roughness: .35, metalness: .05, envMap: ENV, envMapIntensity: .6 });
const coveMat = new THREE.MeshStandardMaterial({ color: 0xe6e8e5, emissive: 0x262828, roughness: .3, metalness: .05, envMap: ENV, envMapIntensity: .7 });
floorTex.repeat.set(8, 1.4);
const carFloor = new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, normalMap: normalOf(floorTex, .5), roughness: .3, metalness: 0, envMap: ENV, envMapIntensity: .9 });
pl(22, CAR_W * 2, carFloor, 0, 0, 0, 'up'); // 바닥
pl(22, .76, new THREE.MeshStandardMaterial({ color: 0x9aa0a4, map: ventTex, normalMap: normalOf(ventTex, 3), emissive: 0x303436, emissiveMap: ventTex, roughness: .4, metalness: .3, envMap: ENV, envMapIntensity: .5 }), 0, 2.468, 0, 'down'); // 천장 가운데 (환기구, 짙은 회색)

// 좌석 재질: [방석, 엉덩이 패드, 등받이]. 일반석은 파랑, 노약자석은 빨강
const fabricMat = (c, map) => new THREE.MeshStandardMaterial({ color: c, map, normalMap: normalOf(map, 2.5), normalScale: new THREE.Vector2(.8, .8), roughness: .95, metalness: 0, envMap: ENV, envMapIntensity: .15 });
const SEAT_BLUE = [fabricMat(0x2b3b7c, fabricTex), fabricMat(0x24336c, fabricTex), fabricMat(0x2b3b7c, quiltTex)];
const SEAT_PRIO = [fabricMat(0xd65a7c, fabricTex), fabricMat(0xbf4a6c, fabricTex), fabricMat(0xd65a7c, quiltTex)];
const shellMat = new THREE.MeshStandardMaterial({ color: 0xe6e9ec, roughness: .28, metalness: .05, envMap: ENV, envMapIntensity: .8 }); // 의자 셸 (흰 플라스틱)
const partMat = new THREE.MeshStandardMaterial({ color: 0xb4b9be, roughness: .4, metalness: .2, envMap: ENV, side: THREE.DoubleSide }); // 좌석 끝 회색 칸막이
const heaterMat = lam(0xffffff, grillTex, { r: .45, m: .4, n: normalOf(grillTex, 4) });
const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false });
const aoRoundMat = new THREE.MeshBasicMaterial({ map: aoRoundTex, transparent: true, depthWrite: false });
const ringGeo = (() => { // 세모 손잡이 (모서리가 둥근 삼각형 고리)
  const A = [0, .072], B = [-.07, -.05], Cc = [.07, -.05];
  const P = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0];
  const pts = [P(A, B, .2), P(B, A, .2), P(B, Cc, .2), P(Cc, B, .2), P(Cc, A, .2), P(A, Cc, .2)].map(a => new THREE.Vector3(...a));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', .3), 64, .012, 12, true);
})();
const gripGeo = new THREE.CylinderGeometry(.017, .017, .1, 16); gripGeo.rotateZ(Math.PI / 2); // 손잡이 아래 고무 그립
const strapGeo = rboxGeo(.034, .2, .012, .005);
const buckleGeo = rboxGeo(.044, .03, .022, .008);
const clampGeo = new THREE.CylinderGeometry(.027, .027, .055, 20); clampGeo.rotateZ(Math.PI / 2);
const ringMat = new THREE.MeshStandardMaterial({ color: 0xd9dde1, roughness: .25, metalness: 0, envMap: ENV, envMapIntensity: .6 });
const ringRed = new THREE.MeshStandardMaterial({ color: 0xc8303a, roughness: .25, metalness: 0, envMap: ENV, envMapIntensity: .6 }); // 노약자석 앞 빨간 손잡이
const bracketMat = new THREE.MeshStandardMaterial({ color: 0xf2f3f1, roughness: .25, metalness: .05, envMap: ENV }); // 손잡이 봉을 거는 흰 곡선 받침
const strapMat = lam(0x8d9296, null, { r: .7 }), gripMat = lam(0x2b2d30, null, { r: .8, e: .2 });

function decal(w, h, m, x, z, rotZ = 0) { // 바닥에 깔리는 그림자
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.position.set(x, .003, z); o.rotation.set(-Math.PI / 2, 0, rotZ); o.renderOrder = 1; S.add(o); return o;
}
function pole(x, z, y0 = 0, y1 = 2.44) { // 세로 봉 + 바닥·천장 받침
  cyl(.022, y1 - y0, M.steel, x, (y0 + y1) / 2, z, 'y', S, 16);
  cyl(.05, .02, M.steel, x, y0 + .01, z, 'y', S, 20);
  cyl(.035, .04, M.steel, x, y0 + .04, z, 'y', S, 16);
  cyl(.045, .03, M.steel, x, y1 - .015, z, 'y', S, 20);
  if (y0 === 0) decal(.35, .35, aoRoundMat, x, z);
}
// 한 사람 자리 (폭 w): 흰 플라스틱 셸 위에 남색 방석(위가 .645)과 등 쿠션, 받침판
function seatUnit(x, w, s, mats) {
  const [cm, pm, bm] = mats, Z = v => (CAR_W - v) * s; // v = 벽에서 떨어진 거리
  rbox(w, .07, .5, .03, shellMat, x, .55, Z(.4));
  rbox(w - .06, .08, .44, .035, cm, x, .605, Z(.42));
  rbox(w - .16, .012, .26, .006, pm, x, .646, Z(.44));
  const sh = rbox(w, .6, .05, .025, shellMat, x, .9, Z(.11)); sh.rotation.x = .12 * s;
  const b = rbox(w - .07, .46, .06, .03, bm, x, .91, Z(.16)); b.rotation.x = .12 * s;
  rbox(w - .02, .025, .46, .01, M.brushed, x, .5, Z(.39));
}
function bench(x0, x1, s, mats) { // 한 자리씩 나뉜 긴 의자 + 히터 + 끝 덮개 + 바닥 그림자
  const n = Math.round((x1 - x0) / SEAT_W), w = (x1 - x0) / n, Z = v => (CAR_W - v) * s;
  for (let i = 0; i < n; i++) seatUnit(x0 + w * (i + .5), w - .022, s, mats);
  rbox(x1 - x0 - .06, .3, .3, .04, heaterMat, (x0 + x1) / 2, .27, Z(.3));
  for (const x of [x0, x1]) rbox(.03, .26, .5, .012, M.brushed, x, .5, Z(.38));
  decal(x1 - x0 + .2, .8, aoMat, (x0 + x1) / 2, Z(.4), s > 0 ? Math.PI : 0);
}
// 좌석 끝 칸막이: 둥글게 구부린 스테인리스 틀 + 회색 판
function partition(x, s) {
  const zs = v => (CAR_W - v) * s;
  tube([[x, .38, zs(.02)], [x, .38, zs(.6)], [x, .44, zs(.71)], [x, .56, zs(.75)], [x, 1.32, zs(.75)], [x, 1.44, zs(.71)], [x, 1.5, zs(.6)], [x, 1.5, zs(.02)]], .019, M.steel);
  const g = new THREE.Mesh(new THREE.ShapeGeometry(rr(new THREE.Shape(), -.32, -.52, .64, 1.04, .1), 6), partMat);
  g.position.set(x, .94, zs(.38)); g.rotation.y = Math.PI / 2; S.add(g);
  for (const y of [.38, 1.5]) cyl(.03, .03, M.steel, x, y, zs(.03), 'z', S, 12); // 벽 고정쇠
}
function bentPole(x, s) { // 좌석 끝 봉: 바닥에서 곧게 올라가다 벽 위 천장 쪽으로 휘어 들어감
  const Z = v => (CAR_W - v) * s;
  tube([[x, .02, Z(.8)], [x, 1.0, Z(.8)], [x, 1.72, Z(.8)], [x, 2.02, Z(.66)], [x, 2.2, Z(.44)], [x, 2.28, Z(.3)]], .021, M.steel, false, S, 40);
  cyl(.05, .02, M.steel, x, .01, Z(.8), 'y', S, 20);
  decal(.35, .35, aoRoundMat, x, Z(.8));
}
function strap(x, y, z, rm = ringMat) { // 손잡이 하나: 봉 고정쇠, 끈, 버클, 세모 고리, 그립
  const add = (geo, m, yy) => { const o = new THREE.Mesh(geo, m); o.position.set(x, yy, z); S.add(o); return o; };
  add(clampGeo, gripMat, 1.95);
  const st = add(strapGeo, strapMat, y + .19); st.scale.y = (1.93 - (y + .1)) / .2; st.position.y = (1.93 + y + .1) / 2;
  add(buckleGeo, gripMat, y + .1);
  add(ringGeo, rm, y);
  add(gripGeo, gripMat, y - .05);
}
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
  g.fillStyle = '#d94a4f'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fit(g, '노약자 · 장애인 · 임산부 보호석', w / 2, 50, w - 40, 40); fit(g, 'Priority Seats', w / 2, 96, w - 40, 26, '600');
}));

// 문 한 짝 (가운데에서 양쪽으로 열림)
function leaf(p, w, h, z, face, sticker) {
  const g = new THREE.Group(); p.add(g);
  holed(-w / 2, w / 2, 0, h, [[0, h * .725, w - .16, h * .38, .07]], .04, M.steel, z, g); // 둥근 창이 뚫린 문짝
  gasket(0, h * .725, w - .16, h * .38, .07, .016, .048, M.rubber, z, g);
  pl(w - .12, h * .4, M.glass, 0, h * .725, z, face, g);
  for (const y of [h * .06, h * .3]) bx(w - .02, .008, .042, M.brushed, 0, y, z, g); // 아래쪽 띠
  if (sticker) pl(.3, .11, stickerMat, 0, h * .58, z + (face === 'nz' ? -.025 : .025), face, g);
  return g;
}
const doorLeaves = []; // { g, x0, o }
// 벽 위쪽 단면: 광고판이 붙는 비탈 → 둥글게 휘어 천장으로 (y 2.05 → 2.44)
const BAND = [[CAR_W, 2.05], [CAR_W - .28, 2.26]];
const COVE = curve(BAND[1], [CAR_W - .46, 2.4], [CAR_W - .58, 2.42], 6);
const LIGHT = [[CAR_W - .58, 2.42], [CAR_W - 1.0, 2.458]];  // 길게 이어진 조명 패널
const GREEN = [[CAR_W - 1.0, 2.458], [CAR_W - 1.05, 2.461]]; // 2호선 초록 줄
const CEIL = [[CAR_W - 1.05, 2.461], [.38, 2.468]];
const onBand = (xc, len, s, m, a = .1, b = .9, off = .004) => // 비탈 a~b 부분에 붙는 판 (광고, 노선도)
  slab(xc, len, CAR_W - .28 * a, 2.05 + .21 * a, CAR_W - .28 * b, 2.05 + .21 * b, s, m, off);

for (const s of [-1, 1]) {
  const f = wallFace(s), Z = v => (CAR_W - v) * s;
  // 벽: 문 사이 구간마다 모서리가 둥근 창문, 고무 패킹, 창 아래 턱
  for (const [a, b] of PIERS) {
    const wins = WINDOWS.filter(w => w[0] > a && w[0] < b);
    holed(a, b, 0, 2.05, wins, .05, panelMat, CAR_W * s);
    for (const [cx, cy, w, h, r] of wins) {
      gasket(cx, cy, w, h, r, .028, .07, M.rubber, CAR_W * s);
      pl(w + .1, h + .1, M.glass, cx, cy, (CAR_W + .02) * s, f);
      rbox(w + .08, .025, .07, .01, M.brushed, cx, cy - h / 2 - .02, Z(.03));
    }
  }
  // 위쪽: 광고판 비탈, 둥근 천장, LED 조명 줄
  ribbon(BAND, -11, 11, s, coveMat);
  ribbon(COVE, -11, 11, s, carCeil);
  ribbon(LIGHT, -11, 11, s, basic(0xffffff));
  ribbon(GREEN, -11, 11, s, basic(0x1f9e54));
  ribbon(CEIL, -11, 11, s, carCeil);
  for (const [a, b] of PIERS) {
    const c = (a + b) / 2;
    if (b - a > 3) for (const o of [-1, 1]) {
      const k = Math.round(c / 5.4 + 2) * 2 + (o > 0 ? 1 : 0) + (s > 0 ? 0 : 3);
      onBand(c + o * .95, 1.78, s, M.brushed, .06, .94, .002);
      onBand(c + o * .95, 1.7, s, carAds[k % 6]);
    } else onBand(c, 1.5, s, prioSign, .15, .85);
  }

  // 좌석: 문 사이 7인석, 양 끝 노약자석. 칸막이와 세로 봉 (7인석은 3|4 자리 사이에 봉 하나)
  for (const [a, b] of BENCHES) {
    bench(a, b, s, SEAT_BLUE);
    for (const x of [a - .04, b + .04]) { partition(x, s); bentPole(x, s); }
    bentPole(a + SEAT_W * 3, s);
  }
  for (const [a, b] of PRIO_BENCHES) {
    bench(a, b, s, SEAT_PRIO);
    const xin = Math.abs(a) < Math.abs(b) ? a - .04 : b + .04; // 문 쪽 끝
    partition(xin, s); bentPole(xin, s);
  }
  // 손잡이 봉 (천장에 매달림), 손잡이
  cyl(.018, 21.4, M.steel, 0, 1.95, Z(.8), 'x', S, 16);
  for (let x = -10.2; x <= 10.21; x += 2.04) {
    tube([[x, 2.3, Z(.26)], [x, 2.26, Z(.5)], [x, 2.12, Z(.7)], [x, 1.97, Z(.8)]], .028, bracketMat, false, S, 20); // 흰 곡선 받침
    cyl(.026, .05, M.steel, x, 1.95, Z(.8), 'x', S, 12);
  }
  for (const [a, b] of BENCHES.concat(PRIO_BENCHES))
    for (let x = a + .24, k = 0; x < b; x += .48, k++) strap(x, k % 3 === 1 ? 1.6 : 1.68, Z(.8), Math.abs(x) > 9 ? ringRed : ringMat);
  // 선반: 받침대 + 앞 봉 + 가는 봉 (의자 위에만)
  for (const [a, b] of BENCHES.concat(PRIO_BENCHES)) {
    const n = Math.max(1, Math.round((b - a) / 1.2));
    for (let i = 0; i <= n; i++) {
      const x = a + (b - a) * i / n;
      tube([[x, 1.94, Z(.02)], [x, 1.9, Z(.15)], [x, 1.91, Z(.35)], [x, 1.95, Z(.42)]], .014, M.brushed, false, S, 16);
    }
    cyl(.016, b - a, M.steel, (a + b) / 2, 1.95, Z(.42), 'x', S, 12);
    for (const v of [.34, .26, .18, .1]) cyl(.008, b - a, M.steel, (a + b) / 2, 1.915, Z(v), 'x', S, 6);
  }

  // 출입문 4개: 문틀, 두 짝 문, 문 위 LED 안내판, 노선도, 닫힘 경고등, 문 옆 봉
  for (const dx of DOORS_X) {
    bx(DOOR_W, .15, .05, panelMat, dx, 1.975, CAR_W * s);
    for (const o of [-1, 1]) rbox(.07, 1.92, .1, .025, M.steel, dx + o * .685, .96, CAR_W * s);
    rbox(1.44, .06, .1, .025, M.steel, dx, 1.92, CAR_W * s);
    for (const o of [-1, 1]) pole(dx + o * .8, Z(.18), 0, 2.15);
    pl(DOOR_W, .24, M.brushed, dx, .003, Z(.1), 'up');
    pl(DOOR_W, .07, M.yellow, dx, .004, Z(.27), 'up');
    for (const o of [-1, 1]) {
      const g = leaf(S, .66, 1.9, 0, f, true);
      g.position.set(dx + o * .33, 0, (CAR_W + .055) * s);
      bx(.025, 1.9, .05, M.rubber, -o * .32, .95, 0, g);
      doorLeaves.push({ g, x0: dx, o, w: .66 });
    }
    rbox(.94, .15, .045, .02, M.dark, dx, 1.975, Z(.04));
    pl(.86, .1, ledMat, dx, 1.975, Z(.065), f);
    lamps.push(bx(.05, .05, .03, basic(0x3a0a0a), dx + .55 * s, 1.975, Z(.04)));
    onBand(dx, 1.25, s, basic(0xffffff, mapTex[s]));
  }
}

// 객차 끝벽: 연결문(유리 너머 옆 칸), 소화기, 비상인터폰
const nextCar = ctex(256, 512, (g, w, h) => {
  const vx = w / 2, vy = h * .46;
  g.fillStyle = '#c9ccca'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#eef0ef'; poly(g, [[0, 0], [w, 0], [vx + 34, vy - 46], [vx - 34, vy - 46]]);
  g.fillStyle = '#8f918c'; poly(g, [[0, h], [w, h], [vx + 34, vy + 70], [vx - 34, vy + 70]]);
  g.fillStyle = '#3a63b8';
  poly(g, [[0, h * .66], [vx - 34, vy + 36], [vx - 34, vy + 48], [0, h * .76]]);
  poly(g, [[w, h * .66], [vx + 34, vy + 36], [vx + 34, vy + 48], [w, h * .76]]);
  g.strokeStyle = '#ffffff'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(w * .22, 0); g.lineTo(vx - 14, vy - 46); g.moveTo(w * .78, 0); g.lineTo(vx + 14, vy - 46); g.stroke();
  g.fillStyle = '#a3a9ae'; g.fillRect(vx - 34, vy - 46, 68, 116);
  g.fillStyle = '#26292d'; g.fillRect(vx - 20, vy - 30, 40, 46);
});
for (const e of [-1, 1]) {
  const xw = 11 * e, f = e > 0 ? 'nx' : 'px';
  for (const zz of [-1, 1]) pl(CAR_W - .5, 2.5, panelMat, xw, 1.25, zz * (CAR_W + .5) / 2, f);
  pl(1.0, .5, panelMat, xw, 2.25, 0, f);
  bx(.05, 1.0, 1.0, M.steel, xw, .5, 0);
  bx(.05, .25, 1.0, M.steel, xw, 1.875, 0);
  for (const zz of [-.45, .45]) bx(.05, .75, .1, M.steel, xw, 1.375, zz);
  pl(.8, .75, M.glass, xw - .03 * e, 1.375, 0, f);
  pl(1.0, 2.0, basic(0xffffff, nextCar), xw + .4 * e, 1.0, 0, f);
  bx(.1, .45, .26, M.red, xw - .05 * e, 1.25, -1.2); // 소화기함
  bx(.03, .32, .22, M.brushed, xw - .02 * e, 1.35, 1.2); // 비상인터폰
  cyl(.035, .02, M.red, xw - .04 * e, 1.4, 1.2, 'x');
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.07, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.rubber);
  dome.rotation.x = Math.PI; dome.position.set(xw - .5 * e, 2.44, 0); S.add(dome); // CCTV
}

// ---- 열차 겉모습 (승강장에서 보이는 면): 반짝이는 스테인리스 차체, 둥근 지붕, 2호선 초록 띠, 앞뒤 칸 ----
// 칸 번호: 진행 방향(+x) 맨 앞이 1호차. 우리 칸(cx = 0)은 3호차. 문 번호도 앞쪽 문이 1번
const bodyTex = ctex(512, 512, (g, w, h) => { // 헤어라인 스테인리스 (512px = 2m)
  g.fillStyle = '#d4d8dc'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { // 가로 결
    const v = 190 + Math.random() * 60 | 0;
    g.fillStyle = `rgba(${v},${v + 3},${v + 6},.35)`;
    g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 160, 1);
  }
  g.fillStyle = 'rgba(70,75,80,.55)'; g.fillRect(0, 0, 2, h); g.fillRect(w / 2, 0, 1.5, h); // 판 이음매
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(3, 0, 1, h);
  g.fillStyle = 'rgba(60,65,70,.6)'; for (let y = 16; y < h; y += 64) g.fillRect(6, y, 3, 3); // 리벳
}, .5, .5);
const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: bodyTex, normalMap: normalOf(bodyTex, .6), metalness: .55, roughness: .3, envMap: ENV, envMapIntensity: 1.7 });
const roofMat = new THREE.MeshStandardMaterial({ color: 0xc9ced3, map: bodyTex, metalness: .7, roughness: .4, envMap: ENV });
const glossy = c => new THREE.MeshStandardMaterial({ color: c, metalness: .1, roughness: .22, envMap: ENV, envMapIntensity: .9 });
const stripeMat = glossy(0x00a84d), stripeDark = glossy(0x00753a);
const outGlass = new THREE.MeshStandardMaterial({ color: 0x1d2a33, metalness: .5, roughness: .04, envMap: ENV, transparent: true, opacity: .45, depthWrite: false, side: THREE.DoubleSide });
const doorLampMat = basic(0xff3b30);
const sideLED = basic(0xffffff, ctex(256, 64, (g, w, h) => { // 옆면 행선 표시기
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ff8a1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fit(g, '강남  외선순환', w / 2, h / 2 + 2, w - 16, 34);
  g.fillStyle = 'rgba(0,0,0,.5)'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h); for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
}));
const plateMat = txt => basic(0xffffff, ctex(128, 64, (g, w, h) => {
  g.fillStyle = '#1d1f22'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, txt, w / 2, h / 2 + 2, w - 16, 40);
}));
const carNoMat = n => basic(0xffffff, ctex(256, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.fillStyle = '#2a2d30'; g.textAlign = 'left'; g.textBaseline = 'middle';
  fit(g, `2${n}${String(17 + n).padStart(2, '0')}`, 6, h / 2, w - 12, 44, '600');
}));
const carInside = ctex(1024, 256, (g, w, h) => { // 옆 칸 안쪽 (창 너머로 보이는 맞은편 벽)
  g.fillStyle = '#e9ebe8'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2b3036'; for (let x = 10; x < w; x += 128) g.fillRect(x, 70, 108, 90);
  g.fillStyle = '#3a63b8'; g.fillRect(0, 170, w, 50);
  g.fillStyle = '#2c4f98'; for (let x = 0; x < w; x += 22) g.fillRect(x, 170, 2, 50);
  g.fillStyle = '#8f918c'; g.fillRect(0, 225, w, 31);
  g.fillStyle = '#9aa0a6'; for (let x = 20; x < w; x += 60) g.fillRect(x, 20, 3, 30);
});
const ROOF = curve([CAR_OUT, 2.45], [CAR_OUT, 2.82], [1.0, 2.86], 8).concat([[0, 2.92]]); // 둥근 지붕 단면
const SKIRT = curve([CAR_OUT, -.3], [CAR_OUT, -.42], [CAR_OUT - .16, -.46], 5);        // 아래로 둥글게 말린 치마
const doorNo = d => 4 - DOORS_X.indexOf(nearDoor(d)); // 앞(+x) 문부터 1, 2, 3, 4
function carShell(cx, own) {
  const no = 3 - cx / 22;
  for (const s of [-1, 1]) {
    const z = (CAR_OUT - .02) * s, zo = (CAR_OUT + .002) * s, fo = wallFace(-s); // fo: 바깥(승강장)을 보는 방향
    const doors = DOORS_X.map(d => [cx + d, .955, DOOR_W + .02, 1.93, .05]);
    const wins = WINDOWS.map(([wx, ...r]) => [cx + wx, ...r]);
    holed(cx - 10.95, cx + 10.95, -.3, 2.45, doors.concat(wins), .04, bodyMat, z);
    for (const w of wins) { // 바깥 창: 짙은 유리 + 고무 패킹
      gasket(...w, .035, .03, M.rubber, zo);
      pl(w[2] + .02, w[3] + .02, outGlass, w[0], w[1], (CAR_OUT - .004) * s, fo);
    }
    for (const d of doors) gasket(...d, .03, .03, M.rubber, zo); // 문 둘레 고무
    ribbon(ROOF, cx - 10.95, cx + 10.95, s, roofMat);
    ribbon(SKIRT, cx - 10.95, cx + 10.95, s, bodyMat);
    cyl(.02, 21.9, M.steel, cx, 2.47, (CAR_OUT + .005) * s, 'x', S, 8); // 지붕 빗물받이
    // 2호선 초록 띠 (창 아래 굵은 띠 + 창 위 가는 띠), 문 자리는 끊김
    for (const [a, b] of PIERS) {
      const xm = cx + (a + b) / 2, w = b - a;
      rbox(w, .13, .02, .008, stripeMat, xm, .9, (CAR_OUT + .004) * s);
      rbox(w, .02, .02, .006, stripeDark, xm, .82, (CAR_OUT + .005) * s);
      rbox(w, .05, .02, .008, stripeMat, xm, 1.96, (CAR_OUT + .004) * s);
    }
    bx(21.9, .04, .03, M.brushed, cx, -.02, (CAR_OUT + .005) * s); // 바닥 높이 몰딩
    for (const d of DOORS_X) {
      const dx = cx + d;
      rbox(.09, .05, .04, .015, doorLampMat, dx, 2.02, (CAR_OUT + .01) * s); // 문 위 빨간 표시등
      pl(.2, .1, plateMat(`${no}-${doorNo(d)}`), dx + .85, 1.78, (CAR_OUT + .006) * s, fo); // 문 번호
    }
    for (const e of [-1, 1]) { // 행선 표시기 (창 위)
      rbox(.74, .2, .04, .03, M.dark, cx + 5.4 * e, 2.2, (CAR_OUT + .01) * s);
      pl(.68, .15, sideLED, cx + 5.4 * e, 2.2, (CAR_OUT + .032) * s, fo);
    }
    pl(.6, .15, carNoMat(no), cx - 10.2, .45, (CAR_OUT + .006) * s, fo); // 차량 번호
    if (!own) {
      for (const d of DOORS_X) for (const o of [-1, 1]) { // 닫힌 문
        const g = leaf(S, .66, 1.9, 0, wallFace(-s), false);
        g.position.set(cx + d + o * .33, 0, (CAR_OUT - .06) * s);
      }
      pl(21.9, 1.6, basic(0xffffff, carInside), cx, 1.2, -(CAR_W - .2) * s, wallFace(-s));
    }
  }
  if (!own) {
    pl(21.9, CAR_W * 2, lam(0x8f918c), cx, 0, 0, 'up');
    pl(21.9, CAR_W * 2, basic(0xe6e9ec), cx, 2.45, 0, 'down');
    for (const e of [-1, 1]) pl(CAR_W * 2, 2.6, lam(0x9aa0a6), cx + 10.95 * e, 1.2, 0, e > 0 ? 'nx' : 'px');
  }
}
carShell(0, true);
for (const cx of [-44, -22, 22, 44]) carShell(cx, false);
for (const cx of [-33, -11, 11, 33]) for (const s of [-1, 1]) { // 칸 사이 고무 연결막 (주름)
  bx(.1, 2.5, .04, M.rubber, cx, 1.1, (CAR_OUT - .08) * s);
  for (let i = -2; i <= 2; i++) rbox(.022, 2.5, .05, .01, gripMat, cx + i * .022, 1.1, (CAR_OUT - .06) * s);
}

// ---- 열차 앞뒤 운전실, 차체 아래 대차·바퀴 (승강장에서 열차가 떠나고 들어올 때 보임) ----
// 열차는 5칸 (가운데가 우리 칸). +x 끝이 앞(전조등), -x 끝이 뒤(후미등)
const TRAIN_END = 44 + 10.95;
const CAB = 2.6, CABW = CAR_OUT * 2 - .64; // 운전실 앞면 그림 높이(y -.025 ~ 2.575)와 폭
const cabFace = basic(0xffffff, ctex(512, 512, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, '#9aa1a7'); gr.addColorStop(.5, '#e1e5e8'); gr.addColorStop(1, '#9aa1a7');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // 앞유리 (가운데 비상문 기둥으로 나뉨) + 반사광
  g.fillStyle = '#10171d';
  g.beginPath(); g.roundRect ? g.roundRect(22, 62, w - 44, 170, 30) : g.rect(22, 62, w - 44, 170); g.fill();
  const sh = g.createLinearGradient(0, 62, 0, 232); sh.addColorStop(0, 'rgba(170,200,220,.4)'); sh.addColorStop(.55, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.fillRect(22, 62, w - 44, 170);
  g.fillStyle = '#8c949a'; g.fillRect(w / 2 - 56, 62, 12, 170); g.fillRect(w / 2 + 44, 62, 12, 170);
  // 행선 표시기 (주황 LED)
  g.fillStyle = '#050505'; g.fillRect(w / 2 - 110, 16, 220, 36);
  g.fillStyle = '#ff9a1f'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, '강남  외선', w / 2, 35, 200, 28, '900');
  // 비상문 (가운데) 윤곽
  g.strokeStyle = '#6f777d'; g.lineWidth = 4; g.strokeRect(w / 2 - 44, 232, 88, h - 250);
  // 2호선 초록 띠 (옆면 띠와 같은 높이)
  g.fillStyle = '#00a84d'; g.fillRect(0, 318, w / 2 - 50, 26); g.fillRect(w / 2 + 50, 318, w / 2 - 50, 26);
  g.fillStyle = '#00753a'; g.fillRect(0, 348, w / 2 - 50, 4); g.fillRect(w / 2 + 50, 348, w / 2 - 50, 4);
  // 전조등·후미등 자리 (불은 3D로 따로 켬)
  for (const x of [100, w - 100]) { g.fillStyle = '#2a2e32'; g.beginPath(); g.roundRect ? g.roundRect(x - 62, 396, 124, 44, 14) : g.rect(x - 62, 396, 124, 44); g.fill(); }
  // 2호선 마크
  g.fillStyle = '#00a84d'; g.beginPath(); g.arc(w / 2, 380, 22, 0, 7); g.fill();
  g.fillStyle = '#fff'; fit(g, '2', w / 2, 381, 28, 30, '900');
}));
const headMat = basic(0xfff6d8), tailMat = basic(0xff2a1a), lampOff = lam(0x3a3e42);
for (const e of [1, -1]) {
  const x0 = TRAIN_END * e, nose = .75, ly = 2.575 - 418 / 512 * CAB, lz = (.5 - 100 / 512) * CABW;
  rbox(nose * 2, 3.25, CAR_OUT * 2, .32, bodyMat, x0, 1.275, 0);       // 둥근 앞머리
  pl(CABW, CAB, cabFace, x0 + (nose + .002) * e, 2.575 - CAB / 2, 0, e > 0 ? 'px' : 'nx');
  rbox(.5, .1, CAR_OUT * 2 - .3, .04, M.dark, x0 + nose * e, -.36, 0); // 앞 스커트(배장기)
  bx(.5, .18, .24, M.dark, x0 + (nose + .2) * e, -.5, 0);                // 연결기
  for (const s of [-1, 1]) {                                              // 앞은 하얀 전조등, 뒤는 빨간 후미등이 켜짐
    const x = x0 + (nose + .01) * e, z = s * lz;
    bx(.04, .14, .28, e > 0 ? headMat : tailMat, x, ly, z - .1 * s);
    bx(.04, .14, .16, lampOff, x, ly, z + .14 * s);
  }
}
// 차체 아래: 기기함, 대차, 바퀴 (바퀴는 열차가 움직이면 굴러감)
const underMat = lam(0x26282b), bogieMat = lam(0x1b1c1e), wheelMat = new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: .8, roughness: .4, envMap: ENV });
const WHEEL_R = .34, wheelGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, .1, 32);
const wheels = [];
for (const cx of [-44, -22, 0, 22, 44]) {
  bx(11.6, .36, 2.6, underMat, cx, -.54, 0);                             // 가운데 기기함
  for (const k of [-3.6, 0, 3.6]) bx(2.4, .3, 2.9, lam(0x303236), cx + k, -.53, 0);
  for (const b of [-7.6, 7.6]) {
    bx(3.0, .26, 2.0, bogieMat, cx + b, -.6, 0);                          // 대차 틀
    for (const s of [-1, 1]) bx(.5, .3, .18, M.dark, cx + b, -.52, s * 1.0); // 스프링 상자
    for (const a of [-1.05, 1.05]) {
      cyl(.06, 1.6, M.steel, cx + b + a, -.55, 0, 'z');                   // 차축
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(cx + b + a, -.545, s * .72); w.rotation.x = Math.PI / 2;
        S.add(w); wheels.push(w);
      }
    }
  }
}
// 열차가 d만큼 앞(+x)으로 갔을 때 바퀴 굴리기
function spinWheels(d) { for (const w of wheels) w.rotation.y -= d / WHEEL_R; }

// ---- 창밖: 터널 (조각을 이어 붙여서 계속 흘러가게) ----
const SEG = 4, TUN = 52; // 조각 길이, 터널 범위(±)
const tunnel = [];
const concMat = lam(0x8a8a8a, concreteTex, { r: .9, e: .15, n: normalOf(concreteTex, 2) }); // 터널은 어둡게
const tunLamp = basic(0xffe2a0), exitGreen = basic(0x22dd66);
for (const s of [-1, 1]) for (let i = 0; i < (TUN * 2) / SEG; i++) {
  const g = new THREE.Group(); S.add(g);
  g.position.x = -TUN + SEG / 2 + i * SEG;
  pl(SEG, 6, concMat, 0, 1.5, (3.5 - GAP) * s, wallFace(s), g);
  cyl(.06, SEG, M.cable, 0, 1.12, (3.42 - GAP) * s, 'x', g, 6);
  cyl(.035, SEG, M.cable, 0, 1.26, (3.44 - GAP) * s, 'x', g, 6);
  cyl(.03, SEG, lam(0x4a3a20), 0, 1.36, (3.45 - GAP) * s, 'x', g, 6);
  bx(.06, .4, .12, M.gray, 0, 1.2, (3.42 - GAP) * s, g);
  if (i % 3 === 0) bx(.55, .07, .07, tunLamp, 1, 1.6, (3.44 - GAP) * s, g);
  if (i % 7 === 3) bx(.3, .14, .03, exitGreen, -1, 2.1, (3.47 - GAP) * s, g);
  tunnel.push(g);
}

// ---- 역 승강장 (양쪽 상대식, 스크린도어) ----
const SL = 40; // 승강장 반 길이
const ST = new THREE.Group(); S.add(ST);
const wallMat = lam(0xd9d9d9, tileTex, { r: .18, e: .8, n: normalOf(tileTex, 3) }), pillarMat = lam(0xd9d9d9, pillarTex, { r: .18, e: .8, n: normalOf(pillarTex, 3) });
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
  fit(g, '외선순환 · 강남 방면    안전문', w / 2, h / 2, w - 30, 30, '600');
}));
const poemMat = basic(0xffffff, ctex(256, 300, (g, w, h) => {
  g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#333'; g.textAlign = 'left'; g.textBaseline = 'top';
  fit(g, '빈자리', 24, 24, 200, 30);
  ['덜컹이는 아침에도', '누군가의 자리는', '한 정거장쯤 뒤에', '비어 있기 마련이다'].forEach((t, i) => fit(g, t, 24, 80 + i * 40, 210, 22, '500'));
  g.fillStyle = LINE2; g.fillRect(24, h - 30, 40, 4);
}));
const floorMat = lam(0xffffff, graniteTex, { r: .2, e: .75, n: normalOf(graniteTex, .5) }), tactMat = lam(0xffffff, tactileTex, { r: .45, e: .25, n: normalOf(tactileTex, 8, true) }); tactMat.emissive.set(0x3a2c00);
const stCeil = new THREE.MeshStandardMaterial({ color: 0x9a9ea3, emissive: 0x2e3134, roughness: .45, metalness: .4, envMap: ENV, envMapIntensity: .5 }), stLight = basic(0xf6f9ff);
const stBulk = new THREE.MeshStandardMaterial({ color: 0x6d7378, emissive: 0x24272a, roughness: .35, metalness: .5, envMap: ENV, envMapIntensity: .7, side: THREE.DoubleSide }); // 스크린도어 위 벽 (양쪽에서 보임)
const psdLeaves = [];
const PILLAR_X = [-30, -18, -6, 6, 18, 30];
const psdDoors = [-44, -22, 0, 22, 44].flatMap(cx => DOORS_X.map(d => cx + d)).filter(x => Math.abs(x) < SL - 1.2); // 열차 각 칸 문 위치에 맞춤

// ---- 승강장 시설: 계단·에스컬레이터, 엘리베이터, 매달린 표지판, 자판기 등 ----
// 걷기 막힘 영역 (|z| 기준): [x0, x1, z0, z1, 이름]
const OBST = { 1: [], '-1': [] };
const STAIR = { 1: [-30, -19], '-1': [19, 30] }; // 계단·에스컬레이터 x 범위 (양쪽 승강장이 엇갈리게)
const ELEV = { 1: 11.5, '-1': -11.5 };           // 엘리베이터 x
const RISER = .17, TREAD = .32, NSTEP = 20, LAND = 1.8; // 계단 한 칸 높이·깊이, 칸 수, 위 층계참 길이
const UP = RISER * NSTEP;                        // 계단 꼭대기 높이 (3.4)
function inZone(x, s) { // 계단·엘리베이터 자리에 다른 걸 놓지 않기
  const [x0, x1] = STAIR[s];
  return (x > x0 - 1 && x < x1 + 1) || Math.abs(x - ELEV[s]) < 1.4;
}
function extrudePoly(pts, depth, m, z, p = ST) { // 다각형 판 (xy), 두께 depth, z = 가운데
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.translate(0, 0, z - depth / 2);
  const o = new THREE.Mesh(g, m); p.add(o); return o;
}
const ceilTex = ctex(128, 128, (g, w, h) => { // 알루미늄 띠 천장
  g.fillStyle = '#c3c7cb'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) { g.fillStyle = '#7d8287'; g.fillRect(0, y, w, 3); g.fillStyle = '#e1e4e7'; g.fillRect(0, y + 3, w, 2); }
}, 80, 4);
const stepTex = graniteTex.clone(); stepTex.needsUpdate = true; stepTex.repeat.set(1, 1);
const stepMat = lam(0xffffff, stepTex, { r: .3, e: .6, n: normalOf(stepTex, 1.5) }), nosingMat = lam(0xe8b400, null, { r: .4, m: .3 });
const escTex = ctex(64, 64, (g, w, h) => { // 에스컬레이터 발판 홈
  g.fillStyle = '#3a3d40'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#7a7f84'; for (let x = 2; x < w; x += 6) g.fillRect(x, 0, 2, h);
}, 4, 1);
const escMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: escTex, normalMap: normalOf(escTex, 4), metalness: .6, roughness: .45, envMap: ENV });
const railMat = lam(0x161718, null, { r: .3, e: .6 });
const concourse = basic(0xffffff, ctex(512, 256, (g, w, h) => { // 계단 위로 보이는 대합실
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f4f6f8'); gr.addColorStop(1, '#c9cdd1');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffffff'; for (let x = 30; x < w; x += 110) g.fillRect(x, 14, 70, 8);
  g.fillStyle = '#2b2c2e'; g.fillRect(150, 52, 212, 46);
  g.fillStyle = '#ffd200'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, '나가는 곳  Exit  1 · 2', 256, 76, 196, 26);
  g.fillStyle = '#8d9398'; for (let x = 70; x < w - 60; x += 80) { g.fillRect(x, 160, 14, 70); g.fillRect(x + 14, 175, 40, 10); } // 개찰구
  g.fillStyle = '#00a84d'; g.fillRect(0, 232, w, 6);
}));
const elevSign = basic(0xffffff, ctex(256, 64, (g, w, h) => {
  g.fillStyle = '#1f4fa3'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fit(g, '엘리베이터  Elevator', w / 2, h / 2 + 2, w - 20, 30);
}));
const dirSign = basic(0xffffff, ctex(512, 110, (g, w, h) => {
  g.fillStyle = '#2b2c2e'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#00a84d'; g.beginPath(); g.arc(50, 55, 30, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, '2', 50, 58, 40, 40);
  g.textAlign = 'left'; fit(g, '강남 · 교대 방면', 100, 42, 300, 36); g.fillStyle = '#bbb'; fit(g, 'to Gangnam', 100, 82, 300, 24, '600');
  g.fillStyle = '#fff'; poly(g, [[w - 80, 30], [w - 34, 55], [w - 80, 80]]);
}));
const lcdMat = basic(0xffffff, ctex(512, 160, (g, w, h) => { // 열차 운행 정보 화면
  g.fillStyle = '#0b1830'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#00a84d'; g.fillRect(0, 0, w, 34);
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; fit(g, '열차 운행 정보', 14, 18, 250, 22);
  g.textAlign = 'right'; fit(g, '08:12', w - 14, 18, 120, 22);
  g.textAlign = 'left';
  g.fillStyle = '#ffd200'; fit(g, '이번 열차', 18, 66, 120, 26); fit(g, '다음 열차', 18, 118, 120, 26);
  g.fillStyle = '#fff'; fit(g, '강남 행', 160, 66, 150, 30); fit(g, '강남 행', 160, 118, 150, 30);
  g.fillStyle = '#7fe3a6'; fit(g, '당역 도착', 330, 66, 170, 30); g.fillStyle = '#ddd'; fit(g, '4분 후', 330, 118, 170, 30);
}));
const subwayMap = basic(0xffffff, ctex(512, 226, (g, w, h) => { // 노선도 (가상의 단순한 그림)
  g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#222'; g.textAlign = 'left'; g.textBaseline = 'middle'; fit(g, '수도권 전철 노선도', 14, 18, 300, 20);
  const line = (c, pts, lw = 6) => { g.strokeStyle = c; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
  line('#0052a4', [[20, 120], [180, 110], [330, 70], [500, 60]]);
  line('#ef7c1c', [[120, 220], [200, 150], [300, 110], [380, 30]]);
  line('#00a5de', [[60, 40], [200, 90], [260, 160], [330, 215]]);
  line('#996cac', [[20, 170], [180, 175], [350, 150], [500, 140]]);
  g.strokeStyle = '#00a84d'; g.lineWidth = 8; g.beginPath(); g.ellipse(256, 125, 150, 72, 0, 0, 7); g.stroke();
  g.fillStyle = '#fff'; g.strokeStyle = '#333'; g.lineWidth = 2;
  for (let i = 0; i < 18; i++) { const t = i / 18 * Math.PI * 2; g.beginPath(); g.arc(256 + Math.cos(t) * 150, 125 + Math.sin(t) * 72, 4, 0, 7); g.fill(); g.stroke(); }
}));
const vendTex = ctex(256, 460, (g, w, h) => { // 음료 자판기 앞면
  g.fillStyle = '#e8ecef'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#d62b2b'; g.fillRect(0, 0, w, 54); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, '시원한 음료', w / 2, 28, w - 20, 30);
  g.fillStyle = '#1b1d20'; g.fillRect(14, 64, w - 28, 250);
  const cols = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#ffd166', '#8ecae6', '#06d6a0'];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
    g.fillStyle = cols[(r * 3 + c) % cols.length]; g.fillRect(24 + c * 36, 76 + r * 60, 20, 40);
    g.fillStyle = '#ffffff55'; g.fillRect(27 + c * 36, 80 + r * 60, 4, 30);
    g.fillStyle = '#ff5a3c'; g.fillRect(26 + c * 36, 120 + r * 60, 16, 6);
  }
  g.fillStyle = '#c5ccd2'; g.fillRect(30, 330, 120, 40); g.fillStyle = '#1b1d20'; g.fillRect(180, 330, 50, 70); g.fillRect(190, 345, 30, 6);
  g.fillStyle = '#2b2e31'; g.fillRect(40, 395, 176, 50);
});
const vendMat = lam(0xffffff, vendTex), vendSide = lam(0xd62b2b);
const queueTex = ctex(64, 160, (g, w, h) => { // 바닥 줄서기 화살표
  g.fillStyle = '#00a84d';
  for (let y = 10; y < h; y += 50) poly(g, [[10, y + 30], [32, y], [54, y + 30], [44, y + 30], [32, y + 14], [20, y + 30]]);
});
const queueMat = new THREE.MeshBasicMaterial({ map: queueTex, transparent: true, depthWrite: false });
const guideTex = ctex(64, 64, (g, w, h) => { // 선형 점자블록 (방향 안내)
  g.fillStyle = '#f2c200'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#d4a700'; for (const y of [10, 26, 42]) g.fillRect(0, y, w, 8);
}, 80 / .3, 1);
const guideMat = lam(0xffffff, guideTex);
const doorNoMat = {};
function floorLabel(txt) { // 바닥 문 번호 스티커
  if (doorNoMat[txt]) return doorNoMat[txt];
  const t = ctex(128, 64, (g, w, h) => {
    g.fillStyle = '#ffd200'; g.fillRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#1b1d20'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, txt, w / 2, h / 2 + 2, w - 20, 40);
  });
  return doorNoMat[txt] = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
}
function hang(w, h, m, x, y, z, axis, p = ST) { // 천장에 매다는 양면 표지판. axis 'x' = x 방향을 봄
  const ax = axis === 'x', d = .03;
  bx(ax ? .05 : w + .06, h + .06, ax ? w + .06 : .05, M.dark, x, y, z, p);
  pl(w, h, m, x + (ax ? d : 0), y, z + (ax ? 0 : d), ax ? 'px' : 'pz', p);
  pl(w, h, m, x - (ax ? d : 0), y, z - (ax ? 0 : d), ax ? 'nx' : 'nz', p);
  for (const o of [-1, 1]) cyl(.012, 3.6 - y - h / 2, M.steel, x + (ax ? 0 : o * w * .4), (3.6 + y + h / 2) / 2, z + (ax ? o * w * .4 : 0), 'y', p, 6);
}

// 계단 + 에스컬레이터. d = 올라가는 방향(±x). 돌려주는 값 = 천장이 뚫린 x 범위
function stairs(s) {
  const [x0, x1] = STAIR[s], d = s < 0 ? 1 : -1;
  const xb = d > 0 ? x0 + 1.2 : x1 - 1.2;               // 첫 계단 위치
  const X = t => xb + d * t, run = NSTEP * TREAD, xe = X(run + LAND);
  const zs = 7.725, ws = 1.45, ze = 6.45, we = 1.0;   // 계단·에스컬레이터 가운데 |z|와 폭
  for (let i = 0; i < NSTEP; i++) {
    const h = (i + 1) * RISER, x = X((i + .5) * TREAD);
    bx(TREAD, h, ws, stepMat, x, h / 2, zs * s, ST);
    bx(.05, .012, ws, nosingMat, X(i * TREAD + .03), h + .006, zs * s, ST);
    bx(TREAD, h, we, escMat, x, h / 2, ze * s, ST);
    bx(.025, .008, we, nosingMat, X(i * TREAD + .02), h + .004, ze * s, ST);
  }
  bx(LAND, UP, ws + we + .1, stepMat, X(run + LAND / 2), UP / 2, (zs + ze) / 2 * s, ST); // 위 층계참
  pl(1.2, we, M.brushed, X(-.6), .006, ze * s, 'up', ST);                               // 에스컬레이터 발판 덮개
  // 에스컬레이터 옆 몸체 (승강장 쪽) + 유리 난간 2줄 + 검은 손잡이
  extrudePoly([[X(-1.3), 0], [X(-1.3), .15], [X(0), .15], [X(run), UP + .15], [xe, UP + .15], [xe, 0]], .06, M.brushed, 5.92 * s);
  for (const zz of [5.95, 6.96]) {
    extrudePoly([[X(-1.1), .15], [X(0), .15], [X(run), UP + .15], [X(run + 1), UP + .15], [X(run + 1), UP + 1.05], [X(run), UP + 1.05], [X(0), 1.05], [X(-1.1), 1.05]], .015, M.glass, zz * s);
    tube([[X(-1.2), .95, zz * s], [X(-1.1), 1.08, zz * s], [X(0), 1.08, zz * s], [X(run), UP + 1.08, zz * s], [X(run + 1), UP + 1.08, zz * s], [X(run + 1.1), UP + .95, zz * s]], .035, railMat, false, ST, 80);
  }
  // 벽 쪽 계단 손잡이
  tube([[X(-.3), .9, 8.38 * s], [X(0), .9, 8.38 * s], [X(run), UP + .9, 8.38 * s], [X(run + LAND - .3), UP + .9, 8.38 * s]], .022, M.steel, false, ST, 60);
  for (let t = 0; t <= run; t += 1.6) cyl(.012, .1, M.steel, X(t), t * RISER / TREAD + .85, 8.43 * s, 'z', ST, 6);
  // 천장 뚫린 곳: 비스듬한 천장(소핏), 위쪽 벽, 꼭대기 대합실
  const ts = (3.6 - 2.5) * TREAD / RISER, slope = Math.atan(RISER / TREAD);
  const sof = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(run - ts, UP + 2.5 - 3.6), 2.6), stCeil);
  sof.position.set(X((ts + run) / 2), (3.6 + UP + 2.5) / 2, 7.2 * s);
  sof.rotation.set(Math.PI / 2, 0, 0); sof.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), d * slope); ST.add(sof);
  pl(LAND, 2.6, stCeil, X(run + LAND / 2), UP + 2.5, 7.2 * s, 'down', ST);
  const xs = X(ts), lo = Math.min(xs, xe), hi = Math.max(xs, xe);
  pl(hi - lo, 2.6, wallMat, (lo + hi) / 2, 3.6 + 1.3, 8.5 * s, wallFace(s), ST);
  pl(hi - lo, 2.6, stBulk, (lo + hi) / 2, 3.6 + 1.3, 5.9 * s, wallFace(-s), ST);
  pl(2.6, 2.5, concourse, xe, UP + 1.25, 7.2 * s, d > 0 ? 'nx' : 'px', ST);
  // 안내: 매달린 '나가는 곳' + 에스컬레이터 입구 화살표
  hang(2.2, .47, exitMat, X(-2.2), 2.7, 7.0 * s, 'x');
  const arrow = basic(0xffffff, ctex(64, 64, (g, w, h) => { g.fillStyle = '#00a84d'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; poly(g, [[32, 10], [54, 36], [40, 36], [40, 54], [24, 54], [24, 36], [10, 36]]); }));
  pl(.4, .4, arrow, X(-1.34), .8, 6.45 * s, d > 0 ? 'nx' : 'px', ST);
  OBST[s].push([Math.min(X(-1.3), xe) - .2, Math.max(X(-1.3), xe) + .2, 5.85, 9, 'stair']);
  return [lo, hi];
}

function elevator(s) {
  const ex = ELEV[s], zf = 6.6, zb = 8.45, zm = (zf + zb) / 2, f = wallFace(s);
  for (const o of [-1, 1]) for (const zz of [zf, zb]) bx(.08, 3.6, .08, M.steel, ex + o, 1.8, zz * s, ST);
  for (const o of [-1, 1]) pl(zb - zf, 3.6, M.glass, ex + o, 1.8, zm * s, 'px', ST);
  pl(.55, 3.6, M.glass, ex - .72, 1.8, zf * s, f, ST); pl(.55, 3.6, M.glass, ex + .72, 1.8, zf * s, f, ST);
  pl(.9, 1.4, M.glass, ex, 2.9, zf * s, f, ST);
  bx(1.7, 2.4, 1.5, M.brushed, ex, 1.25, zm * s, ST);                         // 엘리베이터 칸
  bx(1.5, .02, 1.3, M.led, ex, 2.44, zm * s, ST);
  for (const o of [-1, 1]) bx(.44, 2.1, .04, M.steel, ex + o * .22, 1.05, (zf - .05) * s, ST); // 문
  bx(.012, 2.1, .045, M.rubber, ex, 1.05, (zf - .05) * s, ST);
  bx(1.0, .26, .04, M.dark, ex, 2.35, (zf - .05) * s, ST);
  pl(.94, .22, elevSign, ex, 2.35, (zf - .075) * s, f, ST);
  bx(.14, .3, .04, M.steel, ex + .75, 1.1, (zf - .06) * s, ST);                // 호출 버튼
  for (const y of [1.14, 1.04]) cyl(.025, .02, basic(0x7fe3a6), ex + .75, y, (zf - .085) * s, 'z', ST);
  OBST[s].push([ex - 1.15, ex + 1.15, zf - .15, 9, 'elev']);
}

// 선로 쪽 재질 (열차가 떠나면 보임)
const trackWall = lam(0x6a6864, concreteTex, { r: .9, e: .1, n: normalOf(concreteTex, 2) }), sleeperMat = lam(0x5b554d, null, { r: .9, e: .1 });
// 승강장 물품보관함: 앞에 서서 E를 누르면 단계 선택 (game.js가 LOCKER 위치로 거리 판정)
const LOCKER = { x: -4.5, s: -1, z: 7.6 };   // z = 플레이어가 설 수 있는 보관함 앞 |z|
// 실제 역 물품보관함처럼 (위 "나가는 곳" 표지판(1.9m~)을 가리지 않는 높이): 반짝이는 금속 문 12칸(문마다 번호판·LED·손잡이·통풍구), 가운데 터치스크린 키오스크, 위에 불 켜진 간판
// 문 LED 색은 setLockerLeds()로 단계 잠금 상태에 맞춤 (초록 = 열림, 노랑 = 클리어, 빨강 = 잠김)
const lockerLeds = [];
const LK_DOOR = new THREE.MeshStandardMaterial({ color: 0xeef1f4, metalness: .45, roughness: .22, envMap: ENV, envMapIntensity: 1.1 });
const LK_BODY = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: .6, roughness: .35, envMap: ENV });
const LK_GLASS = new THREE.MeshStandardMaterial({ color: 0x0d1014, metalness: .3, roughness: .08, envMap: ENV, envMapIntensity: 1.2 });
const LK_NAVY = new THREE.MeshStandardMaterial({ color: 0x14306b, metalness: .3, roughness: .25, envMap: ENV });
const lkVent = new THREE.MeshBasicMaterial({ transparent: true, map: ctex(64, 32, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(40,46,52,.75)';
  for (let y = 3; y < h; y += 7) g.fillRect(4, y, w - 8, 3);
}) });
const lkSign = basic(0xffffff, ctex(1024, 100, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1d3f86'); gr.addColorStop(1, '#122c62');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd400'; g.fillRect(0, 0, 14, h);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(62, h / 2, 26, 0, 7); g.fill();
  g.fillStyle = '#1d3f86'; g.fillRect(50, 40, 24, 22); g.fillRect(55, 33, 14, 9); // 가방 아이콘
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
  fit(g, '물품보관함', 104, h / 2 + 2, 260, 56);
  g.fillStyle = '#b9cdf5'; fit(g, 'Lockers  ·  储物柜  ·  コインロッカー', 400, h / 2 + 4, 380, 26, '600');
  g.fillStyle = '#ffd400'; g.textAlign = 'right'; fit(g, '단계 선택 (E)', w - 24, h / 2 + 2, 200, 30, '800');
}));
const lkScreen = basic(0xffffff, ctex(360, 480, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0f2c63'); gr.addColorStop(1, '#0a1a3a');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd400'; g.fillRect(0, 0, w, 64);
  g.fillStyle = '#142a55'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, '스마트 보관함', w / 2, 34, w - 30, 34, '900');
  g.fillStyle = '#fff'; fit(g, '단계를 선택하세요', w / 2, 96, w - 40, 26, '800');
  for (let i = 0; i < 12; i++) {
    const c = i % 4, r = i / 4 | 0, x = 22 + c * 80, y = 128 + r * 74;
    g.fillStyle = i < 3 ? '#2fbf71' : '#2a3e66'; g.beginPath(); g.roundRect ? g.roundRect(x, y, 70, 62, 8) : g.rect(x, y, 70, 62); g.fill();
    g.fillStyle = '#fff'; fit(g, String(i + 1).padStart(2, '0'), x + 35, y + 31, 60, 26, '900');
  }
  g.fillStyle = '#ffffff22'; g.fillRect(22, 362, w - 44, 2);
  g.fillStyle = '#cfe0ff'; fit(g, '보관함 앞에서  E  를 누르세요', w / 2, 398, w - 40, 22, '700');
  g.fillStyle = '#2fbf71'; g.beginPath(); g.roundRect ? g.roundRect(60, 424, w - 120, 40, 20) : g.rect(60, 424, w - 120, 40); g.fill();
  g.fillStyle = '#fff'; fit(g, '이용 시작', w / 2, 445, 200, 22, '900');
}));
const lkPlate = n => basic(0xffffff, ctex(96, 48, (g, w, h) => {
  g.fillStyle = '#1b2128'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, String(n).padStart(2, '0'), w / 2, h / 2 + 2, w - 12, 34, '900');
}));
function lockerBank(x, s) {
  const G = new THREE.Group(); G.position.set(x, 0, 8.15 * s); G.rotation.y = s < 0 ? 0 : Math.PI; ST.add(G); // 앞면(+z)이 승강장 쪽
  const W = 3.0, F = .3;                                    // 폭, 앞면 z
  rbox(W, 1.58, .6, .03, LK_BODY, 0, .87, 0, G);            // 몸통
  bx(W - .04, .08, .54, M.dark, 0, .04, -.01, G);            // 받침
  rbox(W + .06, .24, .64, .05, LK_NAVY, 0, 1.78, 0, G);       // 간판 상자
  pl(W - .1, .2, lkSign, 0, 1.78, F + .022, 'pz', G);
  bx(W - .1, .012, .03, basic(0xffffff), 0, 1.65, F + .01, G); // 간판 아래 LED 줄 (문을 비추는 조명)
  for (const o of [-1, 1]) rbox(.04, 1.62, .62, .015, M.steel, o * (W / 2 + .01), .86, 0, G); // 옆 스테인리스 테
  // 가운데 키오스크: 검은 유리판, 터치스크린, 카드 리더, 영수증 구멍, 스피커
  rbox(.76, 1.48, .04, .02, LK_GLASS, 0, .88, F + .02, G);
  pl(.48, .64, lkScreen, 0, 1.22, F + .042, 'pz', G);
  rbox(.52, .68, .012, .01, M.dark, 0, 1.22, F + .036, G);
  rbox(.24, .14, .06, .02, M.brushed, 0, .74, F + .06, G);   // 카드 리더
  bx(.14, .006, .02, basic(0x39e07a), 0, .78, F + .092, G);
  bx(.3, .012, .02, M.rubber, 0, .58, F + .045, G);           // 영수증 구멍
  pl(.22, .1, lkVent, 0, .38, F + .042, 'pz', G);             // 스피커
  // 문 12칸: 왼쪽 2열 + 오른쪽 2열, 3줄. 번호는 줄마다 왼쪽에서 오른쪽 (단계 선택 화면과 같은 순서)
  const cols = [-1.2, -.68, .68, 1.2], cw = .5, rh = .47;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const n = r * 4 + c + 1, cx = cols[c], cy = 1.6 - rh / 2 - r * (rh + .02);
    rbox(cw, rh, .03, .012, LK_DOOR, cx, cy, F + .015, G);
    pl(.11, .055, lkPlate(n), cx - cw / 2 + .085, cy + rh / 2 - .06, F + .032, 'pz', G);
    const led = basic(0x2fdc7a); lockerLeds[n - 1] = led;
    cyl(.012, .01, led, cx + cw / 2 - .06, cy + rh / 2 - .06, F + .035, 'z', G, 10);
    pl(.26, .09, lkVent, cx - .03, cy + .06, F + .032, 'pz', G);
    rbox(.03, .12, .03, .012, M.steel, cx + cw / 2 - .07, cy - .05, F + .045, G); // 손잡이
    cyl(.016, .012, M.dark, cx + cw / 2 - .07, cy + .04, F + .036, 'z', G, 12);    // 열쇠 구멍
  }
}
// 단계 잠금 상태를 보관함 LED에 표시 (game.js가 부름)
function setLockerLeds(open, clear = []) {
  lockerLeds.forEach((m, i) => m.color.set(clear.includes(i) ? 0xffcf2a : i <= open ? 0x2fdc7a : 0xff3b30));
}

for (const s of [-1, 1]) {
  const f = wallFace(s), zc = 5.45 * s;
  pl(SL * 2, 6.1, floorMat, 0, 0, zc, 'up', ST);
  pl(SL * 2, .3, tactMat, 0, .004, 2.85 * s, 'up', ST);
  pl(SL * 2, .3, guideMat, 0, .004, 4.4 * s, 'up', ST); // 방향 안내 점자블록
  // 계단·엘리베이터 (계단 위쪽은 천장을 비움)
  const [oLo, oHi] = stairs(s);
  elevator(s);
  const ceilMat = new THREE.MeshStandardMaterial({ map: ceilTex, normalMap: normalOf(ceilTex, 3), emissive: 0x2e3134, roughness: .35, metalness: .6, envMap: ENV, envMapIntensity: .6 });
  pl(SL * 2, 3.48, ceilMat, 0, 3.6, 4.16 * s, 'down', ST);
  for (const [a, b] of [[-SL, oLo], [oHi, SL]]) pl(b - a, 2.6, ceilMat, (a + b) / 2, 3.6, 7.2 * s, 'down', ST);
  for (let x = -SL + 2; x < SL; x += 4) for (const zz of [3.9, 7]) {
    if (zz === 7 && x + 1.5 > oLo && x - 1.5 < oHi) continue;
    bx(3, .05, .26, M.brushed, x, 3.58, zz * s, ST);
    bx(2.9, .04, .2, stLight, x, 3.56, zz * s, ST);
  }
  for (let x = -36; x <= 36; x += 12) { // CCTV, 스피커
    const dome = new THREE.Mesh(new THREE.SphereGeometry(.08, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.rubber);
    dome.rotation.x = Math.PI; dome.position.set(x + 2, 3.6, 3.3 * s); ST.add(dome);
    rbox(.3, .18, .18, .04, lam(0xe6e8ea), x - 2, 3.5, 5.0 * s, ST);
  }
  // 뒷벽: 타일, 2호선 초록 띠, 걸레받이
  pl(SL * 2, 3.6, wallMat, 0, 1.8, 8.5 * s, f, ST);
  pl(SL * 2, .14, basic(0x00a84d), 0, 2.62, 8.48 * s, f, ST);
  bx(SL * 2, .12, .04, M.dark, 0, .06, 8.48 * s, ST);
  // 스크린도어 위 머리 부분
  bx(SL * 2, .45, .3, M.brushed, 0, 2.33, 2.6 * s, ST);
  pl(SL * 2, 1.05, stBulk, 0, 3.08, 2.52 * s, f, ST);
  // 스크린도어: 고정 유리판 + 열리는 문
  const gaps = [-SL, ...psdDoors.flatMap(d => [d - .72, d + .72]), SL];
  let k = 0;
  for (let i = 0; i < gaps.length; i += 2) {
    const a = gaps[i], b = gaps[i + 1], n = Math.ceil((b - a) / 1.7), w = (b - a) / n;
    for (let j = 0; j < n; j++, k++) {
      const x = a + w * (j + .5);
      pl(w - .06, 1.98, M.glass, x, 1.09, 2.5 * s, f, ST);
      bx(.06, 2.1, .08, M.steel, a + w * j, 1.05, 2.5 * s, ST);
      if (k % 3 === 1) {
        pl(.8, .235, signMat[s], x, 1.5, 2.48 * s, f, ST);
        pl(.8, .235, signMat[-s], x, 1.5, 2.52 * s, wallFace(-s), ST); // 승강장 쪽에서 보이는 면
      } else if (k % 3 === 2 && w > .9) pl(.42, .5, poemMat, x, 1.3, 2.48 * s, f, ST);
    }
    bx(b - a, .1, .1, M.steel, (a + b) / 2, .05, 2.5 * s, ST);
  }
  for (const d of psdDoors) {
    pl(1.3, .12, psdHead, d, 2.2, 2.445 * s, f, ST);
    pl(1.3, .12, psdHead, d, 2.2, 2.755 * s, wallFace(-s), ST);
    for (const o of [-1, 1]) {
      const g = leaf(ST, .74, 2.08, 0, f, false);
      g.position.set(d + o * .37, 0, 2.58 * s);
      if (Math.abs(d) < 11) psdLeaves.push({ g, x0: d, o, w: .74 }); // 우리 칸 문만 열림 (옆 칸은 겉모습만 있음)
      const q = new THREE.Mesh(new THREE.PlaneGeometry(.32, .9), queueMat); // 바닥 줄서기 화살표
      q.position.set(d + o * 1.0, .005, 3.75 * s); q.rotation.set(-Math.PI / 2, 0, s < 0 ? Math.PI : 0); ST.add(q);
    }
    const carNo = 3 - Math.round(d / 22);
    const dn = doorNo(d - Math.round(d / 22) * 22);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(.4, .2), floorLabel(carNo + '-' + dn));
    n.position.set(d, .006, 3.25 * s); n.rotation.set(-Math.PI / 2, 0, s < 0 ? Math.PI : 0); ST.add(n);
  }
  // 기둥 (역 이름표 붙음)
  for (const x of PILLAR_X) {
    bx(.6, 3.6, .6, pillarMat, x, 1.8, 5.6 * s, ST);
    pl(.56, .164, signMat[s], x, 1.6, (5.6 - .302) * s, f, ST);
    pl(.56, .164, signMat[s], x, 1.6, (5.6 + .302) * s, wallFace(-s), ST);
    bx(.62, .12, .62, M.brushed, x, .06, 5.6 * s, ST);
  }
  // 매달린 안내: 열차 운행 정보 화면, 방향 표지판
  for (const x of [-14, 2]) hang(1.4, .44, lcdMat, x, 2.75, 4.3 * s, 'x');
  for (const x of [-26, 14, 32]) if (!inZone(x, s)) hang(2.2, .47, dirSign, x, 2.72, 4.0 * s, 'x');
  // 뒷벽 꾸미기: 역 이름판, 환승 안내, 나가는 곳, 광고·노선도, 의자, 쓰레기통, 소화전, 자판기
  const put = (x, fn) => { if (!inZone(x, s)) fn(); };
  for (const c of [-32, -16, 0, 16, 32]) {
    put(c, () => { bx(3.34, 1.06, .06, M.dark, c, 1.75, 8.47 * s, ST); pl(3.2, .94, signMat[s], c, 1.75, 8.43 * s, f, ST); });
    put(c + 2.6, () => { trMeshes.push(pl(1.5, .47, trMat, c + 2.6, 1.75, 8.46 * s, f, ST)); });
    put(c - 3.4, () => pl(2.2, .47, exitMat, c - 3.4, 2.15, 8.46 * s, f, ST));
    if (c + 8 < SL - 2) put(c + 8, () => {
      bx(3.6, 1.7, .12, M.brushed, c + 8, 1.45, 8.44 * s, ST);
      pl(3.4, 1.5, c === -16 ? subwayMap : stationAds[(c / 16 + 2 + (s > 0 ? 0 : 3)) % 6], c + 8, 1.45, 8.37 * s, f, ST);
    });
    put(c - 4.5, () => {
      if (c === 0 && s === LOCKER.s) return lockerBank(c - 4.5, s); // 이 자리는 의자 대신 물품보관함
      bx(2.4, .06, .45, M.steel, c - 4.5, .45, 8.0 * s, ST);
      bx(2.4, .4, .05, M.steel, c - 4.5, .72, 8.24 * s, ST);
      for (const o of [-1, 1]) bx(.06, .45, .4, M.brushed, c - 4.5 + o * 1.05, .22, 8.0 * s, ST);
    });
    put(c + 3.6, () => cyl(.22, .8, M.brushed, c + 3.6, .4, 8.1 * s, 'y', ST));
    if (Math.abs(c) === 16) put(c + 5.6, () => {
      bx(.9, 1.2, .2, M.red, c + 5.6, .9, 8.38 * s, ST);
      bx(.5, .12, .02, M.led, c + 5.6, 1.35, 8.27 * s, ST);
    });
    if (c === 0) put(5, () => { // 자판기
      const v = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.85, .75), [vendSide, vendSide, vendSide, vendSide, s < 0 ? vendMat : vendSide, s < 0 ? vendSide : vendMat]);
      v.position.set(5, .925, 8.1 * s); ST.add(v);
    });
  }
  // 승강장 끝벽, 열차와 승강장 사이 틈
  for (const e of [-1, 1]) {
    const w = pl(6.1, 3.6, new THREE.MeshStandardMaterial({ map: concreteTex, normalMap: normalOf(concreteTex, 2), roughness: .9, envMap: ENV, envMapIntensity: .1, side: THREE.DoubleSide }), SL * e, 1.8, zc, 'px', ST);
    w.material.color.set(0x8a8a8a);
  }
  bx(SL * 2, .05, .2, M.rubber, 0, -.3, 2.4 * s, ST);
  pl(SL * 2, 1.1, trackWall, 0, -.55, 2.44 * s, wallFace(-s), ST); // 승강장 아래 선로 쪽 벽 (열차가 없을 때 보임)
}
// 선로: 열차가 떠나면 보이는 바닥·레일·침목, 선로 위 천장
pl(SL * 2, 4.9, lam(0x4a4743, concreteTex), 0, -1.1, 0, 'up', ST);
for (const z of [-.72, .72]) {
  bx(SL * 2, .14, .07, M.steel, 0, -.98, z, ST);
  bx(SL * 2, .03, .05, M.brushed, 0, -.9, z, ST);
}
for (let x = -SL + .3; x < SL; x += .6) bx(.22, .1, 2.3, sleeperMat, x, -1.05, 0, ST);
pl(SL * 2, 5.1, lam(0x2a2c2f), 0, 3.7, 0, 'down', ST);
// 승강장은 예전 넓은 객차(폭 4.9m)에 맞춰 만들었으니, 한쪽에만 있는 것들을 선로 쪽으로 GAP만큼 당겨 지금 객차(폭 3.2m)에 붙임
ST.updateMatrixWorld(true);
for (const o of ST.children) {
  const b = new THREE.Box3().setFromObject(o);
  if (b.isEmpty() || b.min.z * b.max.z <= 0) continue; // 선로처럼 양쪽에 걸친 것은 그대로
  o.position.z -= Math.sign(b.min.z + b.max.z) * GAP;
}
for (const s of [-1, 1]) for (const o of OBST[s]) { o[2] -= GAP; o[3] -= GAP; }
LOCKER.z -= GAP;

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
  fit(g, '2호선  외선순환 · 강남 방면', 20, 26, w - 40, 30);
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
  // 승강장에 서 있을 때(인트로·중간에 내림): 역이 기준. 열차가 떠나고 들어오는 건 역을 반대로 밀어서 표현 (game.js intro.sx)
  if (typeof intro !== 'undefined' && intro) return [intro.sx || 0, STATIONS[intro.stn || 0]];
  const Tb = TIMING.brake, Tm = TIMING.move;
  const cur = STATIONS[st], nxt = STATIONS[st + 1] || cur;
  if (phase === 'stop') return [0, cur];
  if (phase === 'brake') { const r = 1 - Math.min(1, pt / Tb); return [V * Tb / 2 * r * r, nxt]; }
  if (pt < Tm / 2) return [-V * pt, cur];
  return [V * (Tm - pt) + V * Tb / 2, nxt];
}

function placeOutside(x) {
  ST.position.x = x;
  ST.visible = Math.abs(x) < SL + 60 || (typeof intro !== "undefined" && !!intro); // 승강장에 서 있으면 항상 보임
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
// w = 캔버스 폭(px, 높이 64 기준). sp.size(h): 세로 크기를 h(m)로. 글자는 2배 해상도로 또렷하게 그림
function label(w = 256) {
  const R2 = 2, W = w * R2, H = 64 * R2;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
  sp.size = h => { sp.h = h; sp.scale.set(h * w / 64, h, 1); return sp; };
  sp.size(.4);
  sp.renderOrder = 9;
  sp.set = (txt, bg = '#fff', fg = '#111') => {
    if (sp.txt === txt + bg) return;
    sp.txt = txt + bg; sp.text = txt;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, W, H);
    if (txt) {
      let px = 46;
      g.font = `700 ${px}px ${FONT}`;
      const room = W - 60, mw = g.measureText(txt).width;
      if (mw > room) { px = Math.max(24, px * room / mw); g.font = `700 ${px}px ${FONT}`; } // 긴 글은 글자를 줄임
      const tw = Math.min(W - 8, g.measureText(txt).width + 44), ph = px + 30, y0 = (H - ph) / 2;
      g.fillStyle = bg;
      g.beginPath();
      g.roundRect ? g.roundRect((W - tw) / 2, y0, tw, ph, ph / 2) : g.rect((W - tw) / 2, y0, tw, ph);
      g.fill();
      g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.18)'; g.stroke(); // 얇은 테두리
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, W / 2, H / 2 + 2);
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
      else setLED(`이 열차는 강남 방면 외선순환 열차입니다.  다음 역은 ${nxt}역입니다.  The next stop is ${en(nxt)}.`);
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
  else C.position.set(player.x + shake, 1.6 + shake * .6 + (player.walking ? Math.sin(T * 8) * .025 : 0), player.z || 0);
  C.rotation.set(player.pitch || 0, player.yaw, Math.sin(T * 1.7) * .006 * speed);
}

// ---- 인트로: 승강장 걷기 ----
// p = { x, z } 승강장 위 위치. 벽·스크린도어·기둥에 막히고, 열린 문(DOORS_X) 앞에서만 열차 쪽으로 들어갈 수 있음.
// 문을 지나 열차 안(|z| < CAR_W - .15)에 들어오면 그 문의 x를, 아니면 null을 돌려줌
const OPEN_DOORS = DOORS_X; // 인트로에서 탈 수 있는 문 x (우리 칸 문 4개)
// open = false면 스크린도어가 닫혀 있어서 열차 쪽으로 못 감
function walkStation(p, dx, dz, open = true) {
  const side = Math.sign(p.z) || -1;
  const near = OPEN_DOORS.reduce((a, b) => Math.abs(b - p.x) < Math.abs(a - p.x) ? b : a);
  let x = p.x + dx, z = Math.abs(p.z + dz);
  if (Math.abs(p.z) < 3.05 - GAP) x = Math.max(near - .45, Math.min(near + .45, x)); // 문틀 사이
  x = Math.max(-38.5, Math.min(38.5, x));
  const door = open ? OPEN_DOORS.find(d => Math.abs(x - d) <= .45) : undefined;
  z = Math.min(7.6 - GAP, Math.max(door === undefined ? 3.05 - GAP : 0, z)) * side;
  for (const px of PILLAR_X) { // 기둥 둘레로 비켜 가기
    const pz = (5.6 - GAP) * side, ox = x - px, oz = z - pz, d = Math.hypot(ox, oz);
    if (d < .7) { x = px + ox / d * .7; z = pz + oz / d * .7; }
  }
  // 계단·에스컬레이터·엘리베이터: 안으로 못 들어감 (밖으로 나갈 수 없음). 막히면 p.blocked에 이름
  p.blocked = null;
  for (const [x0, x1, z0, z1, tag] of OBST[side]) {
    const az = Math.abs(z);
    if (x <= x0 || x >= x1 || az <= z0 || az >= z1) continue;
    const pushL = x - x0, pushR = x1 - x, pushZ = az - z0; // 가장 가까운 쪽으로 밀어냄
    if (pushZ <= pushL && pushZ <= pushR) z = z0 * side; else if (pushL < pushR) x = x0; else x = x1;
    p.blocked = tag;
  }
  p.x = x; p.z = z;
  return door !== undefined && Math.abs(z) < CAR_W - .15 ? door : null;
}
// 열차 안 걷기: 통로(|z|<=AISLE)는 자유롭게, 문 앞에서만 문 쪽으로 더 다가갈 수 있음. 칸 밖으로는 못 나감
function walkCar(p, dx, dz) {
  const inDoor = x => Math.abs(x - nearDoor(x)) < .55; // 문 앞 공간
  let x = Math.max(-10.3, Math.min(10.3, p.x + dx));
  if (Math.abs(p.z) > AISLE && !inDoor(x)) x = p.x; // 문 앞 구석에서는 좌석 쪽으로 못 감
  const lim = inDoor(x) ? CAR_W - .1 : AISLE;
  p.x = x; p.z = Math.max(-lim, Math.min(lim, p.z + dz));
}
function updateWalkCamera(p, yaw, pitch, T, moving) { // 걸을 때 고개가 살짝 흔들림
  const bob = moving ? Math.sin(T * 8) * .03 : 0;
  C.position.set(p.x, 1.6 + bob, p.z);
  C.rotation.set(pitch || 0, yaw, moving ? Math.sin(T * 4) * .004 : 0);
}
// 시작 화면: 승강장에서 열차를 비스듬히 보며 천천히 옆으로 움직이는 카메라
function updateTitleCamera(T) {
  C.position.set(-12 + Math.sin(T * .06) * 3, 1.55, -5.0 + GAP); // 기둥(-18, -6)과 엘리베이터 사이
  C.rotation.set(0, Math.PI - .62 + Math.sin(T * .09) * .05, 0); // 열차가 오른쪽으로 멀어지게
}

function resizeIfNeeded() {
  const w = innerWidth, h = innerHeight;
  if (R.domElement.width !== Math.floor(w * R.getPixelRatio())) {
    R.setSize(w, h);
    C.aspect = w / h;
    C.updateProjectionMatrix();
  }
}
