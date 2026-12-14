// 과목 프리셋. 새 과목은 여기에 항목만 추가한다 (SPEC 1장: 하드코딩 금지).

export type QuestionType = 'choice' | 'short';
export type Points = 2 | 3 | 4;

export interface ElectiveDef {
  id: string;
  /** PDF 머리글로 인식할 이름 (SPEC 4-1-9) */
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
  /** 문항 번호 → 유형 */
  questionType: (no: number) => QuestionType;
  /** 국어 지문 세트([1~3]) 단위 분석 여부 */
  hasPassageSets: boolean;
  /** 선택과목 구간. 없으면 null (2028 구조 등) */
  electiveRange: { from: number; to: number } | null;
  electives: ElectiveDef[];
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
    enabled: true,
  },
} satisfies Record<string, SubjectDef>;

export type SubjectId = keyof typeof subjects;

export const subjectList: SubjectDef[] = Object.values(subjects);
export const enabledSubjects = subjectList.filter((s) => s.enabled);

export function getSubject(id: string): SubjectDef | undefined {
  return (subjects as Record<string, SubjectDef>)[id];
}
