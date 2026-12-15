import { describe, expect, it } from 'vitest';
import { describeFile, extractFiles, groupFiles, groupTitle, isElectiveEra } from './catalog';
import { parseAnswerTable } from './answers';
import type { PageText } from '../../engine/text';

const B = 'https://wdown.ebsi.co.kr/W61001/01exam';

describe('EBSi 파일 이름', () => {
  it('과목·자료 종류·회차', () => {
    expect(describeFile(`${B}/20251014/go1/kor_mun_21W84RL8.pdf`)).toMatchObject({ date: '2025-10-14', level: 1, subject: 'korean', docType: 'question' });
    expect(describeFile(`${B}/20251014/go1/s_his_1_mun_V1ZZ738N.pdf`)).toMatchObject({ code: 's_his', subject: 'history', docType: 'question' });
    expect(describeFile(`${B}/20251014/go1/s_soc_mun_B2LWS32Q_1.pdf`)).toMatchObject({ subject: 'social' });
    expect(describeFile(`${B}/20251014/go1/g_sci_mun_E55AW383.pdf`)).toMatchObject({ subject: 'science' });
    expect(describeFile(`${B}/20251014/go1/eng_1_mun_DUBNHSWI.pdf`)).toMatchObject({ subject: 'english', subjectLabel: '영어', docType: 'question' });
    expect(describeFile(`${B}/20260604/go3/his_mun_AB12.pdf`)).toMatchObject({ subject: 'history', level: 3 });
    expect(describeFile(`${B}/20260604/go2/zz_mun_AB12.pdf`, '문제', '한국사 영역')).toMatchObject({ subject: 'history', docType: 'question' });
    expect(describeFile(`${B}/20260604/go2/zz_mun_AB12.pdf`)).toMatchObject({ subject: null });
    expect(describeFile(`${B}/20260604/go3/soc_cul_mun_AB12.pdf`)).toMatchObject({ subject: null });
    expect(describeFile(`${B}/20260902/go1/s_soc_hsj_46P6VE5C.pdf`)).toMatchObject({ subject: 'social', docType: 'commentary' });
    expect(describeFile(`${B}/20260902/go1/s_soc_xyz.pdf`, '정답')).toMatchObject({ docType: 'answer' });
  });
  it('붙여넣은 글·EBSi 화면 경로·북마크 묶음에서 링크 찾기', () => {
    const text = `아무 글 ${B}/20251014/go1/kor_mun_A.pdf 그리고 onclick="fncDownFile('/20251014/go1/math_mun_B.pdf')" 또 ${B}/20251014/go1/kor_mun_A.pdf`;
    expect(extractFiles(text).map((f) => f.code)).toEqual(['kor', 'math']);
    const bundle = JSON.stringify({ v: 1, items: [{ u: `${B}/20260604/go1/s_soc_mun_C.pdf`, t: '통합사회 문제' }, { u: 'https://evil.example/x.pdf' }] });
    expect(extractFiles(`기출타임 ${bundle}`)).toHaveLength(1);
  });
  it('회차·과목으로 묶기', () => {
    const g = groupFiles(extractFiles(`${B}/20260902/go1/s_soc_hsj_X.pdf ${B}/20260902/go1/s_soc_mun_Y.pdf ${B}/20260902/go1/kor_mun_Z.pdf ${B}/20250902/go1/kor_mun_W.pdf`));
    expect(g.map((x) => [x.date, x.subjectLabel, !!x.question, x.extras.length])).toEqual([
      ['2026-09-02', '국어', true, 0],
      ['2026-09-02', '통합사회', true, 1],
      ['2025-09-02', '국어', true, 0],
    ]);
    expect(groupTitle(g[0])).toBe('2026 9월 고1');
  });
  it('고3은 학년도 2027까지 선택과목형', () => {
    expect(isElectiveEra({ date: '2026-06-04', level: 3 })).toBe(true);
    expect(isElectiveEra({ date: '2027-06-04', level: 3 })).toBe(false);
    expect(isElectiveEra({ date: '2026-06-04', level: 1 })).toBe(false);
  });
});

// 정답표: 가짜 답으로 만든 페이지. 오른쪽 단의 해설 글이 같은 줄에 섞여 있다.
const row = (y: number, cells: string[], noise = '9. [출제의도] 가가 가가 1 ② 가가') => [
  ...cells.map((str, i) => ({ str, x: 0.02 + i * 0.022, y, w: 0.015, h: 0.01 })),
  { str: noise, x: 0.6, y, w: 0.3, h: 0.01 },
];
const page = (rows: ReturnType<typeof row>[]): PageText => ({ page: 0, aspect: 1.41, items: rows.flat() });

describe('정답표 읽기', () => {
  it('5지선다 25문항', () => {
    const p = page([
      row(0.05, ['정답 및 해설']),
      row(0.1, ['통합사회 정답']),
      ...[0, 1, 2, 3, 4].map((r) => row(0.12 + r * 0.02, [0, 1, 2, 3, 4].flatMap((c) => [String(r * 5 + c + 1), '①②③④⑤'[(r + c) % 5]]))),
    ]);
    const a = parseAnswerTable([p], { from: 1, to: 25, typeOf: () => 'choice' })!;
    expect(Object.keys(a)).toHaveLength(25);
    expect([a[1], a[2], a[6], a[25]]).toEqual([1, 2, 2, 4]);
  });
  it('수학: 단답형 숫자, 선택과목 표는 제목 뒤에서', () => {
    const cells = (from: number, to: number, v: (n: number) => string) => Array.from({ length: to - from + 1 }, (_, i) => [String(from + i), v(from + i)]).flat();
    const typeOf = (n: number) => ((n >= 16 && n <= 22) || n >= 29 ? 'short' : 'choice') as 'short' | 'choice';
    const p = page([
      row(0.1, ['수학 정답']),
      row(0.12, cells(1, 11, (n) => '①②③④⑤'[n % 5])),
      row(0.14, cells(12, 22, (n) => (n >= 16 ? String(n * 3) : '③'))),
      row(0.16, ['확률과 통계']),
      row(0.18, cells(23, 30, (n) => (n >= 29 ? '7' : '②'))),
      row(0.2, ['미적분']),
      row(0.22, cells(23, 30, (n) => (n >= 29 ? '99' : '⑤'))),
    ]);
    const a = parseAnswerTable([p], { from: 1, to: 22, typeOf, elective: { label: '미적분', from: 23, to: 30 } })!;
    expect([a[1], a[16], a[22], a[23], a[30]]).toEqual([2, 48, 66, 5, 99]);
  });
  it('표가 없거나 끊기면 null', () => {
    expect(parseAnswerTable([page([row(0.1, ['정답', '1', '②', '2', '③'])])], { from: 1, to: 25, typeOf: () => 'choice' })).toBeNull();
  });
});
