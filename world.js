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
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 5 });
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
  const o = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 10, closed), m);
  p.add(o); return o;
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

// ---- 객차 ----
pl(22, 4.6, lam(0xffffff, floorTex), 0, 0, 0, 'up'); // 바닥
pl(22, 1.7, new THREE.MeshLambertMaterial({ map: ventTex, emissive: 0x6a6c6c, emissiveMap: ventTex }), 0, 2.5, 0, 'down'); // 천장 가운데 (환기구)

// 좌석 재질: [방석, 가운데 누빔 패드, 등받이]
const SEAT_BLUE = [lam(0x3d66b5, fabricTex), lam(0x2f5297, fabricTex), lam(0x3d66b5, quiltTex)];
const SEAT_PRIO = [lam(0xd9603b, fabricTex), lam(0xb94a2d, fabricTex), lam(0xd9603b, quiltTex)];
const heaterMat = lam(0xffffff, grillTex);
const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false });
const aoRoundMat = new THREE.MeshBasicMaterial({ map: aoRoundTex, transparent: true, depthWrite: false });
const ringGeo = (() => { // 세모 손잡이 (모서리가 둥근 삼각형 고리)
  const A = [0, .072], B = [-.07, -.05], Cc = [.07, -.05];
  const P = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0];
  const pts = [P(A, B, .2), P(B, A, .2), P(B, Cc, .2), P(Cc, B, .2), P(Cc, A, .2), P(A, Cc, .2)].map(a => new THREE.Vector3(...a));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', .3), 48, .012, 8, true);
})();
const gripGeo = new THREE.CylinderGeometry(.017, .017, .1, 10); gripGeo.rotateZ(Math.PI / 2); // 손잡이 아래 고무 그립
const strapGeo = rboxGeo(.034, .2, .012, .005);
const buckleGeo = rboxGeo(.044, .03, .022, .008);
const clampGeo = new THREE.CylinderGeometry(.027, .027, .055, 12); clampGeo.rotateZ(Math.PI / 2);
const ringMat = lam(0xf4f4f0), strapMat = lam(0x8d9296), gripMat = lam(0x2b2d30);

function decal(w, h, m, x, z, rotZ = 0) { // 바닥에 깔리는 그림자
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.position.set(x, .003, z); o.rotation.set(-Math.PI / 2, 0, rotZ); o.renderOrder = 1; S.add(o); return o;
}
function pole(x, z, y0 = 0, y1 = 2.38) { // 세로 봉 + 바닥·천장 받침
  cyl(.022, y1 - y0, M.steel, x, (y0 + y1) / 2, z, 'y', S, 16);
  cyl(.05, .02, M.steel, x, y0 + .01, z, 'y', S, 20);
  cyl(.035, .04, M.steel, x, y0 + .04, z, 'y', S, 16);
  cyl(.045, .03, M.steel, x, y1 - .015, z, 'y', S, 20);
  if (y0 === 0) decal(.35, .35, aoRoundMat, x, z);
}
// 한 사람 자리: 방석(위가 .645), 누빔 패드, 등받이, 허리 받침, 받침판
function seatUnit(x, w, s, mats) {
  const [cm, pm, bm] = mats;
  rbox(w, .15, .58, .065, cm, x, .57, 1.86 * s);
  rbox(w - .24, .014, .4, .006, pm, x, .645, 1.87 * s);
  const b = rbox(w, .52, .11, .05, bm, x, .91, 2.16 * s); b.rotation.x = .1 * s;
  const l = rbox(w - .18, .2, .06, .03, bm, x, .8, 2.09 * s); l.rotation.x = .1 * s;
  rbox(w - .02, .03, .52, .012, M.brushed, x, .48, 1.9 * s);
}
function bench(x0, x1, s, mats, n) { // n자리 긴 의자 + 히터 + 끝 덮개 + 바닥 그림자
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) seatUnit(x0 + w * (i + .5), w - .06, s, mats);
  rbox(x1 - x0 - .1, .26, .34, .04, heaterMat, (x0 + x1) / 2, .26, 2.08 * s);
  for (const x of [x0, x1]) rbox(.03, .24, .6, .012, M.brushed, x, .52, 1.88 * s);
  decal(x1 - x0 + .2, .95, aoMat, (x0 + x1) / 2, 1.85 * s, s > 0 ? Math.PI : 0);
}
// 좌석 끝 칸막이: 둥글게 구부린 스테인리스 틀 + 유리
function partition(x, s) {
  const zs = z => z * s;
  tube([[x, .38, zs(2.28)], [x, .38, zs(1.66)], [x, .44, zs(1.55)], [x, .56, zs(1.51)], [x, 1.32, zs(1.51)], [x, 1.44, zs(1.55)], [x, 1.5, zs(1.66)], [x, 1.5, zs(2.28)]], .019, M.steel);
  const g = new THREE.Mesh(new THREE.ShapeGeometry(rr(new THREE.Shape(), -.33, -.5, .66, 1.0, .08), 6), M.glass);
  g.position.set(x, .94, zs(1.91)); g.rotation.y = Math.PI / 2; S.add(g);
  for (const y of [.38, 1.5]) cyl(.03, .03, M.steel, x, y, zs(2.27), 'z', S, 12); // 벽 고정쇠
}
function strap(x, y, z) { // 손잡이 하나: 봉 고정쇠, 끈, 버클, 세모 고리, 그립
  const add = (geo, m, yy) => { const o = new THREE.Mesh(geo, m); o.position.set(x, yy, z); S.add(o); return o; };
  add(clampGeo, gripMat, 1.95);
  const st = add(strapGeo, strapMat, y + .19); st.scale.y = (1.93 - (y + .1)) / .2; st.position.y = (1.93 + y + .1) / 2;
  add(buckleGeo, gripMat, y + .1);
  add(ringGeo, ringMat, y);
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
  g.fillStyle = '#d9603b'; g.fillRect(0, 0, w, h);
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

for (const s of [-1, 1]) {
  const z = 2.3 * s, f = wallFace(s);
  // 가운데 벽: 모서리가 둥근 창문 3개, 고무 패킹, 창 아래 턱
  bx(15.9, .98, .05, M.panel, 0, .49, z);
  const WIN = [-4.817, 0, 4.817].map(cx => [cx, 1.43, 4.35, .8, .12]);
  holed(-7.95, 7.95, .98, 2.05, WIN, .06, M.panel, z);
  for (const [cx, cy, w, h, r] of WIN) {
    gasket(cx, cy, w, h, r, .028, .07, M.rubber, z);
    pl(w + .1, h + .1, M.glass, cx, cy, 2.32 * s, f);
  }
  rbox(14.4, .025, .07, .01, M.brushed, 0, 1.0, 2.26 * s);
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

  // 좌석 (가운데 6자리: game의 자리 x = -6 ~ 6, 2.4 간격에 맞춤)
  bench(-7.2, 7.2, s, SEAT_BLUE, 6);
  // 칸막이, 세로 봉
  for (const e of [-1, 1]) { partition(7.3 * e, s); pole(7.3 * e, 1.5 * s); }
  pole(0, 1.5 * s);
  // 손잡이 봉 (천장에 매달림), 손잡이
  cyl(.018, 14.6, M.steel, 0, 1.95, 1.5 * s, 'x', S, 16);
  for (let x = -7.2; x <= 7.21; x += 2.4) {
    cyl(.011, .42, M.steel, x, 2.16, 1.5 * s, 'y', S, 8);
    cyl(.026, .05, M.steel, x, 1.95, 1.5 * s, 'x', S, 12);
  }
  for (let x = -6.9, k = 0; x <= 6.95; x += .6, k++) strap(x, k % 3 === 1 ? 1.6 : 1.68, 1.5 * s);
  // 선반: 받침대 + 앞 봉 + 가는 봉
  for (let x = -7.2; x <= 7.21; x += 2.4) {
    tube([[x, 1.94, 2.28 * s], [x, 1.9, 2.15 * s], [x, 1.91, 1.95 * s], [x, 1.95, 1.88 * s]], .014, M.brushed, false, S, 16);
  }
  cyl(.016, 14.4, M.steel, 0, 1.95, 1.88 * s, 'x', S, 12);
  for (const zz of [1.96, 2.04, 2.12, 2.2]) cyl(.008, 14.4, M.steel, 0, 1.915, zz * s, 'x', S, 6);

  // 객차 양 끝 (노약자석 쪽)
  for (const e of [-1, 1]) {
    const xc = 10.125 * e;
    bx(1.75, .98, .05, M.panel, xc, .49, z);
    const hole = [10.425 * e, 1.43, .72, .8, .1];
    holed(Math.min(9.25 * e, 11 * e), Math.max(9.25 * e, 11 * e), .98, 2.05, [hole], .06, M.panel, z);
    gasket(...hole, .028, .07, M.rubber, z);
    pl(.82, .9, M.glass, hole[0], 1.43, 2.32 * s, f);
    bench(Math.min(9.45 * e, 10.95 * e), Math.max(9.45 * e, 10.95 * e), s, SEAT_PRIO, 2);
    partition(9.4 * e, s); pole(9.4 * e, 1.5 * s);
    cyl(.018, 1.6, M.steel, 10.2 * e, 1.95, 1.5 * s, 'x', S, 16);
    strap(10.0 * e, 1.66, 1.5 * s); strap(10.6 * e, 1.66, 1.5 * s);
    slab(10.15 * e, 1.5, 2.3 - .35 * .15, 2.05 + .27 * .15, 2.3 - .35 * .85, 2.05 + .27 * .85, s, prioSign, .004);
  }

  // 출입문 (x = ±8.6): 문틀, 두 짝 문, 문 위 LED 안내판, 노선도, 닫힘 경고등
  for (const e of [-1, 1]) {
    const dx = 8.6 * e;
    bx(1.3, .15, .05, M.panel, dx, 1.975, z);
    for (const o of [-1, 1]) rbox(.07, 1.92, .1, .025, M.steel, dx + o * .685, .96, z);
    rbox(1.44, .06, .1, .025, M.steel, dx, 1.92, z);
    for (const o of [-1, 1]) pole(dx + o * .82, 2.12 * s, 0, 2.17); // 문 옆 손잡이 봉
    pl(1.3, .24, M.brushed, dx, .003, 2.2 * s, 'up');
    pl(1.3, .07, M.yellow, dx, .004, 2.03 * s, 'up');
    for (const o of [-1, 1]) {
      const g = leaf(S, .66, 1.9, 0, f, true);
      g.position.set(dx + o * .33, 0, 2.36 * s);
      bx(.025, 1.9, .05, M.rubber, -o * .32, .95, 0, g);
      doorLeaves.push({ g, x0: dx, o, w: .66 });
    }
    rbox(.94, .15, .045, .02, M.dark, dx, 1.975, (2.3 - .04) * s);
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

// ---- 열차 겉모습 (승강장에서 보이는 면): 스테인리스 차체, 2호선 초록 띠, 앞뒤 칸 ----
// 칸 번호: 진행 방향(+x) 맨 앞이 1호차. 우리 칸(cx = 0)은 3호차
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
const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: bodyTex, metalness: .7, roughness: .38, envMap: ENV });
const stripeMat = lam(0x00a84d), stripeDark = lam(0x00753a);
const outGlass = new THREE.MeshStandardMaterial({ color: 0x1d2a33, metalness: .5, roughness: .06, envMap: ENV, transparent: true, opacity: .42, depthWrite: false, side: THREE.DoubleSide });
const doorLampMat = basic(0xff3b30);
const sideLED = basic(0xffffff, ctex(256, 64, (g, w, h) => { // 옆면 행선 표시기
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ff8a1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fit(g, '강남  내선순환', w / 2, h / 2 + 2, w - 16, 34);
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
  g.fillStyle = '#2b3036'; for (const x of [40, 380, 720]) g.fillRect(x, 70, 300, 90);
  g.fillStyle = '#3d66b5'; g.fillRect(0, 170, w, 50);
  g.fillStyle = '#2f5297'; g.fillRect(0, 205, w, 15);
  g.fillStyle = '#8f918c'; g.fillRect(0, 225, w, 31);
  g.fillStyle = '#9aa0a6'; for (let x = 20; x < w; x += 60) g.fillRect(x, 20, 3, 30);
});
function carShell(cx, own) {
  const no = 3 - cx / 22;
  for (const s of [-1, 1]) {
    const z = 2.43 * s, zo = 2.452 * s, fo = wallFace(-s); // fo: 바깥(승강장)을 보는 방향
    const doors = [-1, 1].map(e => [cx + 8.6 * e, .955, 1.32, 1.93, .05]);
    const wins = [-4.817, 0, 4.817].map(wx => [cx + wx, 1.43, 4.35, .8, .12])
      .concat([-1, 1].map(e => [cx + 10.425 * e, 1.43, .72, .8, .1]));
    holed(cx - 10.95, cx + 10.95, -.35, 2.6, doors.concat(wins), .04, bodyMat, z);
    for (const w of wins) { // 바깥 창: 짙은 유리 + 고무 패킹
      gasket(...w, .035, .03, M.rubber, zo);
      pl(w[2] + .02, w[3] + .02, outGlass, w[0], w[1], 2.448 * s, fo);
    }
    for (const d of doors) gasket(...d, .03, .03, M.rubber, zo); // 문 둘레 고무
    // 2호선 초록 띠 (창 아래 굵은 띠 + 창 위 가는 띠), 문 자리는 끊김
    for (const [a, b] of [[-10.95, -9.3], [-7.9, 7.9], [9.3, 10.95]]) {
      const xm = cx + (a + b) / 2, w = b - a;
      bx(w, .13, .012, stripeMat, xm, .9, 2.456 * s);
      bx(w, .018, .013, stripeDark, xm, .825, 2.457 * s);
      bx(w, .05, .012, stripeMat, xm, 1.93, 2.456 * s);
    }
    rbox(21.9, .14, .16, .06, bodyMat, cx, 2.62, 2.37 * s); // 지붕 모서리
    bx(21.9, .04, .03, M.brushed, cx, -.02, 2.455 * s); // 바닥 높이 몰딩
    for (const [e, dn] of [[1, 1], [-1, 4]]) {
      const dx = cx + 8.6 * e;
      rbox(.09, .05, .04, .015, doorLampMat, dx, 2.0, 2.46 * s); // 문 위 빨간 표시등
      pl(.2, .1, plateMat(`${no}-${dn}`), dx + .82 * e, 1.78, 2.458 * s, fo); // 문 번호
      rbox(.74, .2, .04, .03, M.dark, cx + 7.45 * e, 1.72, 2.46 * s); // 행선 표시기
      pl(.68, .15, sideLED, cx + 7.45 * e, 1.72, 2.482 * s, fo);
    }
    pl(.6, .15, carNoMat(no), cx - 10.2, .45, 2.458 * s, fo); // 차량 번호
    if (!own) {
      for (const e of [-1, 1]) for (const o of [-1, 1]) { // 닫힌 문
        const g = leaf(S, .66, 1.9, 0, wallFace(-s), false);
        g.position.set(cx + 8.6 * e + o * .33, 0, 2.39 * s);
      }
      pl(21.9, 1.6, basic(0xffffff, carInside), cx, 1.2, -2.0 * s, wallFace(-s));
    }
  }
  if (!own) {
    pl(21.9, 4.8, lam(0x8f918c), cx, 0, 0, 'up');
    pl(21.9, 4.8, basic(0xe6e9ec), cx, 2.45, 0, 'down');
    for (const e of [-1, 1]) pl(4.8, 2.6, lam(0x9aa0a6), cx + 10.95 * e, 1.2, 0, e > 0 ? 'nx' : 'px');
  }
}
carShell(0, true);
for (const cx of [-44, -22, 22, 44]) carShell(cx, false);
for (const cx of [-33, -11, 11, 33]) for (const s of [-1, 1]) { // 칸 사이 고무 연결막 (주름)
  bx(.1, 2.5, .04, M.rubber, cx, 1.1, 2.36 * s);
  for (let i = -2; i <= 2; i++) rbox(.022, 2.5, .05, .01, gripMat, cx + i * .022, 1.1, 2.38 * s);
}

// ---- 열차 앞뒤 운전실, 차체 아래 대차·바퀴 (승강장에서 열차가 떠나고 들어올 때 보임) ----
// 열차는 5칸 (가운데가 우리 칸). +x 끝이 앞(전조등), -x 끝이 뒤(후미등)
const TRAIN_END = 44 + 10.95;
const cabFace = basic(0xffffff, ctex(512, 312, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, '#9aa1a7'); gr.addColorStop(.5, '#d9dee2'); gr.addColorStop(1, '#9aa1a7');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // 앞유리 (가운데 비상문 기둥으로 나뉨)
  g.fillStyle = '#10171d';
  g.beginPath(); g.roundRect ? g.roundRect(26, 40, w - 52, 118, 22) : g.rect(26, 40, w - 52, 118); g.fill();
  const sh = g.createLinearGradient(0, 40, 0, 158); sh.addColorStop(0, 'rgba(160,190,210,.35)'); sh.addColorStop(.5, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.fillRect(26, 40, w - 52, 118);
  g.fillStyle = '#8c949a'; g.fillRect(w / 2 - 44, 40, 10, 118); g.fillRect(w / 2 + 34, 40, 10, 118);
  // 행선 표시기 (주황 LED)
  g.fillStyle = '#050505'; g.fillRect(w / 2 - 70, 12, 140, 24);
  g.fillStyle = '#ff9a1f'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, '강남  내선', w / 2, 25, 126, 18, '900');
  // 비상문 (가운데) 윤곽
  g.strokeStyle = '#6f777d'; g.lineWidth = 3; g.strokeRect(w / 2 - 34, 158, 68, h - 170);
  // 2호선 초록 띠 (옆면 띠와 같은 높이)
  g.fillStyle = '#00a84d'; g.fillRect(0, 176, w / 2 - 40, 16); g.fillRect(w / 2 + 40, 176, w / 2 - 40, 16);
  g.fillStyle = '#00753a'; g.fillRect(0, 196, w / 2 - 40, 3); g.fillRect(w / 2 + 40, 196, w / 2 - 40, 3);
  // 전조등·후미등 자리 (불은 3D로 따로 켬)
  for (const x of [70, w - 70]) { g.fillStyle = '#2a2e32'; g.beginPath(); g.roundRect ? g.roundRect(x - 44, 222, 88, 30, 10) : g.rect(x - 44, 222, 88, 30); g.fill(); }
  // 2호선 마크
  g.fillStyle = '#00a84d'; g.beginPath(); g.arc(w / 2, 214, 16, 0, 7); g.fill();
  g.fillStyle = '#fff'; fit(g, '2', w / 2, 215, 20, 22, '900');
}));
const headMat = basic(0xfff6d8), tailMat = basic(0xff2a1a), lampOff = lam(0x3a3e42);
for (const e of [1, -1]) {
  const x0 = TRAIN_END * e, nose = .75;
  rbox(nose * 2, 2.95, 4.86, .35, bodyMat, x0, 1.125, 0);              // 둥근 앞머리
  pl(4.5, 2.74, cabFace, x0 + (nose + .002) * e, 1.13, 0, e > 0 ? 'px' : 'nx');
  rbox(.5, .1, 4.4, .04, M.dark, x0 + nose * e, -.36, 0);               // 앞 스커트(배장기)
  bx(.5, .18, .24, M.dark, x0 + (nose + .2) * e, -.5, 0);                // 연결기
  for (const s of [-1, 1]) {                                              // 앞은 하얀 전조등, 뒤는 빨간 후미등이 켜짐
    const x = x0 + (nose + .01) * e, z = s * 1.62;
    bx(.04, .14, .32, e > 0 ? headMat : tailMat, x, .36, z - .09 * s);
    bx(.04, .14, .16, lampOff, x, .36, z + .17 * s);
  }
}
// 차체 아래: 기기함, 대차, 바퀴 (바퀴는 열차가 움직이면 굴러감)
const underMat = lam(0x26282b), bogieMat = lam(0x1b1c1e), wheelMat = new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: .8, roughness: .4, envMap: ENV });
const WHEEL_R = .34, wheelGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, .1, 20);
const wheels = [];
for (const cx of [-44, -22, 0, 22, 44]) {
  bx(11.6, .36, 3.2, underMat, cx, -.54, 0);                             // 가운데 기기함
  for (const k of [-3.6, 0, 3.6]) bx(2.4, .3, 3.5, lam(0x303236), cx + k, -.53, 0);
  for (const b of [-7.6, 7.6]) {
    bx(3.0, .26, 2.1, bogieMat, cx + b, -.6, 0);                          // 대차 틀
    for (const s of [-1, 1]) bx(.5, .3, .18, M.dark, cx + b, -.52, s * 1.12); // 스프링 상자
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
const stCeil = new THREE.MeshLambertMaterial({ color: 0x9a9ea3, emissive: 0x2e3134 }), stLight = basic(0xf6f9ff);
const stBulk = new THREE.MeshLambertMaterial({ color: 0x6d7378, emissive: 0x24272a, side: THREE.DoubleSide }); // 스크린도어 위 벽 (양쪽에서 보임)
const psdLeaves = [];
const PILLAR_X = [-30, -18, -6, 6, 18, 30];
const psdDoors = [-35.4, -30.6, -13.4, -8.6, 8.6, 13.4, 30.6, 35.4]; // 열차 각 칸 문 위치에 맞춤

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
const stepMat = lam(0xffffff, stepTex), nosingMat = lam(0xe8b400);
const escTex = ctex(64, 64, (g, w, h) => { // 에스컬레이터 발판 홈
  g.fillStyle = '#3a3d40'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#7a7f84'; for (let x = 2; x < w; x += 6) g.fillRect(x, 0, 2, h);
}, 4, 1);
const escMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: escTex, metalness: .6, roughness: .45, envMap: ENV });
const railMat = lam(0x161718);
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
const trackWall = lam(0x6a6864, concreteTex), sleeperMat = lam(0x5b554d);
// 승강장 물품보관함: 앞에 서서 E를 누르면 단계 선택 (game.js가 LOCKER 위치로 거리 판정)
const LOCKER = { x: -4.5, s: -1, z: 7.6 };   // z = 플레이어가 설 수 있는 보관함 앞 |z|
const lockerFront = basic(0xffffff, ctex(512, 420, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#aeb5bb'); gr.addColorStop(.5, '#d5dadf'); gr.addColorStop(1, '#a9b0b6');
  g.fillStyle = '#2b3036'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd400'; g.fillRect(8, 8, w - 16, 52);
  g.fillStyle = '#1b1b1b'; g.textBaseline = 'middle'; g.textAlign = 'left';
  fit(g, '물품보관함', 22, 35, 220, 34); g.textAlign = 'right'; fit(g, 'LOCKERS · 단계 선택', w - 22, 36, 220, 20, '700');
  const cw = (w - 16 - 3 * 6) / 4, chh = (h - 72 - 8 - 2 * 6) / 3;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const x = 8 + c * (cw + 6), y = 68 + r * (chh + 6), n = r * 4 + c + 1;
    g.fillStyle = gr; g.fillRect(x, y, cw, chh);
    g.strokeStyle = '#7b858d'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, cw - 3, chh - 3);
    g.fillStyle = '#1b2128'; g.fillRect(x + 10, y + 10, 40, 24);
    g.fillStyle = '#fff'; g.textAlign = 'center'; fit(g, String(n).padStart(2, '0'), x + 30, y + 23, 34, 18, '900');
    g.fillStyle = '#0b1a10'; g.fillRect(x + cw - 54, y + 10, 44, 18);
    g.fillStyle = '#3ddc84'; fit(g, n === 1 ? '비어있음' : '···', x + cw - 32, y + 20, 40, 11, '700');
    g.fillStyle = '#5a636b'; for (let k = 0; k < 4; k++) g.fillRect(x + 24, y + chh * .45 + k * 6, cw - 70, 2);
    g.fillStyle = '#8a949c'; g.beginPath(); g.arc(x + cw - 20, y + chh / 2 + 4, 9, 0, 7); g.fill();
  }
}));
function lockerBank(x, s) {
  const side = lam(0x8f979e), body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.84, .6),
    [side, side, side, side, s < 0 ? lockerFront : side, s < 0 ? side : lockerFront]);
  body.position.set(x, .92, 8.15 * s); ST.add(body);   // 위 "나가는 곳" 표지판(1.9m~)을 가리지 않는 높이
  bx(2.44, .04, .64, M.brushed, x, 1.86, 8.15 * s, ST);   // 위 테두리
  bx(2.44, .06, .62, M.dark, x, .03, 8.15 * s, ST);       // 받침
}

for (const s of [-1, 1]) {
  const f = wallFace(s), zc = 5.45 * s;
  pl(SL * 2, 6.1, floorMat, 0, 0, zc, 'up', ST);
  pl(SL * 2, .3, tactMat, 0, .004, 2.85 * s, 'up', ST);
  pl(SL * 2, .3, guideMat, 0, .004, 4.4 * s, 'up', ST); // 방향 안내 점자블록
  // 계단·엘리베이터 (계단 위쪽은 천장을 비움)
  const [oLo, oHi] = stairs(s);
  elevator(s);
  const ceilMat = new THREE.MeshLambertMaterial({ map: ceilTex, emissive: 0x2e3134 });
  pl(SL * 2, 3.48, ceilMat, 0, 3.6, 4.16 * s, 'down', ST);
  for (const [a, b] of [[-SL, oLo], [oHi, SL]]) pl(b - a, 2.6, ceilMat, (a + b) / 2, 3.6, 7.2 * s, 'down', ST);
  for (let x = -SL + 2; x < SL; x += 4) for (const zz of [3.9, 7]) {
    if (zz === 7 && x + 1.5 > oLo && x - 1.5 < oHi) continue;
    bx(3, .05, .26, M.brushed, x, 3.58, zz * s, ST);
    bx(2.9, .04, .2, stLight, x, 3.56, zz * s, ST);
  }
  for (let x = -36; x <= 36; x += 12) { // CCTV, 스피커
    const dome = new THREE.Mesh(new THREE.SphereGeometry(.08, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.rubber);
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
      if (Math.abs(d) === 8.6) psdLeaves.push({ g, x0: d, o, w: .74 }); // 우리 칸 문만 열림 (옆 칸은 겉모습만 있음)
      const q = new THREE.Mesh(new THREE.PlaneGeometry(.32, .9), queueMat); // 바닥 줄서기 화살표
      q.position.set(d + o * 1.0, .005, 3.75 * s); q.rotation.set(-Math.PI / 2, 0, s < 0 ? Math.PI : 0); ST.add(q);
    }
    const carNo = Math.round(3 - (d - Math.sign(d) * 8.6) / 22);
    const doorNo = d - Math.round(d / 22) * 22 > 0 ? 1 : 4;
    const n = new THREE.Mesh(new THREE.PlaneGeometry(.4, .2), floorLabel(carNo + '-' + doorNo));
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
    const w = pl(6.1, 3.6, new THREE.MeshLambertMaterial({ map: concreteTex, side: THREE.DoubleSide }), SL * e, 1.8, zc, 'px', ST);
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
  else C.position.set(player.x + shake, 1.6 + shake * .6 + (player.walking ? Math.sin(T * 8) * .025 : 0), player.z || 0);
  C.rotation.set(0, player.yaw, Math.sin(T * 1.7) * .006 * speed);
}

// ---- 인트로: 승강장 걷기 ----
// p = { x, z } 승강장 위 위치. 벽·스크린도어·기둥에 막히고, 열린 문(x = ±8.6) 앞에서만 열차 쪽으로 들어갈 수 있음.
// 문을 지나 열차 안(|z| < 2.2)에 들어오면 그 문의 x를, 아니면 null을 돌려줌
const OPEN_DOORS = [-8.6, 8.6]; // 인트로에서 탈 수 있는 문 x
// open = false면 스크린도어가 닫혀 있어서 열차 쪽으로 못 감
function walkStation(p, dx, dz, open = true) {
  const side = Math.sign(p.z) || -1;
  const near = OPEN_DOORS.reduce((a, b) => Math.abs(b - p.x) < Math.abs(a - p.x) ? b : a);
  let x = p.x + dx, z = Math.abs(p.z + dz);
  if (Math.abs(p.z) < 3.05) x = Math.max(near - .45, Math.min(near + .45, x)); // 문틀 사이
  x = Math.max(-38.5, Math.min(38.5, x));
  const door = open ? OPEN_DOORS.find(d => Math.abs(x - d) <= .45) : undefined;
  z = Math.min(7.6, Math.max(door === undefined ? 3.05 : 0, z)) * side;
  for (const px of PILLAR_X) { // 기둥 둘레로 비켜 가기
    const ox = x - px, oz = z - 5.6 * side, d = Math.hypot(ox, oz);
    if (d < .7) { x = px + ox / d * .7; z = 5.6 * side + oz / d * .7; }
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
  return door !== undefined && Math.abs(z) < 2.2 ? door : null;
}
// 열차 안 걷기: 통로(|z|<=1.15)는 자유롭게, 문 앞에서만 문 쪽으로 더 다가갈 수 있음. 칸 밖으로는 못 나감
function walkCar(p, dx, dz) {
  const inDoor = x => Math.abs(Math.abs(x) - 8.6) < .6; // 문 앞 공간
  let x = Math.max(-10, Math.min(10, p.x + dx));
  if (Math.abs(p.z) > 1.15 && !inDoor(x)) x = p.x; // 문 앞 구석에서는 좌석 쪽으로 못 감
  const lim = inDoor(x) ? 1.95 : 1.15;
  p.x = x; p.z = Math.max(-lim, Math.min(lim, p.z + dz));
}
function updateWalkCamera(p, yaw, T, moving) { // 걸을 때 고개가 살짝 흔들림
  const bob = moving ? Math.sin(T * 8) * .03 : 0;
  C.position.set(p.x, 1.6 + bob, p.z);
  C.rotation.set(0, yaw, moving ? Math.sin(T * 4) * .004 : 0);
}
// 시작 화면: 승강장에서 열차를 비스듬히 보며 천천히 옆으로 움직이는 카메라
function updateTitleCamera(T) {
  C.position.set(-12 + Math.sin(T * .06) * 3, 1.55, -5.0); // 기둥(-18, -6)과 엘리베이터 사이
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
