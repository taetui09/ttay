// 과목 프리셋. 새 과목은 여기에 항목만 추가한다 (SPEC 1장: 하드코딩 금지).

export type QuestionType = 'choice' | 'short';
/** 시험 형식: 선택과목형(고3·수능, 2027학년도까지) / 공통형(고1·2 학평, 2028학년도 수능부터) */
export type ExamFormat = 'elective' | 'common';
export type Level = 1 | 2 | 3;
export const LEVELS: Level[] = [1, 2, 3];
export const FORMAT_LABEL: Record<ExamFormat, string> = { elective: '선택과목형', common: '공통형' };
export type Points = 2 | 3 | 4;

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

export interface SubjectDef {
  id: string;
  label: string;
  timeLimitMin: number;
  questionCount: number;
  /** 수능 교시. 첫 페이지의 "제 N 교시"로 과목을 추정한다. */
  period: number;
  /** 표시가 없을 때의 기본 배점 (SPEC 3-2-5) */
  defaultPoints: Points;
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
}

export const subjects = {
  korean: {
    id: 'korean',
    label: '국어',
    timeLimitMin: 80,
    questionCount: 45,
    period: 1,
    defaultPoints: 2,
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
    // 고1·2 학평 국어: 화법·작문, 문법, 독서·문학(섞여 나옴). 시험지마다 바꿀 수 있다.
    common: {
      questionType: () => 'choice',
      areas: [
        { label: '화법·작문', from: 1, to: 10 },
        { label: '문법', from: 11, to: 15 },
        { label: '독서·문학', from: 16, to: 45 },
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
} satisfies Record<string, SubjectDef>;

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

export const levelLabel = (l: Level | undefined) => `고${l ?? 3}`;
