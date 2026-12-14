// SPEC 5장 데이터 모델
import type { AreaDef, Points, QuestionType, SubjectId } from '../config/subjects';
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

export type SessionEvent = InkEvent | ViewportEvent | OmrEvent | VisibilityEvent;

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
  analysis?: { engineVersion: number; [k: string]: unknown };
}

export interface ReferenceTimes {
  /** 과목별 배점 → 분 */
  perPoints: Record<string, Partial<Record<Points, number>>>;
  /** 국어 지문 세트당 읽기 시간(분) */
  passageReadMin: number;
}

export interface SettingRow {
  key: string;
  value: unknown;
}
