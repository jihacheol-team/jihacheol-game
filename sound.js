// ① 소리 담당 (world.js 담당자): 배경음악, 지하철 음악(도착·환승), 안내 방송, 열차·문 소리, 상황 효과음
// 다른 파일은 고치지 않는다. 매 프레임 게임 상태(phase, pt, st, intro, player, P, EV, over, score, gauge…)를 읽고,
// 바뀐 순간에 소리를 낸다. 단계 선택 화면 같은 버튼 동작은 함수를 감싸서(wrap) 소리만 덧붙인다.
//
// 실제 2호선처럼 들리게 한 것
//  - 열차: 출발할 때 모터(VVVF)가 "위잉-위잉-윙" 계단처럼 올라가고, 브레이크 땐 거꾸로 내려감.
//          기어 소리, 바닥 진동, 터널 바람, 레일 이음매 "다닥…다닥"(대차 두 개, 바퀴 축 두 개씩), 곡선 바퀴 끼익
//  - 승강장: 들어오는 열차가 멀리서 점점 커지고 좌우로 지나감(소리 위치·도플러), 들어올 때 바람 "훅",
//            승강장은 넓은 울림, 열차 안은 짧은 울림
//  - 안내 방송: 실제 방송 순서(한국어 → 영어, 환승 안내, "출입문 닫습니다"), 천장 스피커처럼 걸러서 냄
//  - 사람 소리: 목소리 모양(포먼트)으로 만든 흠·한숨·아기 울음·말소리, 화나면 실제 목소리로 "저기요"
// 멜로디는 모두 이 게임용으로 새로 만든 것 (실제 지하철 음악을 따라 만들지 않음).
// 진짜 음원을 쓰려면 사용 허락을 받은 파일만 assets/sounds/ 에 SND_FILES 이름으로 넣는다 (있으면 합성 대신 그 파일).
// M 키 또는 🔊 버튼: 소리 켜기/끄기

const SND_FILES = {
  bgm: 'bgm.mp3',           // 배경음악 (반복)
  arrive: 'arrive.mp3',     // 역 도착 안내 전 차임
  transfer: 'transfer.mp3', // 환승역(사당·교대·강남) 환승 음악
  approach: 'approach.mp3', // 승강장: 열차 들어옴 안내 전 차임
  door: 'door.mp3',         // 문 열림 차임
  close: 'close.mp3',       // 문 닫힘 경고음
};
const SND_SAVE = 'subwaySound';
const snd = (() => {
  try { const v = JSON.parse(localStorage.getItem(SND_SAVE)); if (v) return { on: v.on !== false, tts: v.tts !== false }; } catch (e) {}
  return { on: true, tts: true };
})();
// 오디오 장치와 볼륨 묶음: 전체·음악·효과음·열차 안 환경음·방송 스피커·승강장에서 듣는 열차, 울림(열차 안/승강장)
let AC = null, OUT, MUS, SFX, AMB, PA, TRN, TRN_PAN, RV_CAR, RV_STN, RV_IN;

// ---- 기본 도구 ----
function sndInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  const C0 = window.AudioContext || window.webkitAudioContext; if (!C0) return;
  AC = new C0();
  const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(AC.destination);
  OUT = AC.createGain(); OUT.gain.value = snd.on ? 1 : 0; OUT.connect(comp);
  // 울림: 열차 안(짧고 단단함) / 승강장(넓은 지하 공간, 길게). 장면에 따라 섞는 비율을 바꿈
  RV_IN = AC.createGain(); RV_IN.gain.value = 1;
  RV_CAR = reverb(.45, 3.5, .5); RV_STN = reverb(2.4, 2.2, 0);
  RV_IN.connect(RV_CAR.inp); RV_IN.connect(RV_STN.inp); RV_CAR.out.connect(OUT); RV_STN.out.connect(OUT);
  MUS = AC.createGain(); MUS.gain.value = 0; MUS.connect(OUT);
  SFX = bus(.9, .22);
  AMB = AC.createGain(); AMB.gain.value = 1; AMB.connect(OUT);
  // 방송 스피커: 낮은 소리와 아주 높은 소리를 깎고, 가운데를 살짝 올리고, 조금 찌그러뜨림 (천장 스피커 느낌)
  PA = AC.createGain(); PA.gain.value = 1;
  const hp = AC.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320;
  const pk = AC.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2400; pk.gain.value = 5; pk.Q.value = .8;
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
  const sh = AC.createWaveShaper(); sh.curve = softClip(1.6);
  const pg = AC.createGain(); pg.gain.value = .9;
  PA.connect(hp); hp.connect(pk); pk.connect(sh); sh.connect(lp); lp.connect(pg); pg.connect(OUT);
  const ps = AC.createGain(); ps.gain.value = .45; lp.connect(ps); ps.connect(RV_IN);
  // 승강장에서 듣는 열차: 왼쪽/오른쪽 위치 + 울림
  TRN_PAN = AC.createStereoPanner ? AC.createStereoPanner() : AC.createGain();
  TRN = AC.createGain(); TRN.gain.value = 0; TRN.connect(TRN_PAN); TRN_PAN.connect(OUT);
  const ts = AC.createGain(); ts.gain.value = .35; TRN.connect(ts); ts.connect(RV_IN);
  loadFiles(); buildAmbience(); startMusic();
}
addEventListener('pointerdown', sndInit, true);
addEventListener('keydown', sndInit, true);
const now = () => AC.currentTime;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function bus(v, wet) { // 효과음 묶음: 그대로 + 울림으로 조금
  const g = AC.createGain(); g.gain.value = v; g.connect(OUT);
  const s = AC.createGain(); s.gain.value = wet; g.connect(s); s.connect(RV_IN); return g;
}
function reverb(sec, decay, pre) { // 잡음이 점점 줄어드는 소리로 만든 울림 (좌우 다르게)
  const n = Math.floor(AC.sampleRate * sec), b = AC.createBuffer(2, n, AC.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) { const x = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - x, decay) * (x < .01 ? x / .01 : 1); }
  }
  const cv = AC.createConvolver(); cv.buffer = b;
  const inp = AC.createGain(), out = AC.createGain(); out.gain.value = pre;
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
  inp.connect(cv); cv.connect(lp); lp.connect(out); return { inp, out };
}
function softClip(k) { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; }
let NOISE, BROWN;
function noiseBuf() {
  if (NOISE) return NOISE;
  NOISE = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
  const d = NOISE.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return NOISE;
}
function brownBuf() { // 낮은 소리가 많은 잡음 (굉음·진동용)
  if (BROWN) return BROWN;
  BROWN = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate);
  const d = BROWN.getChannelData(0); let v = 0;
  for (let i = 0; i < d.length; i++) { v = (v + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.5; }
  return BROWN;
}
function env(g, t, a, peak, dur, rel = .08) { // 소리 크기 모양: 빠르게 커졌다가 서서히 줄어듦
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setTargetAtTime(0, t + Math.max(a, dur - rel), rel / 3);
}
// 음 하나: f(Hz), t(시작), d(길이), 옵션: type, v(크기), a(어택), from/slide(밀어 올리기), to(끝 음높이), vib(떨림 속도), vd(떨림 폭), lp, out
function tone(f, t, d, o = {}) {
  t = Math.max(t, AC.currentTime);
  const os = AC.createOscillator(), g = AC.createGain();
  os.type = o.type || 'sine'; os.frequency.setValueAtTime(o.from || f, t);
  if (o.from) os.frequency.exponentialRampToValueAtTime(f, t + (o.slide || .08));
  if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + d);
  if (o.vib) {
    const l = AC.createOscillator(), lg = AC.createGain(); l.frequency.value = o.vib;
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * (o.vd || .012), t + (o.vdel || .01));
    l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + d + .3);
  }
  env(g, t, o.a ?? .005, o.v ?? .2, d, o.r ?? d * .6);
  let n = os; if (o.lp) { const fl = AC.createBiquadFilter(); fl.frequency.value = o.lp; os.connect(fl); n = fl; }
  n.connect(g); g.connect(o.out || SFX); os.start(t); os.stop(t + d + 1);
}
// 잡음 한 번: 필터(type, f, q)로 모양을 냄
function hiss(t, d, o = {}) {
  t = Math.max(t, AC.currentTime);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = o.brown ? brownBuf() : noiseBuf(); s.loop = true; s.playbackRate.value = o.rate || 1;
  f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t); f.Q.value = o.q ?? 1;
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + d);
  env(g, t, o.a ?? .005, o.v ?? .2, d, o.r ?? d * .5);
  s.connect(f); f.connect(g); g.connect(o.out || SFX); s.start(t, Math.random()); s.stop(t + d + 1);
}
// 목소리: 성대 떨림(톱니파)을 입 모양(포먼트 필터 2~3개)에 통과시킴. f0: 음높이 [시작, 끝], fm: 포먼트 [F1, F2, F3]
function voice(t, d, o = {}) {
  t = Math.max(t, AC.currentTime);
  const os = AC.createOscillator(), g = AC.createGain(), mix = AC.createGain();
  os.type = 'sawtooth'; const [a, b] = o.f0 || [150, 120];
  os.frequency.setValueAtTime(a, t); os.frequency.exponentialRampToValueAtTime(b, t + d);
  const l = AC.createOscillator(), lg = AC.createGain(); l.frequency.value = 5 + Math.random() * 2; lg.gain.value = a * .015; l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + d + .2);
  (o.fm || [600, 1200, 2600]).forEach((f, i) => {
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 6 + i * 2;
    const k = AC.createGain(); k.gain.value = [1, .6, .25][i]; os.connect(bp); bp.connect(k); k.connect(mix);
  });
  env(g, t, o.a ?? .04, o.v ?? .3, d, o.r ?? d * .4);
  mix.connect(g); g.connect(o.out || SFX); os.start(t); os.stop(t + d + .5);
  if (o.breath) hiss(t, d, { f: (o.fm || [600, 1200])[1], q: 2, v: o.breath, a: o.a ?? .04, out: o.out });
}
const bell = (m, t, v = .16, d = 1.6, out) => { // 종소리 (차임)
  for (const [k, a] of [[1, 1], [2.76, .32], [5.4, .1], [.5, .2]]) tone(mtof(m) * k, t, d / Math.max(1, k), { v: v * a, a: .002, r: d / Math.max(1, k) * .8, out });
};
const vibes = (m, t, v = .14, d = 1.4, out) => { // 비브라폰 같은 맑은 음 (승강장 차임)
  tone(mtof(m), t, d, { v, a: .003, r: d * .8, out, vib: 5, vd: .004 });
  tone(mtof(m) * 4, t, d * .25, { v: v * .15, a: .002, r: d * .2, out });
};
const pluck = (m, t, v = .2, d = .9, out, bend = 0) => { // 뜯는 현 (가야금). bend: 농현(끝을 떨어 줌)
  const f = mtof(m);
  tone(f, t, d, { type: 'triangle', v, a: .003, r: d * .7, lp: 2600, out, vib: bend ? 5.5 : 0, vd: .02, vdel: d * .5 });
  tone(f * 2, t, d * .35, { type: 'sawtooth', v: v * .18, a: .002, r: d * .25, lp: 3200, out });
  hiss(t, .03, { f: Math.min(8000, f * 4), q: 3, v: v * .25, out }); // 줄 뜯는 순간
};
const flute = (m, t, d, v = .08, out) => { // 대금: 아래에서 밀어 올리는 시김새, 늦게 오는 떨림, 숨소리
  const f = mtof(m);
  tone(f, t, d, { v, a: .12, r: d * .4, out, from: f * .94, slide: .12, vib: 5.2, vd: .018, vdel: d * .6 });
  tone(f * 2, t, d, { v: v * .12, a: .15, r: d * .4, out });
  hiss(t, d, { f: f * 2, q: 4, v: v * .35, a: .1, r: d * .4, out });
};
const ep = (m, t, d, v = .06, out = MUS) => { // 전자 피아노 (배경음악 화음)
  tone(mtof(m), t, d, { v, a: .01, r: d * .8, out });
  tone(mtof(m) * 2, t, d * .5, { v: v * .25, a: .005, r: d * .4, out });
};

// 음원 파일 (있으면)
const FILES = {};
function loadFiles() {
  for (const [k, f] of Object.entries(SND_FILES))
    fetch('assets/sounds/' + f).then(r => r.ok ? r.arrayBuffer() : null).then(b => b && AC.decodeAudioData(b)).then(buf => { if (buf) FILES[k] = buf; }).catch(() => {});
}
function playFile(k, v = .7, out = PA) {
  if (!FILES[k]) return false;
  const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = FILES[k]; g.gain.value = v; s.connect(g); g.connect(out); s.start(); return s;
}

// ---- 배경음악: 잔잔한 로파이 (F△7 → Em7 → Dm7 → C△7, 84bpm). 열차 안에선 아주 작게 ----
const BPM = 84, STEP = 60 / BPM / 4;
const CHORDS = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
const MELODY = [ // 마디별 [16분음표 위치, 음, 길이]
  [[0, 72, 3], [4, 76, 2], [6, 74, 2], [8, 72, 4], [14, 69, 2]],
  [[0, 71, 3], [4, 74, 2], [6, 72, 2], [8, 71, 6]],
  [[0, 69, 2], [2, 72, 2], [4, 74, 3], [8, 77, 2], [10, 76, 2], [12, 74, 4]],
  [[0, 72, 6], [8, 67, 2], [10, 69, 2], [12, 72, 4]],
];
let musStep = 0, musT = 0, musFile = null;
function startMusic() {
  musT = now() + .1;
  setInterval(() => { // 0.4초 앞까지 미리 예약
    if (!AC || musFile) return;
    while (musT < now() + .4) { musicStep(musStep, musT); musStep = (musStep + 1) % 64; musT += STEP * (musStep % 2 ? .92 : 1.08); } // 살짝 스윙
  }, 100);
  musFile = playFile('bgm', .6, MUS); if (musFile) musFile.loop = true;
}
function musicStep(i, t) {
  const bar = i >> 4, s = i & 15, ch = CHORDS[bar], drums = mood.drums;
  if (s === 0) ch.forEach((m, k) => ep(m, t + k * .012, STEP * 15, .045));
  if (s === 8) ch.slice(1).forEach(m => ep(m + 12, t, STEP * 6, .02));
  if (s === 0 || s === 6 || s === 10) tone(mtof(ch[0] - 12), t, STEP * (s ? 3 : 5), { type: 'triangle', v: .12, a: .01, out: MUS, lp: 500 });
  for (const [st, m, l] of MELODY[bar]) if (st === s && mood.melody) { pluck(m, t, .07, STEP * l * 1.4, MUS); }
  if (!drums) return;
  if (s === 0 || s === 10) tone(110, t, .22, { to: 40, v: .22, a: .002, out: MUS });             // 쿵
  if (s === 4 || s === 12) hiss(t, .12, { f: 1800, q: .8, v: .05, out: MUS });                    // 탁
  if (s % 2 === 0) hiss(t, .04, { type: 'highpass', f: 7000, v: s % 4 ? .012 : .02, out: MUS });  // 치
}
const mood = { drums: true, melody: true };

// ---- 환경음 ----
const amb = {};
function loopNoise(type, f, q = .7, out = AMB, brown = false) {
  const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = brown ? brownBuf() : noiseBuf(); s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0;
  s.connect(fl); fl.connect(g); if (out) g.connect(out); s.start(0, Math.random()); return { f: fl, g, s };
}
function slowRandom(rate = .003, cut = 4) { // 천천히 출렁이는 값: 소리 크기를 자연스럽게 흔드는 데 씀
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf(); s.loop = true; s.playbackRate.value = rate; f.type = 'lowpass'; f.frequency.value = cut; g.gain.value = 6;
  s.connect(f); f.connect(g); s.start(0, Math.random() * 2); return g;
}
function vvvf(out) { // 모터 소리 장치: 주 음 + 반 옥타브 위 + 떨림(FM) + 기어 "위잉"
  const a = AC.createOscillator(), b = AC.createOscillator(), mod = AC.createOscillator(), md = AC.createGain();
  const f = AC.createBiquadFilter(), g = AC.createGain();
  a.type = 'sawtooth'; b.type = 'square'; mod.type = 'sine'; md.gain.value = 0;
  f.type = 'bandpass'; f.Q.value = 4; g.gain.value = 0;
  mod.connect(md); md.connect(a.frequency); md.connect(b.frequency);
  a.connect(f); b.connect(f); f.connect(g); g.connect(out); a.start(); b.start(); mod.start();
  const gear = AC.createOscillator(), gg = AC.createGain(); gear.type = 'triangle'; gg.gain.value = 0; gear.connect(gg); gg.connect(out); gear.start();
  return { a, b, mod, md, f, g, gear, gg };
}
function buildAmbience() {
  // 열차 안
  amb.rumble = loopNoise('lowpass', 110, .6, AMB, true); // 바닥 진동 "우우웅"
  amb.roar = loopNoise('bandpass', 420, .7);             // 바퀴·레일 굉음
  amb.wind = loopNoise('bandpass', 1600, .5);            // 터널 바람
  amb.hvac = loopNoise('lowpass', 380, .7);              // 냉난방·환풍기 "쉬이"
  amb.flange = loopNoise('bandpass', 3800, 18);          // 곡선에서 바퀴 끼익
  const w = slowRandom(); const wg = AC.createGain(); wg.gain.value = .04; w.connect(wg); wg.connect(amb.roar.g.gain); // 굉음이 살짝 출렁임
  amb.motor = vvvf(AMB);
  // 사람들 웅성거림: 목소리 높이의 잡음 3갈래, 각각 말하듯 크기가 출렁이고 좌우로 퍼짐
  amb.crowd = AC.createGain(); amb.crowd.gain.value = 0; amb.crowd.connect(OUT);
  const cs = AC.createGain(); cs.gain.value = .5; amb.crowd.connect(cs); cs.connect(RV_IN);
  [[480, 1300, -.6], [620, 1700, .5], [400, 1100, 0]].forEach(([f1, f2, pan]) => {
    const n = loopNoise('bandpass', f1, 3, null), b2 = AC.createBiquadFilter();
    b2.type = 'bandpass'; b2.frequency.value = f2; b2.Q.value = 4; n.f.connect(b2);
    const g = AC.createGain(); g.gain.value = .5; slowRandom(.004, 6).connect(g.gain); // 말하는 박자처럼 출렁임
    const p = AC.createStereoPanner ? AC.createStereoPanner() : AC.createGain(); if (p.pan) p.pan.value = pan;
    n.f.connect(g); b2.connect(g); g.connect(p); p.connect(amb.crowd);
  });
  // 승강장: 지하 공간의 낮은 웅웅 소리
  amb.station = loopNoise('lowpass', 160, .5, OUT, true);
  // 승강장에서 듣는 열차 (TRN: 위치에 따라 크기·좌우)
  amb.tRumble = loopNoise('lowpass', 160, .6, TRN, true);
  amb.tRoar = loopNoise('bandpass', 700, .6, TRN);
  amb.tSqueal = loopNoise('bandpass', 3300, 14, TRN);
  amb.tMotor = vvvf(TRN);
}
const set = (p, v, k = .15) => p.setTargetAtTime(v, now(), k);

// 모터(VVVF) 음높이: 속도(m/s)에 따라. 처음엔 일정한 "이이잉", 그다음 음이 올라갔다 뚝 떨어지기를 반복 (위잉-위잉-윙)
function vvvfTone(vms) {
  const fm = vms * 5.2; // 모터 회전 주파수(Hz) 비슷한 값
  if (fm < 20) return [1050 + fm * 4, fm * 2, .9];
  if (fm < 44) return [fm * 21, fm, 1];
  if (fm < 68) return [fm * 9, fm, .85];
  return [fm * 3, fm, .5];
}
function setMotor(m, vms, vol, doppler = 1) {
  const [f, mf, k] = vvvfTone(vms);
  if (vms > .3) {
    set(m.a.frequency, f * doppler, .03); set(m.b.frequency, f * 1.5 * doppler, .03); set(m.f.frequency, f * 1.3 * doppler, .03);
    set(m.mod.frequency, Math.max(1, mf * 2), .03); set(m.md.gain, f * .025, .05);
    set(m.gear.frequency, vms * 38 * doppler, .05);
  }
  set(m.g.gain, vol * k, .12);
  set(m.gg.gain, vms > .3 ? Math.min(1, vms / 18) * .012 * (vol > 0 ? 1 : .6) : 0, .2);
}

// ---- 안내 방송 (브라우저 음성). 실제 방송처럼 한국어 다음 영어 ----
let koVoice = null, enVoice = null;
// 목소리 고르기: 컴퓨터에 깔린 음성(localService)을 먼저 씀. 크롬의 온라인 음성(Google …)은 중간에 끊기는 일이 잦음
function pickVoice() {
  const vs = speechSynthesis.getVoices();
  const pick = (lang, names) => {
    const ok = vs.filter(v => lang.test(v.lang)), local = ok.filter(v => v.localService);
    return local.find(v => names.test(v.name)) || local[0] || ok.find(v => names.test(v.name)) || ok[0] || null;
  };
  koVoice = pick(/^ko/i, /heami|yuna|sunhi|sun-hi|female/i);
  enVoice = pick(/^en[-_](US|GB)/i, /zira|samantha|aria|jenny|female/i);
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
const canSay = () => snd.on && snd.tts && 'speechSynthesis' in window;
// 방송 줄: 한 방송(한국어 → 영어)이 끝까지 나온 뒤에 다음 방송을 냄. 하던 방송을 중간에 끊지 않음.
// 게임 속 역 사이 시간은 실제보다 짧아서, 너무 오래 기다린 방송(wait초 넘게)은 늦은 안내가 되니 건너뜀.
const sayQ = [];
let sayCur = null; // 지금 나오는 방송 { left: 남은 문장 수, timer: 끝 확인용 }
const sayKeep = []; // 크롬은 말하는 중인 문장 객체가 지워지면 소리가 끊기므로 끝날 때까지 붙잡아 둠
function speakLine(text, lang, o, done) {
  const v = lang === 'en' ? enVoice : koVoice; if (!v) { done(); return null; }
  const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang;
  u.rate = o.rate || (lang === 'en' ? 1 : 1.08); u.pitch = o.pitch || 1.05; u.volume = o.vol || .9;
  let fin = false; const end = () => { if (fin) return; fin = true; const i = sayKeep.indexOf(u); if (i >= 0) sayKeep.splice(i, 1); done(); };
  u.onend = end; u.onerror = end;
  sayKeep.push(u); speechSynthesis.speak(u);
  return end;
}
function sayNext() {
  if (sayCur || !sayQ.length || !canSay()) return;
  const it = sayQ.shift();
  if (performance.now() - it.at > it.wait * 1000) return sayNext(); // 너무 늦은 방송은 건너뜀
  sayCur = it;
  if (AC) fx.paClick();
  let i = 0;
  const step = () => {
    clearTimeout(it.timer);
    if (sayCur !== it) return;
    if (i >= it.parts.length) { sayCur = null; return setTimeout(sayNext, 250); }
    const [text, lang] = it.parts[i++];
    const end = speakLine(text, lang, {}, step);
    // 끝 신호가 안 오는 경우를 대비: 글자 수로 길이를 어림해서 넘어감
    if (end) it.timer = setTimeout(end, 2500 + text.length * (lang === 'en' ? 90 : 230));
  };
  setTimeout(step, 180); // "툭" 소리 뒤에 말 시작
}
// parts: [[문장, 'ko'|'en'], ...]. delay: 몇 초 뒤에 줄에 넣음. wait: 줄에서 기다릴 수 있는 최대 초 (0이면 방송 중일 땐 안 함)
function announce(parts, delay = 0, wait = 4) {
  if (!canSay()) return;
  setTimeout(() => {
    if (!canSay()) return;
    if (wait === 0 && (sayCur || sayQ.length)) return;
    sayQ.push({ parts, at: performance.now(), wait: wait + .5 }); sayNext();
  }, delay * 1000);
}
function sayStop() { // 방송 모두 멈춤 (게임 오버, 소리 끔)
  sayQ.length = 0; if (sayCur) clearTimeout(sayCur.timer); sayCur = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
// 승객 한 마디 (방송 중이면 목소리 합성으로 대신)
function mutter(text, f0) {
  if (canSay() && koVoice && !sayCur && !speechSynthesis.speaking) {
    const u = new SpeechSynthesisUtterance(text); u.voice = koVoice; u.lang = koVoice.lang; u.rate = 1.12; u.pitch = .8; u.volume = .55;
    speechSynthesis.speak(u); return;
  }
  for (let i = 0; i < text.length; i++) voice(now() + i * .15, .13, { f0: [f0, f0 * .9], fm: [[700, 1200], [400, 2000], [500, 900]][i % 3].concat(2600), v: .12 });
}
const XFER_LINE = { // 환승 안내 (실제 노선)
  사당: ['4호선', 'Line 4'], 교대: ['3호선', 'Line 3'], 강남: ['신분당선', 'the Shinbundang Line'], 신림: ['신림선', 'the Sillim Line'],
};
const enName = n => ((typeof STN !== 'undefined' && STN[n] && STN[n].en) || n).replace("Nat'l", 'National').replace('Univ.', 'University');

// ---- 지하철 음악·차임 (모두 새로 만든 멜로디) ----
function chimeArrive(t = now()) { // 열차 안, 도착 안내 전: 맑은 종 다섯 번
  if (playFile('arrive')) return;
  [[76, 0], [72, .28], [74, .56], [67, .84], [79, 1.25]].forEach(([m, d]) => bell(m, t + d, .11, 1.6, PA));
}
function chimeApproach(t = now()) { // 승강장, 열차 들어옴 안내 전 (넓은 공간이라 울림이 김)
  if (playFile('approach')) return;
  [[67, 0], [72, .22], [76, .44], [79, .66], [84, 1.0]].forEach(([m, d]) => vibes(m, t + d, .1, 1.8, PA));
}
function chimeDoor(t = now()) { if (playFile('door')) return; bell(81, t, .08, .9, PA); bell(76, t + .3, .08, 1.2, PA); } // 문 열림: 딩동
function beepClose(t = now(), n = 6) { // 문 닫힘 경고: 삐-삐-삐 (문 위 경고음)
  if (playFile('close')) return;
  for (let i = 0; i < n; i++) { tone(1320, t + i * .26, .16, { type: 'square', v: .03, a: .004, lp: 3000 }); tone(1980, t + i * .26, .16, { v: .012, a: .004 }); }
}
function transferMusic(t = now()) { // 환승역: 가야금·대금·장구로 연주하는 국악풍 곡 (약 6초, 자진모리처럼 흥겹게)
  if (playFile('transfer')) return 8;
  const e = 60 / 116 / 2; // 8분음표
  const mel = [[0, 76, 2], [2, 79, 1], [3, 81, 3], [6, 79, 1], [7, 76, 1], [8, 74, 2], [10, 76, 2], [12, 72, 3], [15, 74, 1],
    [16, 76, 2], [18, 74, 1], [19, 72, 1], [20, 69, 4], [24, 72, 2], [26, 74, 1], [27, 76, 3], [30, 79, 2], [32, 81, 2], [34, 79, 1], [35, 76, 1],
    [36, 74, 2], [38, 72, 1], [39, 74, 1], [40, 76, 2], [42, 81, 6]];
  for (const [b, m, l] of mel) pluck(m, t + b * e, .14, l * e * 1.9, PA, l >= 3);
  // 대금: 가야금 아래에서 길게 받쳐 주는 가락
  [[0, 69, 6], [6, 72, 6], [12, 69, 4], [16, 67, 4], [20, 64, 4], [24, 67, 6], [30, 72, 6], [36, 69, 6], [42, 76, 6]]
    .forEach(([b, m, l]) => flute(m, t + b * e, l * e * 1.05, .055, PA));
  // 장구 (12박 한 장단): 덩 . . 덕 . 쿵 덕 . 쿵 덕 . 기
  const jang = { 0: '덩', 3: '덕', 5: '쿵', 6: '덕', 8: '쿵', 9: '덕', 11: '기' };
  for (let b = 0; b < 48; b++) {
    const k = jang[b % 12], s = t + b * e; if (!k) continue;
    if (k === '덩' || k === '쿵') { tone(k === '덩' ? 92 : 80, s, .4, { to: 58, v: k === '덩' ? .2 : .15, a: .002, out: PA }); hiss(s, .1, { type: 'lowpass', f: 400, v: .08, out: PA }); }
    if (k === '덩' || k === '덕') { hiss(s, .06, { f: 2600, q: 2.5, v: .07, out: PA }); tone(420, s, .05, { v: .04, a: .001, out: PA }); }
    if (k === '기') hiss(s, .04, { f: 3300, q: 3, v: .035, out: PA });
  }
  return 48 * e;
}

// ---- 효과음 ----
const fx = {
  paClick(t = now()) { tone(140, t, .03, { v: .05, a: .001, out: PA }); hiss(t, .12, { f: 2500, q: .5, v: .012, a: .002, out: PA }); }, // 방송 시작 "툭 치익"
  sit(t = now()) { tone(75, t, .16, { to: 48, v: .22 }); hiss(t, .3, { type: 'lowpass', f: 700, v: .1, a: .01 }); hiss(t + .05, .35, { f: 3000, q: .7, v: .02, a: .05 }); }, // 털썩 + 옷 스치는 소리
  stand(t = now()) { hiss(t, .4, { f: 2600, q: .7, v: .025, a: .08 }); tone(90, t + .2, .1, { to: 60, v: .08 }); },
  step(t = now(), hard = false) { // 구두 발소리: 뒤꿈치 "톡" + 바닥 "툭"
    const r = .8 + Math.random() * .4;
    hiss(t, .03, { f: 2800 * r, q: 2, v: hard ? .05 : .03 }); tone(85 * r, t, .06, { to: 55, v: .07 });
    hiss(t + .05, .05, { type: 'lowpass', f: 600, v: .04 });
  },
  yieldOk(t = now()) { [72, 76, 79, 84].forEach((m, i) => bell(m, t + i * .09, .1, 1.2)); voice(t + .5, .45, { f0: [260, 300], fm: [500, 1900, 2700], v: .08 }); }, // 띠링 + 고맙다는 높은 목소리
  penalty(t = now()) { tone(300, t, .5, { to: 180, type: 'triangle', v: .12 }); voice(t + .1, 1.0, { f0: [140, 110], fm: [550, 1000, 2500], v: .14, breath: .03 }); }, // 주변 "에휴~"
  hmm(t = now()) { voice(t, .4, { f0: [125, 105], fm: [300, 1000, 2400], v: .18, a: .03 }); },                              // 째릿 "흠"
  sigh(t = now()) { hiss(t, 1.0, { f: 1300, to: 700, q: 1.6, v: .1, a: .2 }); voice(t + .55, .45, { f0: [140, 100], fm: [650, 1100, 2500], v: .07, a: .1 }); }, // 하아~
  warn() { mutter('저기요', 170); },                                                                                            // 저기요!
  boom(t = now()) { tone(90, t, .9, { to: 30, v: .5, a: .002 }); hiss(t, 1.2, { type: 'lowpass', f: 1800, to: 200, v: .4 }); setTimeout(() => mutter('아 진짜, 그만 좀 보세요!', 190), 250); },
  over(t = now()) { [67, 63, 60, 55].forEach((m, i) => tone(mtof(m), t + i * .28, .5, { type: 'triangle', v: .14, lp: 1500 })); },
  clear(t = now()) { [[60, 0], [64, .12], [67, .24], [72, .36], [67, .6], [72, .72]].forEach(([m, d]) => { tone(mtof(m), t + d, .35, { type: 'square', v: .05, lp: 2600 }); bell(m + 12, t + d, .06, .8); }); },
  click(t = now()) { tone(1800, t, .03, { type: 'square', v: .03, lp: 4000 }); },
  latch(t = now()) { hiss(t, .06, { f: 2500, q: 3, v: .2 }); tone(220, t + .02, .1, { to: 120, v: .1 }); hiss(t + .12, .35, { f: 900, to: 1400, q: 8, v: .03 }); }, // 철컥 + 끼익
  rattle(t = now()) { for (let i = 0; i < 4; i++) hiss(t + i * .07, .05, { f: 1800 + i * 200, q: 4, v: .1 }); },
  slam(t = now()) { tone(120, t, .2, { to: 60, v: .25 }); hiss(t, .1, { f: 2000, v: .1 }); },
  airOut(t = now(), v = .1) { hiss(t, 1.1, { type: 'highpass', f: 3000, v, a: .01, r: .7 }); hiss(t, .4, { f: 900, q: 1, v: v * .4 }); }, // 치익 (공기 빠지는 소리)
  // 출입문: 모터 "위이잉" 하며 미끄러지고 끝에서 "덜컥"(열림) / 고무끼리 "퉁"(닫힘)
  door(t = now(), open = true, v = 1) {
    tone(open ? 150 : 170, t, .9, { type: 'sawtooth', to: open ? 230 : 120, v: .02 * v, a: .1, lp: 700 });
    hiss(t, .9, { f: open ? 600 : 800, to: open ? 1000 : 500, q: 2.5, v: .05 * v, a: .1 });
    if (open) { tone(110, t + .9, .1, { to: 70, v: .1 * v }); hiss(t + .9, .05, { f: 1800, q: 2, v: .05 * v }); }
    else { tone(70, t + .9, .18, { to: 45, v: .28 * v, a: .002 }); hiss(t + .9, .12, { type: 'lowpass', f: 900, v: .15 * v }); }
  },
  squeal(t = now(), d = 1.2, out = AMB, v = 1) { tone(2950, t, d, { v: .018 * v, a: .3, vib: 9, vd: .006, out }); tone(3720, t + .2, d * .8, { v: .01 * v, a: .3, vib: 11, vd: .005, out }); hiss(t, d, { f: 3300, q: 12, v: .03 * v, a: .3, out }); },
  // 레일 이음매 한 번: "다닥" (바퀴 축 두 개가 차례로). 쇠 부딪는 "깡" 소리 조금
  clack(t = now(), v = 1, gap = .13, out = AMB) {
    for (const d of gap > .01 ? [0, gap] : [0]) {
      tone(65, t + d, .09, { to: 42, v: .22 * v, a: .001, out }); hiss(t + d, .05, { type: 'lowpass', f: 1400, v: .12 * v, out });
      tone(1150 + Math.random() * 200, t + d, .08, { v: .008 * v, a: .001, out });
    }
  },
  creak(t = now()) { hiss(t, .5, { f: 500 + Math.random() * 300, q: 14, v: .025, a: .15, out: AMB }); }, // 차체 삐걱
  gust(t = now(), v = 1) { hiss(t, 2.2, { type: 'lowpass', f: 300, to: 900, v: .35 * v, a: .5, r: 1.2, out: TRN, brown: true }); hiss(t + .3, 1.6, { f: 1200, q: .6, v: .05 * v, a: .4, out: TRN }); }, // 열차가 밀고 들어오는 바람 "훅"
  heart(t = now()) { tone(60, t, .12, { to: 40, v: .3 }); tone(55, t + .2, .12, { to: 38, v: .22 }); },
  // 돌발 상황
  baby(t = now()) { for (let i = 0; i < 3; i++) { const s = t + i * .95; voice(s, .2, { f0: [420, 470], fm: [1000, 2000, 3200], v: .1, a: .02 }); voice(s + .22, .55, { f0: [520, 400], fm: [900, 1500, 3000], v: .13 }); } }, // 응-애
  ring(t = now()) { // 휴대폰 벨소리 (마림바 음색, 새로 만든 가락) + 진동
    for (let r = 0; r < 2; r++) [79, 84, 88, 84, 79, 84, 91, 88].forEach((m, i) => {
      const s = t + r * 1.4 + i * .14; tone(mtof(m), s, .3, { v: .05, a: .002, r: .2, lp: 5000 }); tone(mtof(m) * 4, s, .05, { v: .01, a: .001 });
    });
    tone(165, t, 2.6, { type: 'sawtooth', v: .008, lp: 300, vib: 25, vd: .2 });
  },
  talk(t = now(), base = 220, n = 6) { // 말소리: 음절마다 입 모양을 바꿈
    const vow = [[750, 1200], [400, 2100], [500, 900], [300, 2300], [600, 1700]];
    for (let i = 0; i < n; i++) { const b = base * (.85 + Math.random() * .35); voice(t + i * .17, .14, { f0: [b, b * (.9 + Math.random() * .2)], fm: vow[Math.random() * 5 | 0].concat(2700), v: .1, a: .015 }); }
  },
  brake(t = now()) { fx.squeal(t, 1.8, SFX, 2.5); tone(55, t, .3, { to: 35, v: .3 }); hiss(t, .3, { type: 'lowpass', f: 600, v: .2 }); fx.talk(t + .4, 260, 3); }, // 급정거: 끼이익 + 덜컹 + "어어"
  crunch(t = now()) { for (let i = 0; i < 6; i++) hiss(t + i * .09 + Math.random() * .04, .04, { f: 3000 + Math.random() * 2000, q: 2, v: .06 }); },
  drop(t = now()) { tone(300, t, .06, { type: 'square', v: .06, lp: 2500 }); hiss(t, .08, { f: 2600, q: 2, v: .12 }); hiss(t + .16, .05, { f: 2200, q: 2, v: .06 }); tone(120, t, .1, { to: 70, v: .12 }); }, // 탁 + 또르륵
  snore(t = now()) { hiss(t, .9, { type: 'lowpass', f: 350, v: .1, a: .35 }); voice(t + .1, .8, { f0: [70, 62], fm: [450, 900, 2200], v: .08, a: .3 }); hiss(t + 1.3, .9, { f: 900, q: .8, v: .03, a: .2 }); }, // 드르렁 + 휴우
};

// ---- 함수 감싸기: 단계 선택 화면·버튼 소리 ----
function wrap(name, before) {
  const f = window[name]; if (typeof f !== 'function') return;
  window[name] = function (...a) { if (AC) try { before(...a); } catch (e) {} return f.apply(this, a); };
}
wrap('selectLocker', () => fx.click());
wrap('lockedShake', () => fx.rattle());
wrap('openLockers', () => fx.latch());
wrap('playLevel', () => fx.slam());

// ---- 매 프레임: 상태를 보고 소리 내기 ----
const TRAIN_HALF = 55, MAX_V = 18, ACC_T = 4; // 승강장 열차 길이의 반(m), 최고 속도(m/s), 열차 안 가속 시간(초, 소리용)
const AXLES = [-44, -22, 0, 22, 44].flatMap(c => [-8.2, -5.9, 5.9, 8.2].map(d => c + d)); // 바퀴 축 위치 (승강장에서 지나갈 때)
const prev = { phase: null, pt: 0, seat: null, score: 0, over: false, tr: null, tt: 99, left: 99, inside: false, px: null, dist: 999,
  ev: null, gaugeT: 0, stepT: 0, ix: 0, iz: 0, run: 0, creakT: 3, screen: '', departed: false, flange: 0 };
let lastT = performance.now();
function sndTick(t) {
  requestAnimationFrame(sndTick);
  const dt = Math.min(.1, (t - lastT) / 1000); lastT = t;
  if (!AC || typeof phase === 'undefined' || !player) return;
  const $$ = id => document.getElementById(id);
  const hidden = id => !$$(id) || $$(id).classList.contains('hide');
  const screen = !hidden('start') ? 'title' : !hidden('lock') ? 'lock' : intro ? 'platform' : 'train';
  const inTrain = screen === 'train', onPlat = screen === 'platform';

  // 음악: 제목·보관함은 크게, 승강장은 작게, 열차 안은 아주 작게 (실제 열차엔 음악이 없으니 방송이 잘 들리게)
  const musV = over ? .04 : { title: .55, lock: .5, platform: .18, train: .07 }[screen];
  set(MUS.gain, snd.on ? musV : 0, .6);
  mood.drums = screen === 'title' || screen === 'lock'; mood.melody = true;
  // 울림: 열차 안이면 짧게, 그 밖(승강장)이면 길게
  set(RV_CAR.out.gain, inTrain ? .5 : 0, .3); set(RV_STN.out.gain, inTrain ? .12 : .6, .3);

  // ---- 열차 안 ----
  let vms = 0, door = 0;
  if (inTrain) {
    if (phase === 'move') vms = MAX_V * Math.min(1, pt / ACC_T); else if (phase === 'brake') vms = MAX_V * Math.max(0, 1 - pt / TIMING.brake);
    if (phase === 'stop') door = Math.min(1, pt * 2) * (pt < 4 ? 1 : Math.max(0, (TIMING.stop - pt) * 2));
  }
  const s01 = vms / MAX_V;
  set(amb.rumble.g.gain, inTrain ? .05 + .5 * Math.pow(s01, 1.2) : 0, .3);
  set(amb.rumble.f.frequency, 80 + 160 * s01, .3);
  set(amb.roar.g.gain, inTrain ? .09 * Math.pow(s01, 1.5) : 0, .3);
  set(amb.roar.f.frequency, 300 + 300 * s01, .3);
  set(amb.wind.g.gain, inTrain ? .035 * s01 * s01 : 0, .3);
  set(amb.hvac.g.gain, inTrain ? .045 : 0, .5);
  // 모터: 힘을 줄 때(출발) 크게, 달리는 중엔 거의 안 들림, 브레이크(회생 제동) 땐 중간
  const power = inTrain && phase === 'move' && pt < ACC_T + .3, regen = inTrain && phase === 'brake';
  setMotor(amb.motor, vms, power ? .045 : regen ? .028 : 0);
  // 곡선 구간: 역 사이마다 한 번쯤, 바퀴가 레일에 쓸리는 끼익
  if (inTrain && phase === 'move' && prev.pt < 5 && pt >= 5) prev.flange = Math.random() < .55 ? 2.5 : 0;
  prev.flange = Math.max(0, prev.flange - dt);
  set(amb.flange.g.gain, inTrain && prev.flange > 0 ? .06 * Math.min(1, prev.flange, 2.7 - prev.flange) : 0, .25);
  // 레일 이음매 (25m마다): 가까운 대차 "다닥", 조금 뒤 먼 대차 "다닥" (작게)
  if (inTrain && vms > 1) {
    prev.run += vms * dt;
    if (prev.run >= 25) {
      prev.run -= 25;
      const v = Math.min(1, .35 + s01 * .7), gap = Math.min(.4, 2.3 / vms), far = 14 / vms;
      fx.clack(now(), v, gap); if (far < 1.3) fx.clack(now() + far, v * .45, gap);
    }
    if ((prev.creakT -= dt) <= 0) { fx.creak(); prev.creakT = 3 + Math.random() * 5; }
  }

  // 열차 안: 역 진행에 맞춘 방송 (실제 2호선 순서)
  if (inTrain && !over) {
    const nxt = STATIONS[st + 1], last = st + 1 === STATIONS.length - 1, xf = nxt && XFER_LINE[nxt];
    if (prev.screen !== 'train') prev.departed = false;
    if (prev.phase === 'stop' && phase === 'move') fx.door(now(), false);
    if (phase === 'move' && prev.pt < .8 && pt >= .8 && nxt) {
      const parts = [];
      if (!prev.departed) parts.push(['이 열차는 강남 방면 외선순환 열차입니다.', 'ko']);
      parts.push([`다음 역은 ${nxt}, ${nxt}역입니다.`, 'ko']);
      parts.push([`The next station is ${enName(nxt)}.`, 'en']);
      announce(parts, 0, 5); prev.departed = true;
    }
    // 도착 4초쯤 전: 환승역이면 환승 음악, 아니면 도착 차임 → "이번 역은…"
    const ARR = Math.max(TIMING.move * .4, TIMING.move - 13); // 다음 역 안내가 끝난 뒤, 도착 안내가 문 닫히기 전에 끝나도록
    if (phase === 'move' && prev.pt < ARR && pt >= ARR && nxt) {
      if (xf) transferMusic(); else chimeArrive();
      const ko = [`이번 역은 ${nxt}, ${nxt}역입니다.`, '내리실 문은 양쪽입니다.'];
      if (xf) ko.push(`${xf[0]}으로 갈아타실 고객께서는 이번 역에서 내리시기 바랍니다.`);
      if (last) ko.push('잊으신 물건 없이 안녕히 가십시오.');
      const en = [`This stop is ${enName(nxt)}.`, 'The doors are on both sides.'];
      if (xf) en.push(`You may transfer to ${xf[1]}.`);
      announce([[ko.join(' '), 'ko'], [en.join(' '), 'en']], xf ? 1.8 : 1.6, 6); // 도착 안내는 중요하니 앞 방송이 끝날 때까지 더 기다림
    }
    if (prev.phase === 'move' && phase === 'brake') fx.squeal(now() + TIMING.brake - 1.1, 1.1);
    if (prev.phase === 'brake' && phase === 'stop') { fx.airOut(); fx.clack(now(), .25, .1); }
    if (phase === 'stop' && prev.pt < .3 && pt >= .3) { chimeDoor(); fx.door(now() + .25, true); }
    if (phase === 'stop' && prev.pt < TIMING.stop - 1.7 && pt >= TIMING.stop - 1.7) {
      if (!last) announce([['출입문 닫습니다.', 'ko']], 0, 1); // 앞 방송이 1초 넘게 남았으면 경고음만
      beepClose(now() + .5, 5);
    }
  }
  // 웅성거림·승강장 웅웅 소리 (정차 중 문이 열리면 승강장 소리가 들어옴)
  const crowdV = screen === 'title' || screen === 'lock' ? .05 : onPlat ? .09 : inTrain ? .035 + .06 * door : 0;
  set(amb.crowd.gain, crowdV, .4);
  set(amb.station.g.gain, onPlat || screen === 'title' || screen === 'lock' ? .12 : inTrain ? .1 * door : 0, .4);

  // ---- 승강장: 들어오고 떠나는 열차 ----
  if (intro) {
    const it = intro, px = it.x + it.sx; // 열차 기준 내 위치
    const nx = Math.max(-TRAIN_HALF, Math.min(TRAIN_HALF, px)), dist = Math.hypot(Math.abs(px - nx), it.z);
    const away = it.tr === 'gone' ? 999 : dist;
    const tv = prev.px === null ? 0 : Math.abs(px - prev.px) / Math.max(dt, .001); // 열차 속도 (m/s)
    const vr = (away - prev.dist) / Math.max(dt, .001); // 멀어지는 속도 (+면 멀어짐)
    const doppler = Math.abs(vr) < 60 ? 343 / (343 + vr) : 1;
    const tvol = it.tr === 'gone' ? 0 : 1 / (1 + Math.pow(Math.max(0, away - 2) / 18, 1.6));
    // 소리 오는 방향: 화면 오른쪽 = (cos yaw, -sin yaw)
    const rx = nx - px, rz = -it.z, rl = Math.hypot(rx, rz) || 1;
    const pan = Math.max(-.85, Math.min(.85, (rx * Math.cos(player.yaw) - rz * Math.sin(player.yaw)) / rl));
    const s = Math.min(1, tv / 21);
    set(amb.tRumble.g.gain, tvol * (.04 + .55 * s), .1); set(amb.tRumble.f.frequency, 120 + 200 * s, .2);
    set(amb.tRoar.g.gain, tvol * .12 * s, .1);
    set(amb.tSqueal.g.gain, it.tr === 'coming' && tv < 9 && tv > .5 ? tvol * .05 : 0, .15); // 거의 설 때 브레이크 끼익
    setMotor(amb.tMotor, tv, tvol * (it.tr === 'leaving' ? .05 : it.tr === 'coming' ? .025 : 0), doppler);
    set(TRN.gain, 1, .1); if (TRN_PAN.pan) set(TRN_PAN.pan, pan, .08);
    // 바퀴 축이 내 앞 이음매를 지날 때마다 "덜컹"
    if (prev.px !== null && it.tr !== 'gone' && tv > 1.5 && tv < 60) for (const a of AXLES) if ((prev.px - a) * (px - a) < 0) fx.clack(now(), Math.min(.9, .25 + tv / 25), 0, TRN);
    // 상태가 바뀌는 순간
    if (prev.tr !== it.tr) {
      if (it.tr === 'gone') { // 다음 열차 안내 (실제 승강장 방송처럼)
        chimeApproach();
        announce([['우리 역에 들어오는 열차는 강남 방면 열차입니다. 지금 열차가 들어오고 있습니다. 안전문 뒤로 한 걸음 물러서 주시기 바랍니다.', 'ko'],
          ['The train bound for Gangnam is now approaching. Please step back behind the screen doors.', 'en']], 1.9, 6);
      }
      if (it.tr === 'leaving') fx.airOut(now(), .05);
      if (it.tr === 'here' && prev.tr === 'coming') { fx.squeal(now(), .7, TRN, 1.5); fx.airOut(now() + .3, .08); }
    }
    // 열차 머리가 승강장에 들어올 때 바람 "훅"
    if (it.tr === 'coming' && prev.px !== null && Math.abs(prev.px) > TRAIN_HALF + 4 && Math.abs(px) <= TRAIN_HALF + 4) fx.gust();
    if (it.tr === 'here' && prev.tt < .4 && it.tt >= .4) { chimeDoor(); fx.door(now(), true, .7); }
    if (it.tr === 'here' && it.left !== Infinity && prev.left > 2.6 && it.left <= 2.6) { announce([['출입문 닫습니다.', 'ko']], 0, 0); beepClose(now() + .4, 5); }
    if (it.tr === 'here' && it.left !== Infinity && prev.left > .9 && it.left <= .9) fx.door(now(), false, .7);
    if (it.inside && !prev.inside) fx.door(now() + .1, false);
    // 발소리 (승강장은 딱딱한 바닥, 울림 큼)
    const mv2 = Math.hypot(it.x - prev.ix, it.z - prev.iz);
    if (mv2 > .005 && mv2 < 1 && (prev.stepT -= mv2) <= 0) { fx.step(now(), true); prev.stepT = .72; }
    prev.ix = it.x; prev.iz = it.z; prev.tt = it.tt; prev.left = it.left; prev.inside = it.inside; prev.tr = it.tr; prev.px = px; prev.dist = away;
  } else {
    prev.tr = null; prev.inside = false; prev.tt = 99; prev.px = null; prev.dist = 999;
    set(TRN.gain, 0, .2); setMotor(amb.tMotor, 0, 0);
    for (const k of ['tRumble', 'tRoar', 'tSqueal']) set(amb[k].g.gain, 0, .2);
  }
  if (inTrain && player.walking && ((prev.stepT -= dt * 2.8) <= 0)) { fx.step(); prev.stepT = .7; }

  // 앉기·일어나기, 점수 변화 (양보 +, 노약자석 -)
  if (inTrain) {
    if (player.seat && !prev.seat) fx.sit(); else if (!player.seat && prev.seat) fx.stand();
    const ds = score - prev.score;
    if (ds > 100) fx.yieldOk(); else if (ds < -100) fx.penalty();
  }
  prev.seat = player.seat; prev.score = score;

  // 승객 화남 단계가 올라가면 (째릿 "흠" → 한숨 → "저기요")
  if (inTrain && typeof ANGER !== 'undefined') for (const p of P) {
    const k = p.anger > 75 ? 3 : p.anger > 50 ? 2 : p.anger > 25 ? 1 : 0;
    if (k > (p._snd || 0)) [null, fx.hmm, fx.sigh, fx.warn][k]();
    p._snd = k;
  }
  // 눈치 게이지가 높으면 심장 소리
  if (inTrain && !over && typeof gauge !== 'undefined' && gauge > 60 && (prev.gaugeT -= dt) <= 0) { fx.heart(); prev.gaugeT = gauge > 85 ? .5 : .85; }
  // 돌발 상황
  const ev = typeof EV !== 'undefined' && EV.cur ? EV.cur.id : null;
  if (ev && ev !== prev.ev && inTrain) ({ baby: () => { fx.baby(); fx.baby(now() + 3.3); }, call: () => { fx.ring(); fx.talk(now() + 2.9, 230, 10); }, brake: () => fx.brake(),
    lean: () => { fx.snore(); fx.snore(now() + 2.6); }, food: () => { fx.crunch(); fx.crunch(now() + 3); }, argue: () => { fx.talk(now(), 200, 7); fx.talk(now() + 1.5, 280, 7); fx.talk(now() + 3, 210, 6); }, drop: () => fx.drop() }[ev] || (() => {}))();
  prev.ev = ev;
  // 게임 끝: 폭발·게임 오버 / 클리어 (클리어면 강남역 방송은 끝까지 들려줌)
  if (over && !prev.over) {
    const win = ($$('et') && $$('et').textContent || '').includes('클리어');
    if (win) fx.clear(now() + .3);
    else {
      sayStop();
      if (($$('ed') && $$('ed').textContent || '').includes('💥')) fx.boom(); fx.over(now() + .5);
    }
  }
  prev.over = over; prev.phase = phase; prev.pt = pt; prev.screen = screen;
}
requestAnimationFrame(sndTick);

// ---- 소리 켜기/끄기 버튼 (HUD + 첫 화면), M 키 ----
function setSound(on) {
  snd.on = on; try { localStorage.setItem(SND_SAVE, JSON.stringify(snd)); } catch (e) {}
  if (AC) set(OUT.gain, on ? 1 : 0, .05);
  if (!on) sayStop();
  for (const b of document.querySelectorAll('.sndbtn')) b.textContent = on ? '🔊' : '🔇';
}
addEventListener('keydown', e => { if (e.code === 'KeyM') setSound(!snd.on); });
for (const [parent, cls] of [['hud', ''], ['start', ' fixed']]) {
  const b = document.createElement('button'); b.className = 'sndbtn' + cls; b.title = '소리 켜기/끄기 (M)';
  b.onclick = e => { e.stopPropagation(); sndInit(); setSound(!snd.on); };
  const p = document.getElementById(parent); if (p) p.append(b);
}
setSound(snd.on);
