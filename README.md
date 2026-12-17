# 지하철 자리 눈치게임 🚇

출근길 2호선 신림 → 강남. 내릴 사람을 눈치로 맞혀서 자리를 차지하는 1인칭 3D 웹 게임.

## 실행
`index.html`을 VS Code의 **Live Server**로 열면 돼요. (파일을 그냥 더블클릭하면 모델 불러오기가 안 될 수 있어요)

## 파일 구조
| 파일 | 담당 | 내용 |
|---|---|---|
| `world.js` | ① 월드·연출 | 지하철 칸, 문, 창밖, 흔들림, 카메라, 말풍선 그리기 |
| `passengers.js` | ② 승객 AI | 승객 종류, 내릴 역, 단서, 낚시, 화내는 단계, 아줌마·할머니 |
| `game.js` | ③ 시스템·UI | 역 진행, 조작, 점수, 눈치 게이지, 시작·결과 화면, 기록 |
| `style.css` | ③ | 화면 UI 스타일 |
| `assets/models/` | ① ② | 3D 모델 (.glb) |
| `assets/sounds/` | ① | 안내 방송, 문 소리 |

스크립트는 `world.js → passengers.js → game.js` 순서로 불러와요. 앞 파일의 변수와 함수를 뒤 파일에서 그대로 쓸 수 있어요.

## 같이 쓰는 데이터 (이름 바꾸기 전에 꼭 말하기!)
- `player` : `{ x, yaw, seat }`
- `P` : 승객 배열 / 승객 하나는 `{ type, state, stops, anger, seat, fake }`
- `seats` : 좌석 배열 `{ x, z, occ }`
- `phase` : `'move' | 'brake' | 'stop'`, `st` : 현재 역 번호

## 작업 규칙
1. 이슈를 하나 골라서 내 이름으로 할당
2. `main`에서 브랜치 만들기: `git checkout -b feat/이슈번호-짧은설명`
3. 작업하고 커밋 → `git push -u origin 브랜치이름`
4. GitHub에서 PR 만들기, 본문에 `Closes #이슈번호`
5. 한 명 이상 확인하고 merge
6. 작업 시작 전에는 항상 `git pull origin main`

다른 사람 파일을 고쳐야 하면 PR에 꼭 적어주세요.
