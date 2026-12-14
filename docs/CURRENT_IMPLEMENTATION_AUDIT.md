# 현재 구현 감사 (CURRENT_IMPLEMENTATION_AUDIT)

기준 문서: `SPEC.md`(원래 사양) + `docs/spec-ext/`(확장 명세 2개, 2026-12-14 사용자 결정: SPEC 확장으로 취급).
조사일: 2026-12-14. 판정은 실제 코드와 실행 결과를 근거로 했다. **구현 완료 / 부분 구현 / 미구현 / 확인 필요**.

## 1. 기술·배포 구조 (사실)

| 항목 | 내용 | 근거 |
|---|---|---|
| 스택 | Vite 8 + React 19 + TypeScript, react-router-dom 7(BrowserRouter, basename), Dexie 4(IndexedDB), pdfjs-dist, perfect-freehand, tesseract.js(지연 로드), vite-plugin-pwa, Vitest | `package.json`, `vite.config.ts` |
| 저장 | 기기 안 IndexedDB만 (서버·로그인 없음). 시험지 PDF·필기 이벤트·응시 기록 모두 기기에. JSON 백업/복원으로 기기 이동 | `src/db/db.ts`, `src/data/backup.ts` |
| 배포 | GitHub Pages 정적 호스팅, `BASE_PATH=/ttay/`, 404.html로 내부 경로 직접 접근 처리 | `.github/workflows/pages.yml` |
| 대상 기기 | iPad + Apple Pencil, Safari 홈 화면 PWA | `CLAUDE.md`, `SPEC.md` |
| 테스트 | Vitest 89개 (엔진·타임라인·등급·인식·EBSi 주소 규칙·가져오기 목록·정답표·판 구분) + scratchpad의 Playwright e2e 스크립트(저장소 밖) | `src/**/*.test.ts` |

## 2. 화면(라우트) 목록

| 경로 | 화면 | 실제 동작 | 근거 |
|---|---|---|---|
| `/` | 홈: 시험지 카드(학년·과목·최근 점수·시간·응시 중), [EBSi 기출 찾기], [내 PDF 가져오기], 기록, 설정, 필기 테스트 | 동작 | `src/routes/Home.tsx` |
| `/ebsi` | EBSi 기출 찾기 + 빠른 가져오기(북마크로 보낸 목록 붙여넣기 → 여러 개 자동 등록·정답) | 동작 (e2e: 저장한 실제 EBSi 화면에서 18개 → 4개 가져오기) | `src/features/ebsi/EbsiPage.tsx`, `ImportPanel.tsx`, `importer.ts` |
| `/view?src=` | EBSi 원문 PDF 앱 안 보기 (저장 안 함) | 동작 (e2e: 실제 공개 PDF 6쪽 렌더) | `src/features/ebsi/DocViewer.tsx` |
| `/exams/new` | 시험지 등록: PDF → 과목·학년·형식·제목·선택과목 → 문항 자동 인식(텍스트→OCR) → 영역 확인 → 정답·배점. `?src=`로 EBSi 링크 등록 | 동작 | `src/routes/Register.tsx`, `src/register/prepare.ts` |
| `/exams/:id` | 시험지 상세: 응시, 출처(EBSi 문제지·정답·해설 링크), 학년, 등급컷, 영역, 응시 목록 | 동작 | `src/routes/ExamDetail.tsx` |
| `/exams/:id/regions`, `/answers` | 문항 영역 편집 / 정답·배점 편집 | 동작 | `src/routes/ExamEdit.tsx` |
| `/take/:id` | 응시: 시작 전 가림 → 카운트다운 → 타이머·OMR·Pencil 필기·자동 저장·이어서 풀기·시간 종료 | 동작 (iPad 확인 대기 항목 있음) | `src/routes/Take.tsx`, `src/take/*` |
| `/report/:id` | 리포트: 점수·예상 등급·문항별 시간·지문 세트·타임라인·점검 지표·리플레이·회차 비교 | 동작 | `src/routes/Report.tsx`, `src/report/*`, `src/engine/*` |
| `/records` | 기록 목록(과목·학년 필터, 삭제) | 동작 | `src/routes/Records.tsx` |
| `/settings` | 기준 시간, 백업·복원, 저장 공간, 전체 삭제, 버전, 최신 버전 새로고침 | 동작 | `src/routes/Settings.tsx` |
| `/take/sandbox` | 필기 테스트(Pencil 진단) | 동작 | `src/routes/Sandbox.tsx` |

## 3. 확장 명세 요구사항 대조

### C. EBSi 기출 검색 (최우선)

| 요구사항 | 상태 | 근거 | 확인 방법 | 남은 작업 |
|---|---|---|---|---|
| 업로드 없이 EBSi 검색 시작 | 구현 완료 | `/ebsi`, 홈 첫 버튼 | e2e | iPad 확인 |
| 공식 API 사용 | 해당 없음 | 공개 API 문서 확인되지 않음 | 2026-12-14 조사(아래 4장) | — |
| 앱 안 검색 결과 목록(자동 조회) | **미구현(정책상 하지 않음)** | 목록은 `previousPaperListAjax.ajax`로만 내려오고 robots.txt가 `*.ajax$` 금지 | robots.txt, 검색 페이지 HTML | EBSi 허락이 있으면 재검토 |
| 학년·연도·월·과목·자료 종류 필터 | 부분 구현 | 학년은 앱에서, 나머지는 EBSi 화면에서 (EBSi 페이지가 주소 파라미터를 받지 않음) | `?year=` 등을 넣어도 기본값 그대로임을 확인 | — |
| 여러 시험지 한 번에 가져오기 | 구현 완료 | 북마크 [기출타임으로 보내기]가 로그인한 사용자가 보고 있는 화면의 다운로드 주소만 모음(서버 요청 없음) → 앱에 붙여넣기 → 체크 목록 → 차례로 받기·인식·정답표 읽기·저장 | 단위 테스트 + e2e(저장한 실제 EBSi 화면) | iPad Safari에서 북마크 설치·EBSi 검색 결과 화면 확인 |
| 문제지·정답·해설 구분 | 구현 완료 | 링크 붙여넣기 시 종류 선택(주소로 짐작), 시험지에 정답·해설 링크 연결 | e2e | — |
| 원문 앱 안에서 열기 / 막히면 새 탭 | 구현 완료 | PDF는 CORS `*` → 앱이 받아 pdf.js로 표시. 실패 시 새 탭·검색 페이지 버튼 | e2e (실제 PDF, 404 링크) | iPad Safari에서 확인 |
| 검색 페이지 앱 안 표시(iframe) | 불가 | CSP `frame-ancestors`가 ebs·ebsi 도메인만 허용 → 새 탭 | 응답 헤더 | — |
| 실패·접근 제한·만료 구분 안내 | 구현 완료 | `fetchErrorText`: 오프라인 / 서버 거부·무응답 / 404 만료 / PDF 아님 / 잘못된 주소 | 단위 테스트 + e2e(404) | — |
| 마지막 검색 조건 유지 | 구현 완료 (학년) | localStorage `ebsiLastLevel` | — | — |
| 열람 기록 | 부분 구현 | 등록한 시험지에 출처(원문 URL·받은 날) 저장, `/ebsi`에 목록. 단순 열람(`/view`)은 기록 안 함 | `Exam.source` | 필요하면 열람 기록 추가 |
| 로그인·비밀번호 수집 안 함 | 구현 완료 | 쿠키 없이 요청(`credentials: 'omit'`) | 코드 | — |
| 재배포 안 함 | 구현 완료 | PDF는 사용자 기기 IndexedDB에만. 저장소·서버에 올리지 않음 | 코드 | — |
| EBSi 이용약관 확인 | **확인 필요** | 약관은 sso.ebs.co.kr에 있어 이번 조사 환경에서 열지 못함 | — | 사용자가 약관 확인 |

### 기존 시험 풀이 기능 (재사용 기반)

| 요구사항 | 상태 | 근거 |
|---|---|---|
| 실제 시험처럼 풀기(타이머·OMR·미응답·자동 저장) | 구현 완료 | `src/routes/Take.tsx`, `src/take/OmrPanel.tsx` |
| 문항별 풀이 시간 | 구현 완료 (필기 위치로 자동 추정) | `src/engine/assign.ts`, `timeline.ts` |
| 필기(펜 색·굵기·지우개·되돌리기) 저장·재생 | 구현 완료 | `src/pdf/PdfInkViewer.tsx`, `src/report/Replay.tsx` |
| 채점·예상 등급 | 구현 완료 (사용자 입력 정답·등급컷) | `src/engine/grade.ts` |
| 문항별 '다시 보기/헷갈림' 표시 | 구현 완료 (Phase 2) | `src/take/OmrPanel.tsx`, `src/take/session.ts` `marksOf`, `src/routes/Report.tsx` |
| 문항 목록에서 이동 | 구현 완료 (Phase 2): OMR 번호 탭 → 그 문항으로 스크롤 | `src/routes/Take.tsx` `onJump` |
| 해설 표시 | 부분 구현 | 해설 PDF 링크를 리포트에서 열기. 문항별 해설 텍스트는 없음 |

### B. 통합사회·통합과학·한국사 N제 — 미구현

| 요구사항 | 상태 | 비고 |
|---|---|---|
| 세 과목 구분 | 부분 구현 (Phase 2) | 통합사회·통합과학·한국사 시험지 등록·응시·리포트 가능 (`src/config/subjects.ts`). 단원 카드·세트는 Phase 3 |
| 단원 카드·문항 수 | 미구현 | 문항 데이터 없음. 사용자 결정: 내 PDF에서 문항을 잘라 '내 문항은행'에 넣는다 |
| 10문항 세트, 답·필기·시간, 채점·해설·개념, 다시 풀기 | 미구현 | Phase 3 |

### A. 2028 수능형 재구성 — 미구현

| 요구사항 | 상태 | 비고 |
|---|---|---|
| 공통형 시험지 구분 | 구현 완료 | 형식 `common` (2028~·고1·2). 국어 영역 기본값 2028 구조(1–10 화법과 언어 / 11–30 독서와 작문 / 31–45 문학) — 사용자 결정 |
| 수학 22~30 단답 | 구현 완료 (공통형 1–21 객관식, 22–30 단답 기본값) | `subjects.ts` |
| 원본 문항 출처·새 번호·이동/대체/자체 제작 | 미구현 | Phase 4 |

## 4. EBSi 조사 기록 (2026-12-14)

- `cloud.ebsi.co.kr/robots.txt`: `Allow: /`, 단 `Disallow: /*.ajax$`, `/*TotalSearch*` 등.
- 기출 검색 페이지 `previousPaperList.ebs?targetCd=D100|D200|D300`(고1·2·3): 200, `Content-Security-Policy: frame-ancestors *.ebs.co.kr *.ebsi.co.kr` → iframe 불가.
  목록은 페이지 안 스크립트가 `previousPaperListAjax.ajax`를 불러 채움(robots 금지 경로) → 앱에서 호출하지 않음.
  주소에 `year=`·`month=`를 넣어도 선택이 바뀌지 않음.
- 원문 PDF `wdown.ebsi.co.kr/…pdf`: 200, `Content-Type: application/pdf`, `Access-Control-Allow-Origin: *` → 사용자가 고른 링크 하나를 앱이 직접 받을 수 있음.
- 조사 요청은 사람이 한 번씩 연 정도(페이지 몇 번, PDF 한 개)로 제한했다.

## 5. 회귀 기준

- `npm test` 통과, `npm run build` 통과.
- e2e(Playwright, 저장소 밖 스크립트): 등록→응시→리포트, 백업→복원, EBSi 링크→보기/등록, 404 링크 안내.
- iPad 확인 체크리스트는 단계마다 사용자에게 전달.
