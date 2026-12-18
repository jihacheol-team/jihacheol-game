// ② 승객 AI 담당: 승객 종류, 내릴 역, 단서, 낚시, 화내는 단계, 아줌마·할머니
// world.js의 S, C, box(), label()을 사용
// 공유 데이터: P(승객 배열), seats(좌석 배열), ajumma, granny

const XS = SEAT_XS;      // 일반석 x (world.js: 문 사이 7인석 3개 → 한쪽 21자리)
const PRIO_X = PRIO_XS;  // 객차 양 끝 노약자석 (한쪽 끝에 3자리씩, world.js 빨간 의자 위치)
let P = [], seats = [], ajumma = null, granny = null;

// 승객 종류 (새 종류는 여기에 추가)
const TYPES = {
  worker:  { n: '직장인', c: 0x444b55 },
  student: { n: '학생', c: 0x1f3a68 },
  normal:  { n: '승객', c: 0x8a6d4b },
  ajumma:  { n: '경쟁자 아줌마', c: 0x8e3fb5 },
  granny:  { n: '할머니', c: 0xb0a8a0 },
  college: { n: '대학생', c: 0x4a5a7a },      // 큰 백팩, 폰 보다가 막판에 내림 (단서가 늦게 뜸)
  sleeper: { n: '😴 자는 승객', c: 0x6b7a4a },   // 이어폰 끼고 자다가 내릴 역에서 갑자기 깨서 뛰어 내림 (단서 없음)
  grandpa: { n: '할아버지', c: 0x6b6458 },
  pregnant: { n: '🤰 임산부', c: 0xe58fb0 },
};
// 노약자: 빈자리가 있으면 그냥 앉고, 없을 때만 앉아 있는 플레이어 앞에 와서 노려본다
const NEEDY = ['granny', 'grandpa', 'pregnant'];
const GLARE_LINES = {
  granny: ['아이고 다리야…', '(빤히)', '요즘 젊은 사람들은…', '에휴… 허리야…'],
  grandpa: ['(헛기침) 크흠!', '(지팡이 탁탁)', '나 때는 말이야…', '(빤히)'],
  pregnant: ['(배를 쓰다듬으며 한숨)', '…(빤히)', '아… 어지러워…', '(임산부 배지 만지작)'],
};

// 내리기 전 단서 (종류별로 여러 개, 승객마다 하나를 랜덤으로 보여준다)
const CLUES = {
  worker:  ['📱 폰 넣는 중', '💼 서류가방 챙김', '⌚ 시계 확인', '👔 옷매무새 정리'],
  student: ['🎒 가방 챙김', '📖 책 덮는 중', '🎧 이어폰 감는 중', '👀 창밖 확인'],
  normal:  ['👀 창밖 확인', '🧥 옷 여미는 중', '🛍 짐 챙김', '⌚ 시계 확인'],
  college: ['📱 폰 넣는 중', '🎒 백팩 메는 중', '☕ 커피 챙김', '💻 노트북 접는 중'],
};
// 낚시(안 내리는데 단서를 보여줌) 확률과 설정 — 밸런스는 여기서 조절
const FISH = { student: .4, college: .15, worker: .06, normal: .06 };  // 정거장마다 낚시할 확률
const FAKE_TELL = .5;                                       // 낚시 단서에 '…?'가 붙을 확률 (낮출수록 구분이 어려움)
const CLUE_DELAY = 3;                                       // 달리는 중 몇 초 뒤부터 단서가 뜨는지
const CLUE_DELAY_BY = { college: 6.5 };                     // 종류별 예외: 대학생은 폰만 보다가 내리기 직전에야 움직인다
// 난이도: game.js가 단계를 고를 때 이 값을 바꿔 넣는다 (기본값 = 예전 밸런스)
// needy: 역마다 노약자가 탈 확률, needyMax: 칸 안에 동시에 있을 수 있는 노약자 수,
// crowd: 역마다 더 타는 사람 수, ajumma: 아줌마 속도 배율, fish: 낚시 확률 배율, fakeTell: 낚시 단서에 '…?'가 붙을 확률
const DIFF = { needy: 0, needyMax: 1, crowd: 0, ajumma: 1, fish: 1, fakeTell: FAKE_TELL };

// 화내는 단계 (대사 바꾸려면 여기만 수정)
// 단계마다 대사 여러 개 중 승객별로 하나가 정해진다 (p.seed)
const ANGER = [
  { min: 75, bg: '#ff6b6b', texts: ['크흠! 저기요…', '제 얼굴에 뭐 묻었어요?', '구멍 뚫리겠네 진짜…', '지금 저 보세요?!', '사람 얼굴 닳아요!'] },
  { min: 50, bg: '#ffb347', texts: ['하아… (한숨)', '(깊은 한숨) 출근길인데…', '후… 참자 참아…', '(불편한 헛기침) 흠흠'] },
  { min: 25, bg: '#ffe066', texts: ['(째릿)', '…뭘 봐요?', '(흘끗 → 시선 피함)', '(눈살 찌푸림)'] },
];
// 자리에 앉았을 때 한마디 (종류별)
const SIT_LINES = {
  ajumma: ['후훗~ 내 자리~ 💜', '젊은이, 한발 늦었네~', '아유~ 시원하다~', '자리 임자는 따로 있지~'],
  granny: ['아이고, 고마워요~', '복 받을 거야~', '다리가 살았네~'],
  grandpa: ['허허, 고맙구먼', '어이구 살겠다', '젊은이 착하네'],
  pregnant: ['감사합니다 ㅠㅠ', '와… 살았다', '정말 고마워요!'],
};
function say(p, text, sec = 3) { p.say = { text, t: sec }; }

// ---- 성격: 승객마다 쳐다볼 때 반응·대사·혼잣말이 다르다 ----
// s = 화내는 단계별 대사 [25 → 50 → 75] (승객마다 단계별로 하나씩 고정), face = 단계별 표정, rate = 쳐다볼 때 화나는 속도 배율(밸런스는 여기서),
// idle = 평소 혼잣말, startle = 눈이 마주친 순간 깜짝 반응, rest = 평소 표정, w = 랜덤으로 뽑힐 비중 (0이면 종류별로 정해진 승객만)
const STAGE_BG = ['#ffe066', '#ffb347', '#ff6b6b'];
const PERS = {
  normal: { w: 3, rate: 1, face: ['glare', 'sigh', 'angry'],
    s: [ANGER[2].texts, ANGER[1].texts, ANGER[0].texts],
    idle: ['(창밖을 멍하니 봄)', '(폰 화면 확인)', '(하품)', '(발끝 톡톡)', '(손잡이 잡은 사람 구경)', '(가방을 고쳐 멤)', '오늘 뭐 먹지…'] },
  crush: { w: 1.2, rate: .55, face: ['happy', 'happy', 'happy'], bg: ['#ffe3ef', '#ffd0e0', '#ffb8d2'],
    s: [['어… 혹시 저 보세요? 😳', '(눈 마주침… 두근)', '…저요? 😊', '(괜히 머리 만짐)'],
        ['나한테 관심 있어요~? 😏', '오 뭐야 나 쳐다봐?', '(머리 쓸어넘김) 후훗', '어머, 눈빛이…'],
        ['번호 드릴까요?! 📱', '저 사실 싱글인데… 😊', '아 부담스러워요 ㅎㅎ (좋음)', '커피 한 잔 하실래요? ☕']],
    startle: ['어머… 😳', '(눈 마주침! 두근)'],
    idle: ['(거울 보며 앞머리 정리)', '(셀카 찍는 중 📸)', '오늘 좀 괜찮은데?', '(립밤 바르는 중)', '(괜히 주위를 살핌 😏)'] },
  tough: { w: 1.2, rate: 1.5, face: ['glare', 'glare', 'angry'],
    s: [['…뭘 봐?', '(노려봄)', '시선 안 치워?', '(턱을 치켜듦)'],
        ['야, 뭐냐?', '한 번만 더 봐라', '(주먹 만지작)', '(우드득 목 푸는 소리)'],
        ['야!! 뭘 봐!!', '싸우자는 거야?!', '너 따라 내려!!', '눈 깔아!!']],
    startle: ['…?! (노려봄)', '어이, 방금 뭐냐'],
    idle: ['(다리 떨기)', '아 짜증나…', '(혀 차는 소리) 쯧', '(팔짱 끼고 노려봄)', '(껌 짝짝)'] },
  oblivious: { w: 1.6, rate: .45, face: ['neutral', 'neutral', 'sigh'],
    s: [['🎵 (음악에 푹 빠짐)', '(고개 까딱까딱)', '🎵 ♪~'],
        ['🎵 …어? 아, 네?', '(이어폰 한쪽 뺌) 네?', '(리듬 타는 중)'],
        ['뭐라고요?! 안 들려요!', '(이어폰 뺌) 저 부르셨어요?', '네?! 뭐요?!']],
    startle: ['(음악 소리에 못 들음)', '🎵 ♪♪~'],
    idle: ['🎵 ♪~', '🎵 (노래 흥얼흥얼)', '(고개 까딱까딱)', '(손가락으로 박자 탐)', '🎧 (볼륨 키움)'] },
  shy: { w: 1.4, rate: 1.2, face: ['sigh', 'sigh', 'sigh'],
    s: [['(시선 피함…)', '(어, 어떡해…)', '(고개 푹)', '(가방 끌어안음)'],
        ['저, 저요…?', '(얼굴 빨개짐)', '(안절부절)', '(손을 어쩔 줄 몰라 함)'],
        ['죄, 죄송한데 자꾸… 😢', '제발 그만요 ㅠㅠ', '(울먹)', '저 뭐 잘못했어요…?']],
    startle: ['헉…!', '(깜짝!)'],
    idle: ['(손가락 꼼지락)', '(눈치 살핌)', '(가방 끌어안음)', '(작게 한숨)', '(앞사람 눈치 봄)'] },
  dramatic: { w: 1.2, rate: 1, face: ['glare', 'sigh', 'angry'],
    s: [['어머, 뭐야…', '(흠칫!)', '…지금 느낌이 쎄한데?', '(몸을 살짝 틈)'],
        ['지금 저 쳐다보신 거예요?!', '어머머머머…', '(주변 두리번) 다들 봤죠?!', '(가슴을 부여잡음)'],
        ['신고할 거예요!! 📞', '경찰 부를 거예요!', '(폰 꺼냄) 112…!', '이건 사건이에요 사건!!']],
    startle: ['꺅!', '어머 깜짝이야!'],
    idle: ['세상에 진짜…', '(한숨) 내 인생…', '오늘 되는 일이 없네', '(부채질 팔랑팔랑)', '아이고 머리야…'] },
  chill: { w: 1.2, rate: .6, face: ['happy', 'neutral', 'sigh'],
    s: [['(씨익 웃음) 😊', '안녕하세요~ 👋', '(고개 끄덕)', '(눈 마주치고 방긋)'],
        ['허허, 뭐 묻었나?', '(손 흔들며) 하이~', '(고개 갸웃)', '혹시 아는 사이…?'],
        ['아 거 참 시선이…', '하하… 좀 부담이네요', '(어색한 웃음)', '저기, 편하게 앉으세요~']],
    startle: ['어! 안녕하세요~', '(손 번쩍) 오!'],
    idle: ['(콧노래)', '(창밖 구경)', '오늘 날씨 좋네~', '(스트레칭)', '(싱글벙글)'] },
  tired: { w: 1.4, rate: .7, face: ['sigh', 'sigh', 'angry'],
    s: [['…(졸린 눈)', '(하품)', '(초점 없는 눈)', '(눈 깜빡… 깜빡…)'],
        ['…뭐요… 졸려…', '(눈 비빔)', '하아… 피곤해…', '…나 건들지 마…'],
        ['아 좀 쉬자 제발…', '출근하기 싫다…', '제발 좀 내버려 둬요…', '(폭발 직전의 다크서클)']],
    startle: ['…?', '(깜짝 놀라 눈 번쩍)'],
    idle: ['(꾸벅꾸벅)', '하아암…', '월요일 실화냐…', '(커피 홀짝 ☕)', '(눈 감았다 뜸)', '퇴근하고 싶다…'] },
  gossip: { w: 1.2, rate: 1, face: ['glare', 'sigh', 'angry'],
    s: [['(통화 중) 잠깐만, 이 사람이…', '(통화하며 힐끔)', '(속삭임) 야 야 저기…'],
        ['(통화) 어떤 사람이 나 쳐다보는데?', '(통화) 아 몰라 이상한 사람이…', '(카톡) 지하철에 이상한 사람 ㅋㅋ'],
        ['(통화) 끊어봐 신고해야겠어', '저기요 통화 중인데요!!', '(폰 들어서 찍는 시늉) 📸']],
    startle: ['(통화 중 흠칫)', '(폰 내리고 힐끔)'],
    idle: ['(통화) 어 그래서? 그랬대?', '(통화) 아 진짜?? 대박', '(카톡) ㅋㅋㅋㅋㅋㅋ', '(통화) 나 지금 지하철~ 응~', '(통화) 걔가 그랬다고?!'] },
  stoic: { w: 1, rate: .8, face: ['neutral', 'glare', 'glare'],
    s: [['(무표정)', '…', '(눈 하나 까딱 안 함)'],
        ['…빤히', '(미동도 없음)', '…(응시)'],
        ['…지금 뭐 하시는 거죠', '(조용히 이를 악뭄)', '…그만 보시죠']],
    startle: ['…', '(눈동자만 돌림)'],
    idle: ['…', '(허공 응시)', '(미동 없음)', '(눈만 깜빡)', '(석상 같은 자세)'] },
  // 아래는 종류별로 정해진 성격 (랜덤으로 뽑히지 않음)
  dozer: { w: 0, rate: .5, rest: 'sleep', face: ['sleep', 'sigh', 'angry'],
    s: [['…zZ', '(꿈틀)', '(코 고는 소리) 드르렁'], ['…으응…? 뭐야…', '(눈을 가늘게 뜸)', '…5분만…'], ['어?! 뭐야?!', '(번쩍 눈 뜸) 누구세요?!', '왜 깨워요!!']],
    startle: ['…zZ', '(입맛 다심)'],
    idle: ['…zZ', '(고개가 툭 떨어짐)', '(드르렁… 컥)', '(침 흘릴 뻔)', '(꾸벅… 화들짝!)'] },
  ajumma: { w: 0, rate: 1, face: ['glare', 'sigh', 'angry'],
    s: [['어머, 젊은이 왜 그렇게 봐~', '(눈 흘김)', '뭘 그렇게 봐~'], ['아유 참… 총각 눈이 왜 그래', '(핸드백 고쳐 듦) 흠흠', '내가 그렇게 예뻐~?'], ['어머머 이 총각 봐라!', '아니 왜 사람을 그렇게 쳐다봐!!', '내가 너 엄마뻘이야!!']],
    startle: ['어머!', '아유 깜짝이야~'],
    idle: ['(핸드백을 꼭 쥠)', '(부채질 팔랑팔랑)', '어휴 다리야~', '(사탕 하나 꺼냄 🍬)', '(옆사람 신발을 훑어봄)'] },
  granny: { w: 0, rate: .8, face: ['glare', 'sigh', 'angry'],
    s: [['(빤히)', '아이고, 젊은이…', '(눈 크게 뜨고 봄)'], ['아이고 다리야…', '요즘 젊은 사람들은…', '(지팡이 탁탁)'], ['이놈아! 어른을 그렇게 봐!', '아이고 무서워라…!', '니 부모가 누구냐!']],
    startle: ['아이고!', '어이쿠~'],
    idle: ['(콧노래 흥얼)', '아이고 허리야…', '(보따리 만지작)', '(창밖 보며 중얼중얼)', '(사탕 까먹음)'] },
  grandpa: { w: 0, rate: .8, face: ['glare', 'sigh', 'angry'],
    s: [['(헛기침) 크흠!', '(수염 쓸어내림)', '(빤히)'], ['나 때는 말이야…', '(지팡이 탁탁)', '허 참, 눈빛이…'], ['이놈! 어디서 어른한테!', '버릇이 없구먼!!', '내가 누군지 알아!!']],
    startle: ['허!', '(깜짝) 어험!'],
    idle: ['(신문 접었다 폈다)', '(헛기침) 에헴', '(모자 고쳐 씀)', '(손주 사진 꺼내 봄)', '(창밖 보며 혀를 참)'] },
  pregnant: { w: 0, rate: .9, face: ['sigh', 'sigh', 'sigh'],
    s: [['(배를 쓰다듬음)', '(조심스레 시선 피함)', '…(빤히)'], ['저… 많이 힘들어서요…', '(배 쓰다듬으며 한숨)', '(임산부 배지 만지작)'], ['저 임산부인데… ㅠㅠ', '제발 그만 보세요…', '(눈물 글썽)']],
    startle: ['아…!', '(배를 감쌈)'],
    idle: ['(배를 쓰다듬음)', '(발이 부은 듯 발목 주무름)', '(태교 음악 듣는 중 🎵)', '(작게 한숨)', '(물 한 모금)'] },
};
const PERS_FIXED = { sleeper: 'dozer', ajumma: 'ajumma', granny: 'granny', grandpa: 'grandpa', pregnant: 'pregnant' };
function pickPers(type) {
  if (PERS_FIXED[type]) return PERS_FIXED[type];
  const ks = Object.keys(PERS).filter(k => PERS[k].w > 0);
  let r = Math.random() * ks.reduce((a, k) => a + PERS[k].w, 0);
  for (const k of ks) if ((r -= PERS[k].w) < 0) return k;
  return 'normal';
}
const persOf = p => PERS[p.pers] || PERS.normal;
const stageOf = a => a > 75 ? 2 : a > 50 ? 1 : a > 25 ? 0 : -1;

// ---- 3D 모델: assets/models/UAL1_Standard.glb 를 모든 승객에게 쓴다 ----
// 모델 파일은 그대로 두고, 색(정점 색)·재킷·머리·표정은 코드로 입힌다
const MODEL_URL = 'assets/models/UAL1_Standard.glb';
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/';
const BASE = { scene: null, clips: {}, parts: [], bonePos: {}, boneInv: {}, head: null, jacket: null, sit: null };
const ASSET = { state: 'loading', pending: [] };   // loading → ok | fail

function loadScript(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error(src + ' 로드 실패'));
    document.head.appendChild(s);
  });
}

// 뼈 이름 → 몸 부위 (색을 칠할 때 쓴다)
function partOf(n) {
  n = n.toLowerCase();
  if (n.startsWith('head')) return 'head';
  if (/spine|clavicle|upperarm|lowerarm/.test(n)) return 'shirt';
  if (/pelvis|thigh|calf/.test(n)) return 'pants';
  if (/foot|ball/.test(n)) return 'shoes';
  return 'skin';
}

function prepareBase(gltf) {
  BASE.scene = gltf.scene;
  gltf.animations.forEach(a => BASE.clips[a.name] = a);
  const bones = [];
  let origMat = null;
  const head = new THREE.Box3(), torso = new THREE.Box3();
  BASE.scene.updateMatrixWorld(true);
  BASE.scene.traverse(o => {
    if (!o.isSkinnedMesh) return;
    origMat = origMat || o.material;
    const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position;
    const bs = o.skeleton.bones;
    bs.forEach((b, i) => {
      BASE.boneInv[b.name] = o.skeleton.boneInverses[i];
      BASE.bonePos[b.name] = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(o.skeleton.boneInverses[i]).invert());
    });
    const part = [], bname = [], v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const ids = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)], ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
      let bi = ids[0], bw = ws[0];
      for (let k = 1; k < 4; k++) if (ws[k] > bw) { bw = ws[k]; bi = ids[k]; }
      const n = bs[bi].name; bname.push(n); part.push(partOf(n));
      v.fromBufferAttribute(pos, i);
      if (part[i] === 'head') head.expandByPoint(v);
      if (/spine/i.test(n)) torso.expandByPoint(v);
    }
    BASE.parts.push({ part, bname });
  });
  // 모든 승객이 같이 쓰는 재질 (정점 색을 그대로 보여준다)
  BASE.mat = origMat.clone(); BASE.mat.vertexColors = true; BASE.mat.color.set(0xffffff);
  BASE.mat.metalness = 0; BASE.mat.roughness = .85;
  BASE.head = { box: head, c: head.getCenter(new THREE.Vector3()), sz: head.getSize(new THREE.Vector3()) };

  // 재킷 치수: 몸통·팔 굵기를 모델에서 재서 그 위에 한 겹 더 입힌다
  const meshV = (o, bnames) => { // 해당 뼈에 붙은 정점들의 거리 계산용
    const out = []; let idx = 0;
    BASE.scene.traverse(m => { if (!m.isSkinnedMesh) return; const pa = BASE.parts[idx++], p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) if (bnames.includes(pa.bname[i])) out.push(new THREE.Vector3().fromBufferAttribute(p, i)); });
    return out;
  };
  const armR = (a, b, names) => { // 선분 a-b 에서 가장 먼 정점 거리(90%)
    const ln = new THREE.Line3(a, b), t = new THREE.Vector3(), d = meshV(null, names).map(v => (ln.closestPointToPoint(v, true, t), t.distanceTo(v))).sort((x, y) => x - y);
    return d.length ? d[Math.floor(d.length * .9)] : .05;
  };
  const arms = {};
  for (const s of ['l', 'r']) {
    const U = BASE.bonePos['upperarm_' + s], L = BASE.bonePos['lowerarm_' + s], H = BASE.bonePos['hand_' + s];
    arms[s] = { U, L, H, rU: armR(U, L, ['upperarm_' + s]), rL: armR(L, H, ['lowerarm_' + s]) };
  }
  const legs = {};   // 바지: 다리 뼈 위치와 굵기
  for (const s of ['l', 'r']) {
    const T = BASE.bonePos['thigh_' + s], K = BASE.bonePos['calf_' + s], F = BASE.bonePos['foot_' + s];
    legs[s] = { T, K, F, rT: armR(T, K, ['thigh_' + s]), rK: armR(K, F, ['calf_' + s]) };
  }
  BASE.jacket = { torso, arms, legs };

  // 앉은 자세에서 골반/머리 위치를 재서 좌석에 앉힐 때 쓴다
  const m = THREE.SkeletonUtils.clone(BASE.scene), mx = new THREE.AnimationMixer(m);
  mx.clipAction(BASE.clips.Sitting_Idle_Loop).play(); mx.update(0); m.updateMatrixWorld(true);
  const wp = n => m.getObjectByName(n).getWorldPosition(new THREE.Vector3());
  const pel = wp('pelvis'), hd = wp('Head');
  BASE.sit = { py: pel.y, pz: pel.z, px: pel.x, headY: hd.y };
}

async function loadAssets() {
  try {
    await loadScript(CDN + 'loaders/GLTFLoader.js');
    await loadScript(CDN + 'utils/SkeletonUtils.js');
    const gltf = await new Promise((ok, fail) => new THREE.GLTFLoader().load(MODEL_URL, ok, undefined, fail));
    prepareBase(gltf);
    ASSET.state = 'ok';
  } catch (e) { console.error('3D 모델 로드 실패 → 상자 승객으로 대체:', e); ASSET.state = 'fail'; }
  ASSET.pending.splice(0).forEach(dressP);
}
loadAssets();

// ---- 얼굴(표정): 머리에 투명 캔버스 텍스처를 곡면으로 덮는다 ----
const FACE_W = 512, FACE_H = 448;
function drawFace(ctx, name, fem) {
  const W = FACE_W, H = FACE_H;
  ctx.clearRect(0, 0, W, H);
  const ex = [W * .3, W * .7], ey = H * .5, ew = W * .115, eh = H * .095;   // 눈을 크고 낮게 (멀리서도 표정이 보이게)
  const e = {
    neutral: { open: 1, brow: [0, 0], lid: 0, mouth: 'flat', look: 0 },
    glare:   { open: .6, brow: [.55, 0], lid: .35, mouth: 'flat', look: 0 },   // 째릿
    sigh:    { open: .55, brow: [-.5, -.2], lid: .45, mouth: 'o', look: 1 },   // 한숨
    angry:   { open: .85, brow: [1, 0], lid: .15, mouth: 'frown', look: 0 },   // 폭발
    sleep:   { open: 0, brow: [-.2, 0], lid: 0, mouth: 'flat', look: 0 },
    happy:   { open: .9, brow: [-.3, 0], lid: 0, mouth: 'smile', look: 0 },
  }[name] || { open: 1, brow: [0, 0], lid: 0, mouth: 'flat', look: 0 };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ex.forEach((x, i) => {
    const side = i ? 1 : -1;
    if (e.open <= .01) {
      ctx.strokeStyle = '#3a2a24'; ctx.lineWidth = 10; ctx.beginPath();
      ctx.moveTo(x - ew, ey); ctx.quadraticCurveTo(x, ey + eh * .9, x + ew, ey); ctx.stroke();
    } else {
      const h = Math.max(eh * e.open, 4), cut = ey - h + h * 2 * e.lid; // 눈꺼풀이 내려온 높이
      ctx.save();
      ctx.beginPath(); ctx.rect(x - ew * 1.3, cut, ew * 2.6, H); ctx.clip();
      ctx.fillStyle = '#f4f1ec'; ctx.beginPath(); ctx.ellipse(x, ey, ew, h, 0, 0, Math.PI * 2); ctx.fill();
      ctx.clip(); // (위 clip 영역 안에서)
      ctx.fillStyle = '#3b2a20'; ctx.beginPath(); ctx.arc(x, ey + e.look * eh * .4, ew * .62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(x, ey + e.look * eh * .4, ew * .3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + ew * .2, ey + e.look * eh * .4 - ew * .2, ew * .12, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#3a2a24'; ctx.lineWidth = fem ? 10 : 8; ctx.beginPath();
      if (e.lid) { ctx.moveTo(x - ew, cut + 2); ctx.lineTo(x + ew, cut + 2); }   // 반쯤 감은 눈꺼풀 선
      else ctx.ellipse(x, ey, ew, h, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      if (fem) { // 속눈썹 꼬리
        ctx.lineWidth = 6; ctx.beginPath(); const lx = x + side * ew, ly = e.lid ? cut + 2 : ey - h * .2;
        ctx.moveTo(lx, ly); ctx.lineTo(lx + side * 14, ly - 12); ctx.stroke();
      }
    }
    // 눈썹: brow[0]=안쪽이 내려가는 정도(+찡그림), brow[1]=전체 높이
    const by = H * .37 - e.brow[1] * 12 + (e.brow[0] < 0 ? e.brow[0] * 10 : 0);
    const inner = by + e.brow[0] * 22, outer = by - e.brow[0] * 6;
    ctx.strokeStyle = '#2a1d17'; ctx.lineWidth = fem ? 9 : 13; ctx.beginPath();
    ctx.moveTo(x + side * ew * 1.5, outer); ctx.lineTo(x - side * ew * 1.3, inner); ctx.stroke();
  });
  ctx.strokeStyle = 'rgba(150,95,70,.55)'; ctx.lineWidth = 6; ctx.beginPath(); // 코
  ctx.moveTo(W * .5, H * .52); ctx.quadraticCurveTo(W * .47, H * .62, W * .5, H * .64); ctx.quadraticCurveTo(W * .53, H * .65, W * .55, H * .62); ctx.stroke();
  const my = H * .76, mw = W * .12;
  ctx.strokeStyle = fem ? '#c2506a' : '#8a3a3a'; ctx.fillStyle = fem ? '#b0405a' : '#6b2a2a'; ctx.lineWidth = fem ? 12 : 9; ctx.beginPath();
  if (e.mouth === 'flat') { ctx.moveTo(W * .5 - mw, my); ctx.quadraticCurveTo(W * .5, my + 4, W * .5 + mw, my); ctx.stroke(); }
  else if (e.mouth === 'smile') { ctx.moveTo(W * .5 - mw, my - 4); ctx.quadraticCurveTo(W * .5, my + 22, W * .5 + mw, my - 4); ctx.stroke(); }
  else if (e.mouth === 'frown') { ctx.moveTo(W * .5 - mw, my + 8); ctx.quadraticCurveTo(W * .5, my - 14, W * .5 + mw, my + 8); ctx.stroke(); }
  else { ctx.ellipse(W * .5, my, mw * .35, mw * .45, 0, 0, Math.PI * 2); ctx.fill(); }
}
// 표정마다 재질 1개를 모든 승객이 공유한다
const FACE_MATS = {};
function faceMat(name, fem) {
  const key = name + (fem ? 'F' : '');
  if (FACE_MATS[key]) return FACE_MATS[key];
  const cv = document.createElement('canvas'); cv.width = FACE_W; cv.height = FACE_H;
  drawFace(cv.getContext('2d'), name, fem);
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
  return FACE_MATS[key] = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
// 표정 바꾸기: setFace(승객, 'neutral'|'glare'|'sigh'|'angry'|'sleep'|'happy')
function setFace(p, name) {
  if (!p.face || p.faceName === name) return;
  p.face.material = faceMat(name, p.look.female); p.faceName = name;
}

// ---- 승객 외모 (종류별 옷 색은 TYPES.c) ----
const SKINS = [0xf1c9a5, 0xe8b894, 0xd9a07c, 0xc68e6a, 0xf5d5bd];
const HAIRS = [0x1c1612, 0x2a1d17, 0x3b2a20, 0x4a3426];
const PANTS = [0x24262c, 0x2b2b33, 0x1f2a3d, 0x3a3a3a];
const pick = a => a[Math.floor(Math.random() * a.length)];
// 종류별 옷 색 후보 (아줌마=보라, 할머니=회색은 알아보기 쉽게 고정, 보라색은 다른 승객에게 쓰지 않는다)
const JACKETS = {
  worker:  [0x444b55, 0x2f3a4f, 0x1f1f24, 0x5a5f66, 0x3b4a3f],
  student: [0x1f3a68, 0xc2453b, 0x2f7d5b, 0xe0b73a, 0x2a8fbd, 0xd9d9d9, 0xe07a9a],
  normal:  [0x8a6d4b, 0x6b7a4a, 0xb59a6a, 0x7a4a3a, 0x5d7f8f, 0x9a9a9a],
};
const JACKETS_F = {
  worker:  [0x3d4a63, 0x2f3a4f, 0xb08a8a, 0x4f6f6a, 0x1f1f24],
  student: [0xe07a9a, 0xf0c542, 0x6bbf9a, 0x8ec1e8, 0xffffff, 0xc2453b],
  normal:  [0xb59a6a, 0x9a6a6a, 0x6b8a7a, 0xd9b99a, 0x7a8fa8],
};
JACKETS.college = [0x4a5a7a, 0x8a8f99, 0x2f4f3f, 0xc9b79c, 0x1f2a44, 0x7a5a4a];
JACKETS_F.college = [0x8a8f99, 0xc9a0a0, 0x7a9a9a, 0xc9b79c, 0x4a5a7a, 0xd9c9a0];
JACKETS.sleeper = JACKETS.normal; JACKETS_F.sleeper = JACKETS_F.normal;
const HAIRS_F = HAIRS.concat([0x6a4a2a, 0x8a5a2a]);
function lookFor(type) {
  const t = TYPES[type];
  const female = type === 'ajumma' || type === 'granny' || type === 'pregnant' || (type !== 'grandpa' && Math.random() < .45);
  const L = { female, jacket: pick((female ? JACKETS_F : JACKETS)[type] || [t.c]), skin: pick(SKINS), hair: pick(female ? HAIRS_F : HAIRS), pants: pick(PANTS), shirt: pick([0xf4f4f4, 0xe9e9e6, 0xcfe0f0, 0xf0e2d0]),
    shoes: pick([0x1a1a1a, 0x3a2a20, 0xdddddd]), scale: .9 + Math.random() * .12, sx: 1, sz: 1, hairStyle: 'short', hairLine: .5 + Math.random() * .22, pack: null, pantsFat: .02 + Math.random() * .035 };
  if (female) { L.scale = .86 + Math.random() * .08; L.sx = .88; L.sz = .93; L.hairStyle = pick(['long', 'long', 'bob', 'pony']); L.hairLine = .42 + Math.random() * .12; } // 어깨·몸통을 좁게
  if (type === 'sleeper') L.earbuds = true;
  if (type === 'college') { L.pants = pick([0x2c4a7a, 0x24262c, 0x7a6a50]); L.pack = pick([0x222222, 0x3a5fa8, 0x6a6a6a, 0x2f6f4f]); L.packBig = true; L.shirt = pick([0xffffff, 0xcfe0f0, 0xd9d9d9]); }
  if (type === 'student') { L.pants = pick([0x2c4a7a, 0x24262c, 0x5a5a5a, 0x7a6a50]); L.shirt = pick([0xd94a4a, 0xf0c542, 0x6bbf59, 0xffffff]); L.scale *= .97; if (Math.random() < .75) L.pack = pick([0x222222, 0xb23a3a, 0x2f6f4f, 0x3a5fa8, 0xd4a020]); }
  if (type === 'ajumma') { L.jacket = t.c; L.hairStyle = 'perm'; L.hair = 0x3a2418; L.scale = .88; L.shirt = 0xf0d9e8; }
  if (type === 'granny') { L.jacket = t.c; L.hairStyle = 'bun'; L.hair = 0xd9d9d9; L.scale = .83; L.shirt = 0xe8dfd0; L.pants = 0x4a4540; }
  if (type === 'grandpa') { L.jacket = pick([0x6b6458, 0x55504a, 0x4a5560]); L.hair = 0xcfcfcf; L.hairLine = .78; L.scale = .86; L.shirt = 0xe8e2d4; L.pants = 0x3e3a36; }
  if (type === 'pregnant') { L.jacket = pick([0xe58fb0, 0xf0b6c8, 0xd9a0c0]); L.belly = true; L.hairStyle = pick(['long', 'bob']); L.shirt = 0xfff0f5; }
  return L;
}

const LAMBERTS = {};
const lambert = c => LAMBERTS[c] || (LAMBERTS[c] = new THREE.MeshLambertMaterial({ color: c }));

// 메시 공간(바인드 포즈)에서 만든 물체를 뼈에 붙인다 → 뼈를 따라 움직인다
function attachToBone(model, boneName, obj) {
  obj.updateMatrix();
  obj.matrix.premultiply(BASE.boneInv[boneName]);
  obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
  model.getObjectByName(boneName).add(obj);
}
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
const UNIT_SPH = new THREE.SphereGeometry(1, 20, 14);
function limb(model, boneName, a, b, r0, r1, mat) { // 선분 a→b 를 감싸는 소매 (a쪽이 r0)
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, a.distanceTo(b), 18, 1, true), mat);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(b).normalize());
  m.position.copy(a).add(b).multiplyScalar(.5);
  attachToBone(model, boneName, m);
}
function ball(model, boneName, p, rx, ry, rz, mat) {
  const m = new THREE.Mesh(UNIT_SPH, mat); m.position.copy(p); m.scale.set(rx, ry, rz);
  attachToBone(model, boneName, m);
}

// 근육이 안 보이게 몸통과 팔 위에 재킷을 한 겹 입힌다 (뼈에 붙임)
function addJacket(model, look) {
  const mat = lambert(look.jacket), J = BASE.jacket, tb = J.torso, pad = .035;
  const c = tb.getCenter(new THREE.Vector3()), s = tb.getSize(new THREE.Vector3());
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.9, 1, 1, 28, 1, true), mat);   // 위가 살짝 좁은 몸통
  body.scale.set(s.x / 2 + pad, s.y + .16, s.z / 2 + pad + .01);
  body.position.set(c.x, c.y - .06, c.z);
  attachToBone(model, 'spine_02', body);
  ball(model, 'spine_02', new THREE.Vector3(c.x, tb.max.y - .02, c.z), s.x / 2 + pad - .01, .11, s.z / 2 + pad, mat); // 어깨선
  // 밑단: 허리춤에서 엉덩이까지 덮는 짧은 단 (바지와 만나는 선을 깔끔하게)
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.07, 1, 28, 1, true), mat);
  hem.scale.set(s.x / 2 + pad + .045, .24, s.z / 2 + pad + .045);
  hem.position.set(c.x, tb.min.y - .04, c.z);
  attachToBone(model, 'pelvis', hem);
  for (const k of ['l', 'r']) {
    const a = J.arms[k], r = a.rU + .03;
    ball(model, 'upperarm_' + k, a.U, r * 1.05, r * 1.05, r * 1.05, mat);
    limb(model, 'upperarm_' + k, a.U, a.L, r, a.rU * .95 + .025, mat);
    ball(model, 'lowerarm_' + k, a.L, a.rU * .95 + .025, a.rU * .95 + .025, a.rU * .95 + .025, mat);
    limb(model, 'lowerarm_' + k, a.L, a.L.clone().lerp(a.H, .9), a.rU * .95 + .025, a.rL * .85 + .02, mat);
  }
}

const HEAD_SCALE = 1.22;   // 머리 크기 배율 (표정이 잘 보이도록)
// 헐렁한 바지: 다리 위에 한 겹 더 입힌다 (몸에 딱 붙어 보이지 않게). 무릎은 공으로 이어 앉을 때 틈이 안 보이게 한다
function addPants(model, look) {
  const mat = lambert(look.pants), L = BASE.jacket.legs, f = look.pantsFat;
  for (const k of ['l', 'r']) {
    const l = L[k], rT = l.rT + f, rK = l.rK + f * .9, rA = l.rK * .8 + f * .6 + .015;   // 허벅지 → 무릎 → 발목(살짝 넓게)
    ball(model, 'thigh_' + k, l.T, rT, rT * 1.05, rT, mat);
    limb(model, 'thigh_' + k, l.T, l.K, rT, rK, mat);
    ball(model, 'calf_' + k, l.K, rK, rK, rK, mat);
    limb(model, 'calf_' + k, l.K, l.F.clone().lerp(l.K, .12), rK, rA, mat);
  }
}

function addHead(model, look) {
  const H = BASE.head, hairMat = lambert(look.hair);
  const f = new THREE.Mesh(new THREE.SphereGeometry(.5, 40, 24, Math.PI / 2 - .95, 1.9, Math.PI * .24, Math.PI * .5), faceMat('neutral', look.female));
  f.scale.set(H.sz.x * 1.04, H.sz.y * 1.03, H.sz.z * 1.12); f.position.copy(H.c);
  attachToBone(model, 'Head', f);
  const extra = (rx, ry, rz, ox, oy, oz) => ball(model, 'Head', H.c.clone().add(new THREE.Vector3(ox * H.sz.x, oy * H.sz.y, oz * H.sz.z)), rx * H.sz.x, ry * H.sz.y, rz * H.sz.z, hairMat);
  if (look.earbuds) for (const sd of [-1, 1]) ball(model, 'Head', H.c.clone().add(new THREE.Vector3(sd * .5 * H.sz.x, -.05 * H.sz.y, 0)), .03, .03, .03, lambert(0xf5f5f5)); // 이어폰
  if (look.hairStyle === 'long') {                                            // 긴 머리: 뒷머리 + 얼굴 양옆으로 어깨 아래까지 내려오는 옆머리
    extra(.64, 1.3, .52, 0, -.9, -.3);
    for (const sd of [-1, 1]) extra(.2, 1.15, .3, sd * .54, -.95, .0);
  }
  if (look.hairStyle === 'bob') extra(.62, .5, .55, 0, -.02, -.18);           // 단발
  if (look.hairStyle === 'pony') extra(.16, .5, .16, 0, -.2, -.62);           // 묶은 머리
  if (look.hairStyle === 'perm') extra(.62, .42, .62, 0, .3, -.05);          // 아줌마 파마
  if (look.hairStyle === 'bun') extra(.17, .17, .17, 0, .38, -.5);            // 할머니 쪽
  return f;
}

// 백팩: 둥근 몸통 + 아래 주머니 + 어깨끈 (상자처럼 보이지 않게)
function addPack(model, look) {
  const tb = BASE.jacket.torso, c = tb.getCenter(new THREE.Vector3()), s = tb.getSize(new THREE.Vector3());
  const big = look.packBig;   // 대학생 백팩은 더 크다
  const body = lambert(look.pack), dark = lambert(new THREE.Color(look.pack).multiplyScalar(.7).getHex());
  const rx = s.x * (big ? .46 : .38), ry = big ? .33 : .25, rz = big ? .12 : .09;   // 납작하게 (앉을 때 등받이를 뚫지 않도록)
  const cy = c.y + (big ? .0 : .03), cz = tb.min.z - rz * .35;
  ball(model, 'spine_02', new THREE.Vector3(c.x, cy, cz), rx, ry, rz, body);                       // 몸통
  ball(model, 'spine_02', new THREE.Vector3(c.x, cy - ry * .42, cz - rz * .3), rx * .72, ry * .42, rz * .6, dark);   // 아래 주머니
  ball(model, 'spine_02', new THREE.Vector3(c.x, cy + ry * .95, cz), rx * .22, .035, rz * .7, dark); // 윗 손잡이
  for (const sd of [-1, 1]) {   // 어깨끈: 가슴 앞에 납작하고 둥글게 (끝이 뾰족하게 튀지 않도록)
    const x = c.x + sd * s.x * .27, zf = tb.max.z + .045;
    ball(model, 'spine_02', new THREE.Vector3(x, tb.max.y - .12, zf - .01), .032, .1, .016, dark);
    ball(model, 'spine_02', new THREE.Vector3(x, c.y - .02, zf), .032, .09, .016, dark);
  }
}

// 승객 1명의 3D 몸 만들기: 뼈대 복제 + 정점 색 + 재킷 + 머리/얼굴
function buildFigure(look) {
  const model = THREE.SkeletonUtils.clone(BASE.scene);
  model.scale.set(look.scale * look.sx, look.scale, look.scale * look.sz);   // 여자는 어깨·몸통이 더 좁다
  const col = {}; ['skin', 'hair', 'shirt', 'pants', 'shoes'].forEach(k => col[k] = new THREE.Color(look[k]));
  let idx = 0;
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const src = o.geometry, pa = BASE.parts[idx++], pos = src.attributes.position;
    const g = new THREE.BufferGeometry();                     // 위치·뼈 정보는 공유, 색만 승객마다
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    g.setIndex(src.index);
    const hb = BASE.head.box, hr = hb.max.y - hb.min.y, arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      let c = pa.part[i];
      if (c === 'head') c = pos.getY(i) > hb.min.y + hr * look.hairLine ? 'hair' : 'skin';
      col[c === 'shirt' ? 'shirt' : c].toArray(arr, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    o.geometry = g; o.material = BASE.mat; o.frustumCulled = false;
  });
  addJacket(model, look);
  addPants(model, look);
  const face = addHead(model, look);
  if (look.pack) addPack(model, look);
  if (look.belly) { // 임산부: 재킷 앞으로 둥근 배
    const tb = BASE.jacket.torso, c = tb.getCenter(new THREE.Vector3()), s = tb.getSize(new THREE.Vector3());
    ball(model, 'spine_02', new THREE.Vector3(c.x, tb.min.y + s.y * .12, tb.max.z - .02), s.x * .36, s.y * .34, .15, lambert(look.jacket));
  }
  const headBone = model.getObjectByName('Head');
  headBone.scale.setScalar(HEAD_SCALE);                       // 머리를 조금 키워 표정이 멀리서도 보이게
  return { model, face, headBone };
}

// 승객에게 3D 몸을 입힌다 (모델이 아직 로딩 중이면 로딩 끝난 뒤)
function dressP(p) {
  if (ASSET.state === 'loading') { ASSET.pending.push(p); return; }
  if (!p.g.parent && !P.includes(p)) return;                  // 그 사이 사라진 승객
  if (ASSET.state === 'fail') { boxFigure(p); return; }
  const fig = buildFigure(p.look);
  p.model = fig.model; p.face = fig.face; p.head = fig.headBone; p.faceName = 'neutral';
  p.g.add(fig.model);
  p.mixer = new THREE.AnimationMixer(fig.model);
  p.acts = {}; p.anim = null;
  placeP(p);
}
// 로딩 실패 시 예전 상자 승객
function boxFigure(p) {
  const t = TYPES[p.type], g = p.g;
  box(.5, .7, .35, t.c, 0, .95, 0, g);
  p.head = box(.32, .34, .32, 0xf1c9a5, 0, 1.5, 0, g);
  box(.45, .45, .35, 0x2b2b33, 0, .4, 0, g);
}

// 애니메이션 바꾸기 (부드럽게 섞는다)
function play(p, name, speed = 1) {
  if (!p.mixer) return;
  if (p.anim === name) { p.acts[name].setEffectiveTimeScale(speed); return; }
  const clip = BASE.clips[name]; if (!clip) return;
  const a = p.acts[name] || (p.acts[name] = p.mixer.clipAction(clip));
  a.reset(); a.time = Math.random() * clip.duration; a.setEffectiveTimeScale(speed); a.setEffectiveWeight(1); a.fadeIn(.25).play();
  if (p.anim) p.acts[p.anim].fadeOut(.25);
  p.anim = name;
}

// 서 있을 때 / 앉아 있을 때 몸 위치 (앉으면 좌석 방석에 골반을 맞춘다)
function placeP(p) {
  if (!p.model) return;
  const sc = p.look.scale, S0 = BASE.sit;
  if (p.seat) {
    const s = p.seat, dir = s.z > 0 ? -1 : 1;
    p.g.position.set(s.x - S0.px * sc * p.look.sx, .73 - S0.py * sc, s.z - dir * S0.pz * sc * p.look.sz);
    p.tag.position.y = S0.headY * sc + .22;
  } else {
    p.g.position.y = 0;
    p.tag.position.y = 1.83 * sc + .14;
  }
}

// ---- 승객 만들기 ----
function mkP(type, x, z) {
  const g = new THREE.Group();
  const t = TYPES[type];
  const tag = label().size(TAG_H); tag.position.y = 2.05; tag.visible = false; tag.set(t.n, 'rgba(20,22,26,.72)', '#fff'); g.add(tag);
  const bub = label(320).size(BUB_H); bub.position.y = 2.2; g.add(bub);
  const head = new THREE.Object3D(); head.position.y = 1.6; g.add(head);   // 모델이 붙기 전까지 쓰는 임시 머리
  g.position.set(x, 0, z);
  S.add(g);
  const p = { g, type, head, tag, bub, look: lookFor(type), seed: Math.floor(Math.random() * 1000), pers: pickPers(type), chatT: 3 + Math.random() * 10, seat: null, stops: 0, anger: 0, state: 'stand', target: null, fake: false, px: x };
  P.push(p);
  dressP(p);
  return p;
}

function sitP(p, s) {
  p.seat = s; s.occ = p; p.state = 'seated';
  p.g.position.set(s.x, 0, s.z * .88);
  p.g.rotation.y = s.z > 0 ? Math.PI : 0;
  placeP(p);
  p.px = p.g.position.x;
  p.stops = 1 + Math.floor(Math.random() * 7); // 몇 정거장 뒤에 내릴지 (몰래 정함). 자리가 많아서 역마다 1/7쯤만 내림
  p.clue = null; p.fakeClue = null; p.fake = false;
  p.anger = 0;
  if (SIT_LINES[p.type]) say(p, pick(SIT_LINES[p.type]));   // 자리 차지! 한마디
}
function standP(p) {
  if (p.seat) p.seat.occ = null;
  p.seat = null; p.g.position.y = 0; placeP(p); p.px = p.g.position.x;
}
function rmP(p) {
  standP(p);
  if (p.mixer) p.mixer.stopAllAction();
  S.remove(p.g); P.splice(P.indexOf(p), 1);
}

// ---- 빈자리 표시: 좌석마다 초록 패드(빈자리) / 노란 패드(할머니 양보 예약), 좌석 사이 구분선 ----
let seatMarks = [];
// 머리 위 글씨 크기(세로 m). 가까이 있어도 너무 커지지 않게, 멀어도 너무 작아지지 않게 거리에 맞춰 조절
const TAG_H = .11, BUB_H = .15, MARK_H = .12;
function near(sp, h, maxD, x, z) {
  const d = Math.hypot(x - C.position.x, z - C.position.z);
  sp.size(h * Math.min(1.6, Math.max(.7, d / 2.2)));
  return d < maxD;
}
function buildSeatMarks() {
  seatMarks.forEach(m => S.remove(m)); seatMarks = [];
  seats.forEach((s, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(SEAT_W - .08, .03, .42),
      new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: .6, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(s.x, .67, s.z);
    S.add(m); s.mark = m; seatMarks.push(m);
    const tx = label(160).size(MARK_H); tx.position.set(s.x, 1.0 + (i % 2) * .13, s.z); // 떠 있는 '빈자리' 표시 (자리가 붙어 있어 높이를 엇갈림)
    S.add(tx); s.txt = tx; seatMarks.push(tx);
  });
}
function updateSeatMarks() {
  const t = performance.now() / 1000;
  for (const s of seats) {
    if (!s.mark) continue;
    const empty = !s.occ || s.occ === 'res';
    s.mark.visible = empty; s.txt.visible = empty && near(s.txt, MARK_H, 6, s.x, s.z);
    const res = s.occ === 'res';
    s.txt.set(res ? '양보 예약' : s.prio ? '노약자석' : '빈자리', res ? '#ffd43b' : s.prio ? '#ff8a5b' : '#3ddc84', '#06260f');
    s.mark.material.color.set(res ? 0xffd43b : s.prio ? 0xff7a45 : 0x3ddc84);
    s.mark.material.opacity = .7 + .3 * Math.sin(t * 4 + s.x);
  }
}

function resetPassengers() {
  P.slice().forEach(rmP);
  seats = [];
  // door: 문 바로 옆 끝자리 (새로 탄 사람들이 먼저 노림)
  for (const z of [-SEAT_Z, SEAT_Z]) for (const x of XS) seats.push({ x, z, occ: null, door: Math.abs(x - nearDoor(x)) < 1.5 });
  for (const z of [-SEAT_Z, SEAT_Z]) for (const x of PRIO_X) seats.push({ x, z, occ: null, prio: true }); // 객차 양 끝 노약자석
  EV.cur = null; EV.next = EV_GAP[0] + Math.random() * 10;
  buildSeatMarks();
  const kinds = ['worker', 'college', 'normal', 'sleeper', 'worker', 'student'];
  seats.forEach((s, i) => {
    if (s.prio) { // 노약자석: 대부분 할머니·할아버지가 앉아 있고, 가끔 일반 승객도
      if (Math.random() < .8) sitP(mkP(Math.random() < .8 ? pick(['granny', 'grandpa']) : pick(['normal', 'worker']), s.x, s.z), s);
      return;
    }
    const p = mkP(kinds[i % 6], s.x, s.z); sitP(p, s); if (i === 2) p.stops = 1;
  });
  ajumma = mkP('ajumma', 1, .3);
  granny = null;
}

// 문은 객차 옆면(DOORS_X, z=±DOOR_Z)에 있다. 승객은 아무 문으로나 타고, 가까운 문으로 내린다
const DOOR_Z = CAR_W - .1;
function doorZ() { return Math.random() < .5 ? -DOOR_Z : DOOR_Z; }
const anyDoor = () => pick(DOORS_X);

// 역 도착: 내릴 사람 내리고, 새 승객 타고, 할머니 등장
// 환승역: 많이 타고 많이 내린다 (station = STATIONS 번호: 4=사당, 7=교대)
const TRANSFER = { 4: '사당', 7: '교대' };
const MAX_P = 76; // 칸 안 승객 수 한도 (앉은 54 + 서 있는 22쯤). 넘어도 내린 자리만큼은 꼭 탄다
function onArrive(station, playerX) {
  const xfer = !!TRANSFER[station];
  for (const p of P.slice()) if (p.state === 'board' && !p.seat && --p.rides <= 0) { p.state = 'leave'; p.target = null; p.bub.set(''); } // 자리 못 얻고 서 있던 승객도 내림
  let freed = 0;
  for (const p of P.slice()) if (p.state === 'seated' && (p.stops <= 1 || (xfer && p.stops <= 3 && Math.random() < .5))) { freed++; standP(p); p.state = 'leave'; p.bub.set(p.type === 'sleeper' ? '어?! 여기 어디야!!' : ''); p.rush = p.type === 'sleeper'; }
  // 탈 사람: 내린 만큼 + 더 (crowd가 클수록 서 있는 사람이 늘고 빈자리 경쟁이 세짐). 너무 많아지지 않게 칸 정원 MAX_P
  const want = freed + (xfer ? 4 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2)) + DIFF.crowd * 2;
  const staying = P.filter(p => p.state !== 'leave').length;
  const n = Math.min(want, Math.max(freed + 1, MAX_P - staying));
  for (let i = 0; i < n; i++) {
    const k = Math.random() < .12 ? 'sleeper' : ['worker', 'student', 'normal', 'college'][Math.floor(Math.random() * 4)];
    const p = mkP(k, anyDoor(), doorZ());   // 문으로 들어온다
    p.state = 'board'; p.delay = 1 + Math.random() * 1.5 + (xfer ? (i % 12) * .35 : 0); p.rides = 2 + Math.floor(Math.random() * 3); p.wantDoor = Math.random() < .85;
  }
  // 노약자: 단계(DIFF)에 따라 역마다 확률로 탄다
  let needyMsg = '';
  const needyNow = P.filter(p => p.needy && p.state !== 'leave').length;
  if (needyNow < DIFF.needyMax && Math.random() < DIFF.needy) {
    const k = pick(NEEDY);
    const p = mkP(k, anyDoor(), doorZ());
    p.needy = true; p.state = 'board'; p.delay = .8 + Math.random(); p.rides = 3 + Math.floor(Math.random() * 3); p.wantDoor = false;
    granny = p;   // 예전 코드 호환: 가장 최근에 탄 노약자
    needyMsg = `${TYPES[k].n} 승객이 탔어요…`;
  }
  if (xfer) return `${TRANSFER[station]}역 환승! 사람이 몰려와요` + (needyMsg ? ' · ' + needyMsg : '');
  return needyMsg;
}
// 출발: 남은 정거장 줄이고, 학생은 낚시 여부 결정
function onDepart() {
  for (const p of P) if (p.state === 'seated') {
    p.stops--;
    p.fake = p.stops > 1 && Math.random() < (FISH[p.type] || 0) * DIFF.fish;
    p.fakeClue = null;
  }
}

function seekSeat(p, dt, spd) {
  if (!p.target || (p.target.occ && p.target.occ !== p)) {
    p.target = null; let bd = 99;
    // 앉을 수 있는 자리: 노약자는 노약자석을 먼저 찾고, 일반 승객은 일반석이 꽉 찼을 때만 일부(뻔뻔한 사람·아줌마)가 노약자석에 앉는다
    const free = seats.filter(s => !s.occ), normal = free.filter(s => !s.prio), prio = free.filter(s => s.prio);
    const shameless = p === ajumma || p.seed % 3 === 0;
    const pool = p.needy ? (prio.length ? prio : normal) : (normal.length ? normal : shameless ? prio : []);
    // 새로 탄 승객은 탄 문 바로 옆 끝자리를 먼저 노린다
    const doors = p.wantDoor ? pool.filter(s => s.door && Math.abs(s.x - p.g.position.x) < 1.6) : [];
    if (doors.length) p.target = doors[p.seed % doors.length];
    else for (const s of pool) { const d = Math.abs(s.x - p.g.position.x); if (d < bd) { bd = d; p.target = s; } }
  }
  if (p.target && p.wantDoor && p.target.door) spd *= 1.6;   // 문 앞 자리는 서둘러 간다
  const pos = p.g.position, step = (v, to, m) => v + Math.sign(to - v) * Math.min(Math.abs(to - v), m);
  if (!p.target) {          // 빈자리가 없으면 통로에 서 있을 자리를 잡는다
    p.spot = p.spot || { x: (Math.random() * 2 - 1) * 9.5, z: (Math.random() < .5 ? -1 : 1) * (.2 + Math.random() * .45) };
    pos.x = step(pos.x, p.spot.x, spd * dt); pos.z = step(pos.z, p.spot.z, spd * dt);
    return;
  }
  p.spot = null;
  const dx = p.target.x - pos.x;
  pos.x = step(pos.x, p.target.x, spd * dt);
  pos.z = step(pos.z, 0, spd * dt);
  if (Math.abs(dx) < .05 && Math.abs(pos.z) < .05) { const s = p.target; p.target = null; sitP(p, s); }
}

// 쳐다보기: 서 있을 때 화면 정가운데(약 ±8°)에 머리가 있고 2.6m 안인 승객 한 명만 쳐다본 걸로 침
// 초당 화가 오르는 양 / 안 쳐다볼 때 풀리는 양 (100이 되면 폭발. 10이면 10초 내내 쳐다봐야 폭발)
const STARE_UP = 10, STARE_DOWN = 20;
function whoStared(player, fw) {
  if (player.seat) return null;
  let best = null, bd = .99;
  const hp = new THREE.Vector3();
  for (const p of P) {
    if (p.state !== 'seated') continue;
    p.head.getWorldPosition(hp);
    const v = hp.sub(C.position), d = v.length(); v.y = 0; v.normalize();
    const dot = fw.dot(v);
    if (d < 2.6 && dot > bd) { bd = dot; best = p; }
  }
  return best;
}
// ---- 돌발 상황: 열차가 달리는 중에 가끔 생긴다 (아기 울음, 시끄러운 통화, 급정거 …) ----
// 이벤트 중 구경하는 주변 승객은 정신이 팔려서 덜 민감해진다 (p.distract → 쳐다봐도 천천히 화냄)
// 대사는 cue 로 시간에 맞춰 띄운다: { t: 시작 초, p: 승객, text, sec: 보여줄 초 }
const EV = { next: 18, cur: null };
const EV_GAP = [18, 40];                       // 다음 이벤트까지 걸리는 초 (최소, 최대)
const seatedP = f => P.filter(p => p.state === 'seated' && f(p));
const nearP = (a, r) => seatedP(q => q !== a && Math.hypot(q.g.position.x - a.g.position.x, q.g.position.z - a.g.position.z) < r);
const cycle = (list, t0, dt, n, p) => Array.from({ length: n }, (_, i) => ({ t: t0 + i * dt, p, text: list[i % list.length], sec: dt + .3 }));
const EVENTS = [
  { id: 'baby', w: 3, text: '👶 아기가 울고 있어요', pick() {
      const mom = pick(seatedP(p => p.look.female && (p.type === 'normal' || p.type === 'worker')) || [null]); if (!mom) return null;
      const around = nearP(mom, 4);
      return { dur: 11, dist: around, cues: [
        ...cycle(['응애~ 응애~ 👶', '(아기 달래는 중) 쉬~ 쉬~', '응애애애앵 👶', '아이고 우리 아기~ 뚝!', '죄송합니다 ㅠㅠ'], 0, 2.2, 5, mom),
        ...around.slice(0, 4).map((q, i) => ({ t: 1.5 + i * 2.3, p: q, text: pick(['아 시끄러…', '(귀 막음)', '(아기 쪽 힐끔)', '애기 왜 우는 거야…', '(이어폰 볼륨 올림)', '(작게 한숨)']), sec: 2.5 })) ] }; } },
  { id: 'call', w: 2, text: '📞 누가 큰 소리로 통화해요', pick() {
      const a = pick(seatedP(p => p.type !== 'sleeper' && p.type !== 'granny' && p.type !== 'grandpa') || [null]); if (!a) return null;
      const around = nearP(a, 4);
      return { dur: 10, dist: around, cues: [
        ...cycle(['여보세요?! 어 나 지금 지하철이야!!', '아니 그래서!! 내가 말했잖아!!', '뭐?! 안 들려!! 다시 말해봐!!', '어~ 어~ 저녁에 보자~!!'], 0, 2.4, 4, a),
        ...around.slice(0, 4).map((q, i) => ({ t: 1 + i * 2.2, p: q, text: pick(['(눈살 찌푸림)', '아 좀 조용히…', '(째려봄)', '(귀를 막음)', '여기 지하철이라고요…']), sec: 2.5 })) ] }; } },
  { id: 'brake', w: 1.5, text: '⚠️ 급정거! 손잡이를 잡으세요', pick() {
      const all = P.filter(p => p.state !== 'leave' && p.state !== 'board');
      if (all.length < 4) return null;
      return { dur: 4, dist: [], cues: all.map(q => ({ t: Math.random() * .5, p: q, text: q.state === 'seated' ? pick(['어?!', '(움찔)', '엇…', '(앞으로 쏠림)']) : pick(['으앗!!', '어어어?!', '(휘청휘청)', '꺅!', '(손잡이 꽉 잡음)']), sec: 2 })) }; } },
  { id: 'lean', w: 2, text: '😪 졸던 승객이 옆 사람에게 기대요', pick() {
      const z = pick(seatedP(p => p.type === 'sleeper') || [null]); if (!z) return null;
      const nb = nearP(z, 1.5)[0]; if (!nb) return null;
      return { dur: 8, dist: [nb], cues: [{ t: 0, p: z, text: '…zZ (옆으로 쿵)', sec: 2.5 }, { t: 1.2, p: nb, text: pick(['아 어깨…', '(어깨를 슬쩍 뺌)', '저기요…? 어깨가…', '(굳어버림)']), sec: 3 }, { t: 4.5, p: nb, text: pick(['(체념) 그래… 자라 자…', '하… 내릴 때까지만이다…', '(조심조심 자세 고침)']), sec: 3 }] }; } },
  { id: 'food', w: 1.5, text: '🍔 냄새나는 음식을 먹는 사람이 있어요', pick() {
      const a = pick(seatedP(p => p.type === 'worker' || p.type === 'student' || p.type === 'college') || [null]); if (!a) return null;
      const around = nearP(a, 3.5);
      return { dur: 9, dist: around, cues: [
        { t: 0, p: a, text: '🍔 (햄버거 꺼냄)', sec: 2.5 }, { t: 3, p: a, text: '냠냠 🍟', sec: 2.5 }, { t: 6, p: a, text: '(소스 묻음) 아 이런…', sec: 2.5 },
        ...around.slice(0, 3).map((q, i) => ({ t: 1.5 + i * 2.2, p: q, text: pick(['(코 막음) 냄새…', '아 배고파…', '여기서 먹어…?', '(침 꼴깍)']), sec: 2.5 })) ] }; } },
  { id: 'argue', w: 1.2, text: '💢 옆자리에서 말다툼이 벌어졌어요', pick() {
      const a = pick(seatedP(p => p.type === 'worker' || p.type === 'normal' || p.type === 'student') || [null]); if (!a) return null;
      const b = nearP(a, 1.5)[0]; if (!b) return null;
      const around = nearP(a, 4).filter(q => q !== b);
      return { dur: 10, dist: around.concat([b]), cues: [
        { t: 0, p: a, text: '너 진짜 그럴래?!', sec: 2.2 }, { t: 2.4, p: b, text: '내가 뭘 어쨌는데!!', sec: 2.2 }, { t: 4.8, p: a, text: '어제도 그러더니!', sec: 2.2 }, { t: 7.2, p: b, text: '(고개 홱 돌림)', sec: 2.2 },
        ...around.slice(0, 3).map((q, i) => ({ t: 1.5 + i * 2.6, p: q, text: pick(['(구경 중 👀)', '(못 본 척)', '어머 싸우나 봐…', '(조용히 폰 보는 척)']), sec: 2.4 })) ] }; } },
  { id: 'drop', w: 1.2, text: '📱 누가 물건을 떨어뜨렸어요', pick() {
      const a = pick(seatedP(p => p.type !== 'sleeper') || [null]); if (!a) return null;
      const around = nearP(a, 3);
      return { dur: 7, dist: around, cues: [
        { t: 0, p: a, text: '앗! 폰 떨어뜨렸다!', sec: 2.2 }, { t: 2.4, p: a, text: '(허리 숙여 줍는 중)', sec: 2.2 }, { t: 4.6, p: a, text: '휴… 액정 무사하네', sec: 2.2 },
        ...around.slice(0, 3).map((q, i) => ({ t: .8 + i * 1.5, p: q, text: pick(['(힐끔)', '어머 괜찮으세요?', '(바닥을 봄)']), sec: 2 })) ] }; } },
];
function startEvent() {
  let r = Math.random() * EVENTS.reduce((a, e) => a + e.w, 0), first = EVENTS[0];
  for (const e of EVENTS) if ((r -= e.w) < 0) { first = e; break; }
  for (const e of [first, ...EVENTS.slice().sort(() => Math.random() - .5)]) {   // 조건이 안 맞는 이벤트는 건너뛰고 다른 걸 시도
    const plan = e.pick(); if (!plan) continue;
    plan.dist.forEach(q => q.distract = 99);
    EV.cur = { id: e.id, text: e.text, t: 0, dur: plan.dur, dist: plan.dist, cues: plan.cues.map(c => ({ ...c, done: false })) };
    return;
  }
}
function endEvent() { if (EV.cur) EV.cur.dist.forEach(q => { q.distract = 0; }); EV.cur = null; EV.next = EV_GAP[0] + Math.random() * (EV_GAP[1] - EV_GAP[0]); }
function updateEvents(dt, phase, pt) {
  const ev = EV.cur;
  if (!ev) {
    if (phase !== 'move') return;                        // 열차가 달리는 중에만 시작
    if (pt > 4 && (EV.next -= dt) <= 0) { startEvent(); if (!EV.cur) EV.next = 5; }
    return;
  }
  ev.t += dt;
  for (const c of ev.cues) if (!c.done && ev.t >= c.t) { c.done = true; if (P.includes(c.p) && c.p.state === 'seated' || c.p.state === 'stand') say(c.p, c.text, c.sec); }
  if (ev.t > ev.dur || phase !== 'move') endEvent();    // 열차가 서면 이벤트도 끝
}
// 이벤트 중 구경하는 승객은 표정도 찌푸린다 (화난 단계가 아닐 때만)
function eventLook() { if (EV.cur) for (const q of EV.cur.dist) if (q.state === 'seated' && q.anger <= 25 && q.type !== 'sleeper') q.mood = 'sigh'; }

// 매 프레임: 이동, 쳐다보기 판정, 말풍선. 반환값: { maxAnger, exploded }
function updatePassengers(dt, player, phase, pt) {
  const fw = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  let maxAnger = 0, exploded = null;
  updateEvents(dt, phase, pt);
  const stared = whoStared(player, fw);
  for (const p of P.slice()) {
    if (p.state === 'leave') {
      // 통로로 나와서 가까운 문까지 걷고, 문 앞에서 옆으로 빠진다
      const pos = p.g.position, spd = p.rush ? 3.8 : 1.5, tx = p.exitX ?? (p.exitX = nearDoor(pos.x));
      if (p.exitZ === undefined) p.exitZ = pos.z === 0 ? doorZ() : Math.sign(pos.z) * DOOR_Z;
      const near = Math.abs(tx - pos.x) < .9;
      const tz = near ? p.exitZ : Math.sign(pos.z || 1) * Math.min(Math.abs(pos.z), .45);
      pos.x += Math.sign(tx - pos.x) * Math.min(Math.abs(tx - pos.x), spd * dt);
      pos.z += Math.sign(tz - pos.z) * Math.min(Math.abs(tz - pos.z), spd * dt);
      if (Math.abs(tx - pos.x) < .1 && Math.abs(p.exitZ - pos.z) < .15) rmP(p);
      continue;
    }
    if (p.state === 'board') { p.delay -= dt; if (p.delay < 0) { if (p.needy) updateNeedy(p, dt, player); else seekSeat(p, dt, 1); } }
    if (p === ajumma && p.state !== 'seated') seekSeat(p, dt, 1.5 * DIFF.ajumma);
    if (p.state !== 'seated') {
      const gl = GLARE_LINES[p.type];
      p.bub.set(p.glare ? gl[(p.seed + Math.floor(performance.now() / 3200)) % gl.length] : (p.state === 'board' && p.delay < 0 && p.wantDoor && p.target && p.target.door ? '👀 문 앞 자리!' : ''), p.glare ? '#ffe3ec' : '#fff');
      continue;
    }
    // 쳐다보기: 서 있고, 3m 안, 화면 가운데에 머리가 있으면
    const hp = new THREE.Vector3(); p.head.getWorldPosition(hp);
    const v = hp.sub(C.position); const d = v.length(); v.y = 0; v.normalize();
    const stare = p === stared;
    const pr = persOf(p);
    if (p.distract > 0) p.distract -= dt;
    if (stare && !p.wasStare && p.anger < 20 && Math.random() < .3) { say(p, pick(pr.startle || ['(흠칫!)']), 1.4); p.anger += 5; }   // 눈이 딱 마주치면 깜짝
    p.wasStare = stare;
    p.anger = Math.max(0, p.anger + (stare ? STARE_UP * pr.rate * (p.distract > 0 ? .5 : 1) : -STARE_DOWN) * dt);
    maxAnger = Math.max(maxAnger, p.anger);
    if (p.anger >= 100) { exploded = p; break; }

    let b = '', bg = '#fff';
    const si = stageOf(p.anger);
    if (p.say && (p.say.t -= dt) <= 0) p.say = null;
    if (si >= 0) { const L = pr.s[si]; b = L[(p.seed + si) % L.length]; bg = pr.bg ? pr.bg[si] : STAGE_BG[si]; }
    else if (p.say) { b = p.say.text; bg = '#fff'; }
    else if (phase === 'move' && pt > (CLUE_DELAY_BY[p.type] || CLUE_DELAY)) b = clueText(p);
    if (!b && si < 0) b = idleChat(p, pr, dt);   // 단서도 대사도 없으면 가끔 혼잣말 (한 번에 3명까지만)
    p.bub.set(b, bg);
    p.mood = si >= 0 ? pr.face[si] : (pr.rest || 'neutral');
  }
  eventLook();
  // 머리 위 표시: 이름표는 화면 가운데로 보고 있는 한 사람만, 말풍선은 9m 안만. 크기는 거리에 맞춰 작고 고르게
  let look = null, best = .975;
  for (const p of P) {
    animateP(p, dt, player);
    const hp = p.g.position, dx = hp.x - C.position.x, dz = hp.z - C.position.z, d = Math.hypot(dx, dz);
    const dot = d > .01 ? (fw.x * dx + fw.z * dz) / d : 0;
    if (d < 5 && dot > best) { best = dot; look = p; }
    p.tag.visible = false;
    p.bub.visible = !!p.bub.text && near(p.bub, BUB_H, 9, hp.x, hp.z);
  }
  if (look) { look.tag.visible = near(look.tag, TAG_H, 5, look.g.position.x, look.g.position.z); }
  for (const p of P) p.bub.position.y = p.tag.position.y + (p.tag.visible ? .17 : 0);
  updateSeatMarks();
  return { maxAnger, exploded, event: EV.cur ? { id: EV.cur.id, text: EV.cur.text } : null };   // event: 지금 일어나는 돌발 상황 (game.js가 안내 문구로 써도 됨)
}

// 몸 움직임: 걸을 땐 Walk_Loop(가는 방향을 봄), 서 있으면 Idle_Loop, 앉으면 Sitting_Idle_Loop. 화나면 표정·말투 동작
function animateP(p, dt, player) {
  if (!p.mixer) return;
  const dx = p.g.position.x - p.px, dz = p.g.position.z - (p.pz ?? p.g.position.z), sp = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
  p.px = p.g.position.x; p.pz = p.g.position.z;
  if (p.state === 'seated') {
    const mad = p.anger >= 75;
    play(p, mad ? 'Sitting_Talking_Loop' : 'Sitting_Idle_Loop');
    setFace(p, p.mood || 'neutral');
  } else {
    if (sp > .05) {
      if (sp > 2.5) play(p, 'Jog_Fwd_Loop', Math.max(.7, Math.min(1.4, sp / 3.5)));   // 뛰어 내리는 사람
      else play(p, 'Walk_Loop', Math.max(.5, Math.min(1.5, sp / 1.4)));
      const want = Math.atan2(dx, dz);   // 가는 방향을 본다
      p.g.rotation.y += Math.atan2(Math.sin(want - p.g.rotation.y), Math.cos(want - p.g.rotation.y)) * Math.min(1, dt * 10);
    } else {
      play(p, 'Idle_Loop');
      // 멈추면 통로 쪽(+z)을 본다. 노려보는 중이면 앉아 있는 플레이어 쪽을 본다
      const want = p.glare && player.seat ? Math.atan2(player.seat.x - p.g.position.x, player.seat.z - p.g.position.z) : 0, k = Math.min(1, dt * 6);
      p.g.rotation.y += Math.atan2(Math.sin(want - p.g.rotation.y), Math.cos(want - p.g.rotation.y)) * k;
    }
    setFace(p, p.rush ? 'sigh' : p.glare ? (p.type === 'pregnant' ? 'sigh' : 'glare') : 'neutral');
  }
  p.mixer.update(dt);
}

// 평소 혼잣말: 승객마다 7~19초에 한 번, 2.8초 동안 보여준다
function idleChat(p, pr, dt) {
  if (p.chat) { if ((p.chat.t -= dt) > 0) return p.chat.text; p.chat = null; p.chatT = 7 + Math.random() * 12; return ''; }
  if ((p.chatT -= dt) > 0) return '';
  if (P.filter(q => q.chat).length >= 3) { p.chatT = 1; return ''; }
  p.chat = { text: pick(pr.idle), t: 2.8 };
  return p.chat.text;
}

// 이 승객이 지금 보여줄 단서 ('' 이면 없음). 진짜는 다음 역에 내릴 때, 가짜는 낚시일 때
function clueText(p) {
  const pool = CLUES[p.type]; if (!pool) return '';
  if (p.stops === 1) return p.clue || (p.clue = pick(pool));
  if (p.fake) return p.fakeClue || (p.fakeClue = pick(pool) + (Math.random() < DIFF.fakeTell ? '…?' : ''));
  return '';
}

// 노약자: 빈자리가 있으면 그 자리로 가서 앉는다 (아무도 탓하지 않음).
// 빈자리가 없고 플레이어가 앉아 있으면 플레이어 앞 통로에 와서 노려본다 (p.glare). 플레이어가 일어나면 p.resv 자리로 가서 앉음
function updateNeedy(p, dt, player) {
  const pos = p.g.position, step = (v, to, m) => v + Math.sign(to - v) * Math.min(Math.abs(to - v), m);
  if (p.resv) {   // 양보받은 자리로
    const s = p.resv; p.glare = false;
    pos.x = step(pos.x, s.x, 1.2 * dt); pos.z = step(pos.z, s.z * .4, 1.2 * dt);
    if (Math.abs(pos.x - s.x) < .05 && Math.abs(pos.z - s.z * .4) < .05) { p.resv = null; s.occ = null; sitP(p, s); }
    return;
  }
  if (seats.some(s => !s.occ) || !player.seat) { p.glare = false; seekSeat(p, dt, .9); return; }   // 빈자리가 있으면 그냥 거기 앉음
  p.target = null; p.spot = null;
  const side = p.seed % 2 ? .38 : -.38, tx = player.seat.x + side, tz = player.seat.z * .45;   // 내 무릎 앞 통로
  pos.x = step(pos.x, tx, .9 * dt); pos.z = step(pos.z, tz, .9 * dt);
  p.glare = Math.hypot(tx - pos.x, tz - pos.z) < .4;
}
