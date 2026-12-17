# 지하철 자리 눈치게임

Three.js r128로 만든 1인칭 3D 브라우저 게임. 출근길 2호선(신림 → 강남)에서
승객의 단서(가방 챙기기, 폰 넣기 등)를 보고 누가 내릴지 추리해서 빈자리에 앉는다.
너무 오래 쳐다보면 승객이 화낸다 (째릿 → 한숨 → "저기요…" → 폭발 = 게임 오버).
경쟁자 아줌마가 빈자리를 노리고, 할머니께 양보하면 보너스.

3일짜리 프로젝트라서 새 기능보다 지금 있는 걸 잘 돌아가게 하는 게 우선이다.

## 파일 구조와 담당
- `world.js` : 지하철 칸, 조명, 문, 열차 흔들림, 소리
- `passengers.js` : 승객 생성, 3D 모델, 애니메이션, 단서, 화내기
- `game.js` : 진행(역, 점수, 게이지), 입력, UI, 시작/결과 화면
- `assets/models/` : 3D 모델 (glb)

담당자가 아닌 파일을 고쳐야 하면 먼저 사용자에게 물어볼 것.

## 3D 모델
- `assets/models/UAL1_Standard.glb` : Quaternius 마네킹, 키 약 1.83m, CC0
- 재질 `M_Main`(몸), `M_Joints`(관절)
- 동작: `Sitting_Idle_Loop`, `Sitting_Enter`, `Sitting_Exit`, `Walk_Loop`,
  `Idle_Loop`, `Sitting_Talking_Loop`, `Idle_Talking_Loop`
- 쳐다보기 판정에 승객의 `head`를 쓰므로 지우지 말 것

## 실행
VS Code Live Server로 `index.html`을 연다. (파일 직접 열기는 glb가 안 불러와짐)

## 작업 규칙
1. 작업 전에 `main`을 최신으로 pull 받는다
2. GitHub 이슈를 하나 만든다
3. 이슈 번호로 브랜치를 판다: `feat/이슈번호-짧은설명` (예: `feat/12-3d-passengers`)
   버그는 `fix/이슈번호-설명`
4. 커밋 메시지: `feat: 승객 3D 모델 적용 (#12)`
5. PR을 올리고 본문에 `Closes #12`를 쓴다
6. 팀원 한 명이 확인하면 main에 머지한다
7. main에 직접 push하지 않는다
