// 과목 프리셋. 새 과목은 여기에 항목만 추가한다 (SPEC 1장: 하드코딩 금지).

export type QuestionType = 'choice' | 'short';
/** 시험 형식: 선택과목형(고3·수능, 2027학년도까지) / 공통형(고1·2 학평, 2028학년도 수능부터) */
export type ExamFormat = 'elective' | 'common';
export type Level = 1 | 2 | 3;
export const LEVELS: Level[] = [1, 2, 3];
export const FORMAT_LABEL: Record<ExamFormat, string> = { elective: '선택과목형', common: '공통형' };
/** 배점. 국어·수학은 2·3·4, 2022 개정 통합사회·통합과학은 1.5·2·2.5 */
export type Points = number;

export interface ElectiveDef {
  id: string;
  /** PDF 머리글로 인식할 이름 (SPEC 4-1-9) */
  label: string;
}

/** 문항 번호 구간 (국어 독서·문학·선택 등). 리포트의 영역별 시간과 회차 비교에 쓴다. */
export interface AreaDef {
  label: string;
  from: number;
  to: number;
}

export interface EditionDef {
  questionCount: number;
  pointValues: Points[];
  label: string;
}

export interface SubjectDef {
  id: string;
  label: string;
  timeLimitMin: number;
  questionCount: number;
  /** 수능 교시. 첫 페이지의 "제 N 교시"로 과목을 추정한다. */
  period: number;
  /** 표시가 없을 때의 기본 배점 (SPEC 3-2-5) */
  defaultPoints: Points;
  /** 이 과목에 나오는 배점 (정답·배점 편집에서 돌아가며 고름) */
  pointValues: Points[];
  /** 만점 (배점 합 확인용) */
  fullScore: number;
  /** 문항 수·배점이 다른 판 (2015 개정 고1 통합사회·통합과학: 20문항, 2·3점). 인식 결과로 알아본다. */
  editions?: EditionDef[];
  /** 첫 페이지에서 과목을 알아볼 글자 (공백 없이). 없으면 "<과목>영역" */
  keywords?: string[];
  /** 문항 번호 → 유형 */
  questionType: (no: number) => QuestionType;
  /** 국어 지문 세트([1~3]) 단위 분석 여부 */
  hasPassageSets: boolean;
  /** 선택과목 구간. 없으면 null (2028 구조 등) */
  electiveRange: { from: number; to: number } | null;
  electives: ElectiveDef[];
  /** 영역 기본값. 시험지마다 바꿀 수 있다 (Exam.areas). 없으면 영역 지표를 만들지 않는다. */
  areas?: AreaDef[];
  /** 리포트의 '앞쪽 문항 시간 비율' 구간 (수학 1~15번) */
  frontRange?: { from: number; to: number };
  /** 회차 비교 구간: 'areas'면 영역별, 숫자면 그 문항 수씩 */
  compareGroups: 'areas' | number;
  /** 공통형(선택과목 없음)일 때 바뀌는 값 */
  common: { questionType: (no: number) => QuestionType; areas?: AreaDef[] };
  /** v1에서 쓰지 않는 과목은 false */
  enabled: boolean;
  /** 학교 기출 등: 시험 시간·문항 수·배점을 사용자가 정한다. 기준 시간은 배점 비율로 나눈다. */
  custom?: boolean;
}

export const subjects = {
  korean: {
    id: 'korean',
    label: '국어',
    timeLimitMin: 80,
    questionCount: 45,
    period: 1,
    defaultPoints: 2,
    pointValues: [2, 3, 4],
    fullScore: 100,
    questionType: () => 'choice',
    hasPassageSets: true,
    electiveRange: { from: 35, to: 45 },
    electives: [
      { id: 'speech', label: '화법과 작문' },
      { id: 'language', label: '언어와 매체' },
    ],
    // 현행 체제 기본값. 예전 체제 시험지는 시험지 상세에서 바꾼다 (docs/DECISIONS.md)
    areas: [
      { label: '독서', from: 1, to: 17 },
      { label: '문학', from: 18, to: 34 },
      { label: '선택', from: 35, to: 45 },
    ],
    compareGroups: 'areas',
    // 공통형(고1·2, 2028 수능~): 2028 수능 구조. 시험지마다 바꿀 수 있다 (docs/DECISIONS.md)
    common: {
      questionType: () => 'choice',
      areas: [
        { label: '화법과 언어', from: 1, to: 10 },
        { label: '독서와 작문', from: 11, to: 30 },
        { label: '문학', from: 31, to: 45 },
      ],
    },
    enabled: true,
  },
  math: {
    id: 'math',
    label: '수학',
    timeLimitMin: 100,
    questionCount: 30,
    period: 2,
    defaultPoints: 3,
    pointValues: [2, 3, 4],
    fullScore: 100,
    // 공통 1~15 객관식, 16~22 단답형, 선택 23~28 객관식, 29~30 단답형
    questionType: (no) => ((no >= 16 && no <= 22) || no >= 29 ? 'short' : 'choice'),
    hasPassageSets: false,
    electiveRange: { from: 23, to: 30 },
    electives: [
      { id: 'probability', label: '확률과 통계' },
      { id: 'calculus', label: '미적분' },
      { id: 'geometry', label: '기하' },
    ],
    frontRange: { from: 1, to: 15 },
    compareGroups: 5,
    // 고1·2 학평 수학: 1~21 5지선다, 22~30 단답형 (2028 수능도 우선 같다고 본다)
    common: { questionType: (no) => (no >= 22 ? 'short' : 'choice') },
    enabled: true,
  },
  // 2022 개정 통합사회·통합과학 (고1 학평 2026 6월 문제지: 25문항, [1.5점][2점][2.5점], 제4교시로 확인)
  social: inquiry('social', '통합사회', ['통합사회']),
  science: inquiry('science', '통합과학', ['통합과학']),
  // 한국사: 20문항, 2·3점, 제4교시. 문항 수는 시험지마다 인식 결과로 확인한다.
  history: {
    id: 'history',
    label: '한국사',
    timeLimitMin: 30,
    questionCount: 20,
    period: 4,
    defaultPoints: 2,
    pointValues: [2, 3],
    fullScore: 50,
    keywords: ['한국사영역'],
    questionType: () => 'choice',
    hasPassageSets: false,
    electiveRange: null,
    electives: [],
    compareGroups: 5,
    common: { questionType: () => 'choice' },
    enabled: true,
  },
  // 영어: 45문항(1~17 듣기, 18~45 읽기), 70분, 2·3점(합 100), 제3교시. 듣기 음원은 앱 밖에서 튼다 (docs/DECISIONS.md).
  english: {
    id: 'english',
    label: '영어',
    timeLimitMin: 70,
    questionCount: 45,
    period: 3,
    defaultPoints: 2,
    pointValues: [2, 3],
    fullScore: 100,
    keywords: ['영어영역'],
    questionType: () => 'choice',
    hasPassageSets: false,
    electiveRange: null,
    electives: [],
    areas: [
      { label: '듣기', from: 1, to: 17 },
      { label: '읽기', from: 18, to: 45 },
    ],
    compareGroups: 'areas',
    common: { questionType: () => 'choice' },
    enabled: true,
  },
  // 학교 기출·기타: 시험 시간·문항 수를 시험지마다 정한다 (기본 50분·25문항). 배점은 자유(3.5점 등).
  school: {
    id: 'school',
    label: '학교 기출·기타',
    timeLimitMin: 50,
    questionCount: 25,
    period: 0,
    defaultPoints: 4,
    pointValues: [3, 4, 5],
    fullScore: 100,
    keywords: [],
    questionType: () => 'choice',
    hasPassageSets: false,
    electiveRange: null,
    electives: [],
    compareGroups: 5,
    common: { questionType: () => 'choice' },
    enabled: true,
    custom: true,
  },
} satisfies Record<string, SubjectDef>;

function inquiry(id: string, label: string, keywords: string[]): SubjectDef {
  return {
    id,
    label,
    timeLimitMin: 30,
    questionCount: 25,
    period: 4,
    defaultPoints: 2,
    pointValues: [1.5, 2, 2.5],
    fullScore: 50,
    // 2025학년도 이전 고1 학평(2015 개정)은 20문항, [2점][3점]. 2023·2024 10월·12월 문제지로 확인.
    editions: [{ questionCount: 20, pointValues: [2, 3], label: '2015 개정' }],
    keywords,
    questionType: () => 'choice',
    hasPassageSets: false,
    electiveRange: null,
    electives: [],
    compareGroups: 5,
    common: { questionType: () => 'choice' },
    enabled: true,
  };
}

/** 선택과목·형식 구분이 있는 과목 (국어·수학) */
export const hasFormat = (id: string) => id === 'korean' || id === 'math';

export type SubjectId = keyof typeof subjects;

export const subjectList: SubjectDef[] = Object.values(subjects);
export const enabledSubjects = subjectList.filter((s) => s.enabled);

export function getSubject(id: string): SubjectDef | undefined {
  return (subjects as Record<string, SubjectDef>)[id];
}

/** 형식에 맞춘 과목 설정. 공통형이면 선택과목이 없고 문항 유형·영역 기본값이 바뀐다. */
export function subjectFor(id: string, format: ExamFormat = 'elective'): SubjectDef | undefined {
  const s = getSubject(id);
  if (!s || format === 'elective') return s;
  return { ...s, electiveRange: null, electives: [], questionType: s.common.questionType, areas: s.common.areas ?? s.areas };
}

/** 문항 수를 바꾼 과목 설정. 그 문항 수의 판이 있으면 배점도 그 판을 따른다. */
export function withQuestionCount(s: SubjectDef, n: number): SubjectDef {
  if (n === s.questionCount) return s;
  const ed = s.editions?.find((e) => e.questionCount === n);
  return { ...s, questionCount: n, pointValues: ed?.pointValues ?? s.pointValues, defaultPoints: ed?.pointValues[0] ?? s.defaultPoints };
}

/** 시험지 하나의 과목 설정: 형식, 그리고 시험지에 저장한 문항 수(다른 판)를 반영한다. */
export function examSubject(e: { subject: string; format?: ExamFormat; questionCount?: number }): SubjectDef | undefined {
  const s = subjectFor(e.subject, e.format);
  return s && e.questionCount ? withQuestionCount(s, e.questionCount) : s;
}

/**
 * 인식 결과가 다른 판의 완전한 시험지인가: 1~n번이 빠짐없이 n개, 배점이 모두 그 판의 값이고 합이 만점.
 * 맞으면 그 판의 문항 수. 기본 판으로 완전하거나 판단할 수 없으면 undefined.
 */
export function detectEdition(s: SubjectDef, questions: { no: number; points: number }[]): number | undefined {
  for (const ed of s.editions ?? []) {
    if (questions.length !== ed.questionCount) continue;
    const nos = new Set(questions.map((q) => q.no));
    let all = nos.size === ed.questionCount;
    for (let n = 1; all && n <= ed.questionCount; n++) all = nos.has(n);
    const sum = questions.reduce((a, q) => a + q.points, 0);
    if (all && Math.abs(sum - s.fullScore) < 1e-6 && questions.every((q) => ed.pointValues.includes(q.points))) return ed.questionCount;
  }
  return undefined;
}

export const levelLabel = (l: Level | undefined) => `고${l ?? 3}`;
