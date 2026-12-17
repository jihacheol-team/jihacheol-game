// ① 월드·연출 담당: 지하철 칸, 조명, 문, 창밖, 흔들림, 카메라
// 다른 파일에서 쓰는 것: S(씬), C(카메라), R(렌더러), box(), label(), updateWorld(), updateCamera()

const R = new THREE.WebGLRenderer({ antialias: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.prepend(R.domElement);

const S = new THREE.Scene();
S.background = new THREE.Color(0x0b0b10);
S.fog = new THREE.Fog(0x0b0b10, 8, 30);

const C = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
S.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 0.4);
sun.position.set(0, 5, 2);
S.add(sun);

const mat = c => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, c, x, y, z, parent = S) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// ---- 객차 ----
box(22, .1, 4.6, 0x8a8f98, 0, -.05, 0);   // 바닥
box(22, .1, 4.6, 0xe8ecef, 0, 2.45, 0);   // 천장
for (const s of [-1, 1]) {
  box(22, .95, .1, 0xd5dade, 0, .47, 2.3 * s);   // 아래 벽
  box(22, .4, .1, 0xd5dade, 0, 2.25, 2.3 * s);   // 위 벽 (사이가 창문)
  box(15, .45, .55, 0x3a7bd5, 0, .42, 1.85 * s); // 좌석
  box(15, .6, .12, 0x2d63b0, 0, .85, 2.1 * s);   // 등받이
  box(22, .03, .03, 0xaaaaaa, 0, 2.05, .9 * s);  // 손잡이 봉
  for (let x = -9; x <= 9; x += 1.2) box(.04, .25, .04, 0xdddddd, x, 1.9, .9 * s); // 손잡이
  for (const d of [-8.6, 8.6]) box(1.4, 2.4, .12, 0x9aa3ab, d, 1.2, 2.25 * s);    // 문틀
}
box(.1, 2.5, 4.6, 0xc0c6cc, -11, 1.2, 0);
box(.1, 2.5, 4.6, 0xc0c6cc, 11, 1.2, 0);

// 창밖 터널 불빛
const tunnelLights = [];
for (let i = 0; i < 24; i++) {
  const s = i % 2 ? 1 : -1;
  const l = new THREE.Mesh(new THREE.BoxGeometry(.6, .08, .08), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
  l.position.set(-14 + i * 1.3, 1.4, 3.4 * s);
  S.add(l);
  tunnelLights.push(l);
}

// 문
const doors = [];
for (const s of [-1, 1]) for (const d of [-8.6, 8.6]) {
  const m = box(1.3, 1.9, .05, 0x6a737c, d, 1, 2.18 * s);
  m.userData.x = d;
  doors.push(m);
}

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
  for (const l of tunnelLights) {
    l.position.x -= speed * 18 * dt;
    if (l.position.x < -15) l.position.x += 31;
  }
  for (const d of doors) d.position.x = d.userData.x + (d.userData.x > 0 ? 1 : -1) * doorOpen * 1.2;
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
