// SPEC 5장 데이터 모델
import type { AreaDef, ExamFormat, Level, Points, QuestionType, SubjectId } from '../config/subjects';
import type { InkEvent } from '../ink/types';

/** 0~1로 정규화한 페이지 좌표 */
export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Question {
  no: number;
  page: number;
  rects: NormRect[];
  points: Points;
  type: QuestionType;
  setId?: string;
}

export interface PassageSet {
  id: string;
  from: number;
  to: number;
  rects: (NormRect & { page: number })[];
}

export interface Exam {
  id: string;
  subject: SubjectId;
  title: string;
  elective?: string;
  createdAt: number;
  pdf: Blob;
  pageCount: number;
  /** 응시 화면에 보여줄 원본 페이지 인덱스 (선택하지 않은 선택과목 페이지 제외). docs/DECISIONS.md */
  pages: number[];
  timeLimitMin: number;
  questions: Question[];
  sets: PassageSet[];
  /** 단답형도 숫자 */
  answerKey?: Record<number, number>;
  detection: { method: 'text' | 'ocr' | 'manual'; missing: number[] };
  /** 영역(국어 독서·문학 등) 범위. 없으면 과목 기본값 */
  areas?: AreaDef[];
  /** 학년. 없으면 고3 (예전 기록) */
  level?: Level;
  /** 형식. 없으면 선택과목형 (예전 기록) */
  format?: ExamFormat;
  /** 이 시험지의 문항 수. 없으면 과목 기본값 (2015 개정 고1 통합사회·통합과학은 20). docs/DECISIONS.md */
  questionCount?: number;
  /** 등급컷 (사용자가 입력). 1~8등급 각각의 원점수 하한과 그 점수의 표준점수·백분위 */
  gradeCuts?: GradeCut[];
  /** 자료 출처 (EBSi 원문 링크 등). 없으면 직접 가져온 PDF */
  source?: ExamSource;
}

/** 시험지 출처. PDF 자체는 기기에만 저장하고, 원문 위치를 함께 남긴다. */
export interface ExamSource {
  provider: 'EBSI' | 'USER_IMPORT';
  /** 문제지 원문 PDF 주소 */
  questionUrl?: string;
  answerUrl?: string;
  commentaryUrl?: string;
  /** 앱이 원문을 받은 때 */
  fetchedAt?: number;
}

export interface GradeCut {
  grade: number;
  raw: number;
  std?: number;
  pct?: number;
}

export interface ViewportEvent {
  type: 'viewport';
  t: number;
  page: number;
  y0: number;
  y1: number;
}
export interface OmrEvent {
  type: 'omr';
  t: number;
  no: number;
  value: number | null;
}
export interface VisibilityEvent {
  type: 'visibility';
  t: number;
  state: 'hidden' | 'visible';
}

/** 문항 표시: 다시 보기 / 헷갈림. null이면 표시 해제 */
export type QuestionMark = 'review' | 'unsure';
export interface MarkEvent {
  type: 'mark';
  t: number;
  no: number;
  mark: QuestionMark | null;
}

export type SessionEvent = InkEvent | ViewportEvent | OmrEvent | VisibilityEvent | MarkEvent;

export interface Session {
  id: string;
  examId: string;
  /** 시작(카운트다운 끝) 벽시계 시각. 이벤트 t=0 */
  startedAt: number;
  /** 끝난 벽시계 시각. 없으면 응시 중(이어서 풀기 가능) */
  endedAt?: number;
  /** 끝난 시점의 t(ms) = 총 응시 시간 */
  durationMs?: number;
  /** 마지막 자동 저장 시점의 t. 앱이 갑자기 꺼졌을 때 그 뒤를 백그라운드로 본다 */
  aliveT?: number;
  /** 제한시간 알림에서 [계속 풀기]를 고른 시각 t */
  continuedAt?: number;
  /** 다른 응시를 새로 시작해서 중간에 끝낸 기록 */
  abandoned?: boolean;
  timeLimitMs: number;
  overtimeMs: number;
  /** 원본 이벤트 로그. 절대 수정하지 않는다. */
  events: SessionEvent[];
  finalAnswers: Record<number, number | null>;
  /** 캐시. 엔진 버전이 바뀌면 다시 계산 (5단계에서 정의) */
  analysis?: import('../engine/analyze').AnalysisCache;
}

export interface ReferenceTimes {
  /** 과목별 배점 → 분 */
  perPoints: Record<string, Record<number, number>>;
  /** 국어 지문 세트당 읽기 시간(분) */
  passageReadMin: number;
}

export interface SettingRow {
  key: string;
  value: unknown;
}
