# 구현 계획 (IMPLEMENTATION_PLAN)

원칙: 기존 앱(개인용, 기기 저장, 서버 없음)을 유지하고 가장 작은 변경으로 확장 명세(`docs/spec-ext/`)를 붙인다. 단계마다 멈추고 iPad 확인.

## 사용자 결정 (2026-12-14)

1. 확장 명세는 SPEC의 확장. 개인용·기기 저장 유지 (로그인·여러 사용자·관리자 없음).
2. N제·2028 재구성의 문항은 **내가 등록한 PDF에서 잘라 쓰는 '내 문항은행'**. 서버 DB 없음, 재배포 없음.
3. EBSi는 **공식 검색 페이지 연결 + 원문 PDF 링크로 앱 안 열기**. 서버 추가 안 함.
4. 이번에는 Phase 0 + 1까지.

## Phase 0 — 감사 ✅

`docs/CURRENT_IMPLEMENTATION_AUDIT.md`

## Phase 1 — EBSi 기출 찾기 ✅ (iPad 확인 대기)

| 파일 | 변경 |
|---|---|
| `src/features/ebsi/ebsi.ts` (+test) | 학년별 검색 주소, 원문 PDF 주소 검증(https·wdown.ebsi.co.kr·.pdf), 주소로 시행일·학년·자료 종류 짐작, PDF 받기(진행률, %PDF 확인), 오류 종류별 안내 |
| `src/features/ebsi/EbsiPage.tsx` | `/ebsi`: 학년 → EBSi 검색 새 탭, 링크 붙여넣기 → 문제지면 [시험지로 등록하고 풀기], 정답·해설이면 [앱에서 보기]·기존 시험지에 연결, EBSi에서 가져온 시험지 목록 |
| `src/features/ebsi/DocViewer.tsx` | `/view?src=`: 원문 PDF 읽기 전용 보기(저장 안 함), 실패 시 새 탭·검색 페이지 |
| `src/db/types.ts` | `Exam.source?: ExamSource` (provider, 문제지·정답·해설 URL, 받은 때). 기존 데이터·백업과 호환(선택 필드) |
| `src/routes/Register.tsx` | `?src=` EBSi 링크로 PDF 받아 기존 등록 흐름 그대로, 출처 저장 |
| `src/routes/ExamDetail.tsx` | 출처 섹션: 문제지·정답·해설 링크 보기/새 탭/추가/지우기 |
| `src/routes/Report.tsx` | 응시가 끝난 뒤 EBSi 정답·해설 원문 버튼 |
| `src/routes/Home.tsx`, `src/App.tsx` | 홈 첫 버튼 [EBSi 기출 찾기], 라우트 2개 |

## Phase 2 — 공통 풀이 보강 ✅ (iPad 확인 대기)

| 파일 | 변경 |
|---|---|
| `src/config/subjects.ts` | 국어 공통형 영역 2028 구조. 통합사회·통합과학·한국사 추가(`pointValues`, `keywords`, `hasFormat`). 배점 타입을 숫자로 |
| `src/engine/detectRegions.ts` (+test, 가린 픽스처) | `[1.5점]`·`[2.5점]` 읽기, 지도·표가 많은 단의 문항 번호 인식 |
| `src/register/prepare.ts` (+test) | 4교시 과목은 과목 이름으로 추정, "YYYY학년도 M월 고N 학평" 제목 |
| `src/components/AnswerPointsEditor.tsx`, `src/routes/Settings.tsx`, `src/db/db.ts` | 과목별 배점 목록, 기준 시간 기본값(새 과목은 저장된 설정에 자동 추가) |
| `src/routes/Register.tsx`, `ExamDetail.tsx` | 국어·수학만 형식 선택 |
| `src/db/types.ts`, `src/take/session.ts` (+test), `src/take/OmrPanel.tsx`, `src/routes/Take.tsx`, `src/pdf/PdfInkViewer.tsx` | 문항 표시(다시 보기/헷갈림) 이벤트·복원, 문항 번호 탭 → 그 문항으로 이동 |
| `src/routes/Report.tsx` | 표시한 문항 목록, 표에 표시 열 |

## 빠른 가져오기 ✅ (iPad 확인 대기)

"시험지 불러오기가 너무 귀찮다" → 링크 하나씩 붙여넣기·등록 확인 단계를 없앤다.

| 파일 | 변경 |
|---|---|
| `src/features/ebsi/bookmarklet.ts` | 북마크 [기출타임으로 보내기]: 로그인한 EBSi 화면의 다운로드 버튼에서 원문 주소·글자를 모아 복사(또는 같은 브라우저면 앱으로 바로 열기). 로그인이 아니면 멈춤 |
| `src/features/ebsi/catalog.ts` (+test) | 붙여넣은 내용(북마크 JSON·주소 여러 줄·`fncDownFile` 경로)에서 파일 추출, 과목·자료 종류·회차로 묶기 |
| `src/features/ebsi/answers.ts` (+test) | 정답·해설 PDF 앞 2쪽의 정답표 읽기 (1~N번이 다 읽혀야 넣음) |
| `src/features/ebsi/importer.ts`, `ImportPanel.tsx`, `EbsiPage.tsx` | 체크 목록 → 차례로 받기·인식·정답·저장, 줄마다 결과(빠진 번호·정답 수·배점 합)와 [응시]·[상세]·[영역 확인]. 이미 가져온 것은 건너뜀 |
| `src/routes/ExamDetail.tsx` | [정답·해설 PDF에서 정답 읽기] |
| `src/routes/Settings.tsx` | 고3·수능(~2027) 국어·수학 선택과목 기억 |
| `src/engine/detectRegions.ts` (+가린 픽스처 3개) | 머리말 바로 아래 문항 번호 누락 수정 (2025 10월 고1 통합사회 16→25, 한국사 14→20) |
| `src/config/subjects.ts` (+test), `src/db/types.ts` | 2015 개정 고1 통합사회·과학 20문항 판(`Exam.questionCount`), `examSubject()` |
| `src/pwa/update.ts` | 첫 설치 때 자동 새로고침 안 함 |

## Phase 3 — 탐구·한국사 N제 (내 문항은행)

- 새 테이블 `items`(문항 이미지 영역 = 원본 시험지 id + 페이지 + 사각형, 원본 번호, 과목, 단원 태그(여러 개), 정답, 해설 링크/메모, 검수 상태). 원본 시험지·응시 기록은 건드리지 않음.
- 등록한 시험지의 자동 인식 영역을 그대로 문항으로 가져오기 + 단원 태그 입력.
- 단원 체계(2022 개정 대·중·소단원) 데이터는 사용자 확인 후 넣는다 — 근거 없는 단원표를 만들지 않음.
- 세트: 단원 선택 → 실제 문항 수 표시 → 최대 10문항 → 문항 카드 풀이(필기·답·표시·시간) → 채점 → 결과·다시 풀기 목록.

## Phase 4 — 2028 수능형 재구성

- `assemblies` + `assemblyItems`(새 번호·영역, 원본 문항 id, MOVED/REPLACED/AUTHORED, 교체 사유, 편집 이력). 원본과 분리.
- 범위 적합성은 사용자가 태그로 검수한 문항만 자동 포함.
- 풀이는 기존 응시 화면·엔진을 재사용(문항 이미지를 이어 붙인 가상 시험지).

## 확인 필요

- EBSi 이용약관(sso.ebs.co.kr) 확인.
- 한국사 20문항·2·3점(합 50)과 통합과학 25문항·1.5·2·2.5점은 2023~2025 고1 학평 문제지로 확인. 시간 30분은 미확인.
- 북마크는 EBSi 사전준비(응시하기) 화면 구조로만 확인. 기출문제 검색 결과 화면에서는 iPad에서 확인 필요.
- N제 단원표: 2022 개정 통합사회1·2, 통합과학1·2 대단원. 한국사는 전범위(사용자 결정). 단원명은 Phase 3에서 넣고 사용자 확인.
