// SPEC 3-2-4, 3-2-5: 정답(선택)과 배점. 5지선다는 문자열로 붙여넣고, 단답형은 번호별로 입력.
// 배점은 칸을 탭하면 과목의 배점 목록(2→3→4, 탐구 1.5→2→2.5)을 돌아가며 바뀐다.
import { useState } from 'react';
import type { Question } from '../db/types';
import type { Points } from '../config/subjects';

interface Props {
  questions: Question[];
  answerKey: Record<number, number>;
  onChange: (questions: Question[], answerKey: Record<number, number>) => void;
  /** 과목의 배점 목록 (기본 2·3·4) */
  pointValues?: Points[];
  /** 학교 기출 등: 배점을 숫자로 직접 넣는다 (3.5점 등) */
  freePoints?: boolean;
}

const nextPoints = (p: Points, values: Points[]): Points => values[(values.indexOf(p) + 1) % values.length] ?? values[0];

/** "34152 21354" → 5지선다 문항 순서대로 정답. 1~5 이외 글자는 무시. */
export function parseChoiceString(s: string, choiceNos: number[]): Record<number, number> {
  const digits = s.replace(/[^1-5]/g, '');
  const out: Record<number, number> = {};
  choiceNos.forEach((no, i) => {
    if (i < digits.length) out[no] = Number(digits[i]);
  });
  return out;
}

export function AnswerPointsEditor({ questions, answerKey, onChange, pointValues = [2, 3, 4], freePoints }: Props) {
  const sorted = [...questions].sort((a, b) => a.no - b.no);
  const choiceNos = sorted.filter((q) => q.type === 'choice').map((q) => q.no);
  // 저장된 정답이 있으면 앞에서부터 이어지는 부분만 문자열로 보여준다 (칸에서 고친 값은 칸이 우선).
  const [paste, setPaste] = useState(() => {
    let s = '';
    for (const n of choiceNos) {
      if (answerKey[n] == null) break;
      s += answerKey[n];
    }
    return s;
  });

  const total = Math.round(sorted.reduce((a, q) => a + q.points, 0) * 100) / 100;
  const answered = sorted.filter((q) => answerKey[q.no] != null).length;

  const setAnswer = (no: number, v: number | null) => {
    const k = { ...answerKey };
    if (v == null || Number.isNaN(v)) delete k[no];
    else k[no] = v;
    onChange(questions, k);
  };

  const applyPaste = (s: string) => {
    setPaste(s);
    const parsed = parseChoiceString(s, choiceNos);
    const k = { ...answerKey };
    for (const no of choiceNos) delete k[no];
    onChange(questions, { ...k, ...parsed });
  };

  return (
    <div className="answers">
      <label className="field">
        <span>5지선다 정답 ({choiceNos.length}문항, 번호 순서대로 붙여넣기)</span>
        <input
          className="answer-paste"
          inputMode="numeric"
          autoComplete="off"
          placeholder="예: 3415221354…"
          value={paste}
          onChange={(e) => applyPaste(e.target.value)}
        />
      </label>
      <p className="muted small">
        정답 {answered}/{sorted.length} · 객관식 {choiceNos.length} · 단답 {sorted.length - choiceNos.length} · 배점 합 <strong className={total === 100 ? 'ok' : 'warn'}>{total}점</strong>
        {total !== 100 && ' (100점이 아니면 배점을 확인하세요)'} · {freePoints ? '배점 칸에 숫자를 직접 넣습니다(3.5 등),' : '배점 칸을 탭하면 2→3→4점,'} 오른쪽 '객/단'을 탭하면 객관식↔단답형으로 바뀝니다.
      </p>
      <div className="answer-grid">
        {sorted.map((q) => (
          <div key={q.no} className="answer-cell">
            <span className="no">{q.no}</span>
            {freePoints ? (
              <input
                key={`${q.no}:${q.points}`}
                className="pts"
                inputMode="decimal"
                aria-label={`${q.no}번 배점`}
                defaultValue={String(q.points)}
                onBlur={(e) => {
                  const v = Math.round(Number(e.target.value) * 100) / 100;
                  if (!(v > 0 && v <= 100)) return void (e.target.value = String(q.points));
                  if (v !== q.points) onChange(questions.map((x) => (x.no === q.no ? { ...x, points: v } : x)), answerKey);
                }}
              />
            ) : (
              <button
                className={`pts p${Math.max(0, pointValues.indexOf(q.points)) + 2}`}
                aria-label={`${q.no}번 배점 ${q.points}점`}
                onClick={() => onChange(questions.map((x) => (x.no === q.no ? { ...x, points: nextPoints(x.points, pointValues) } : x)), answerKey)}
              >
                {q.points}점
              </button>
            )}
            {q.type === 'choice' ? (
              <button
                className="ans"
                aria-label={`${q.no}번 정답`}
                onClick={() => {
                  const cur = answerKey[q.no];
                  setAnswer(q.no, cur == null ? 1 : cur >= 5 ? null : cur + 1);
                }}
              >
                {answerKey[q.no] != null ? '①②③④⑤'[answerKey[q.no] - 1] : '–'}
              </button>
            ) : (
              <input
                className="ans short"
                inputMode="numeric"
                aria-label={`${q.no}번 단답 정답`}
                placeholder="–"
                value={answerKey[q.no] ?? ''}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 3);
                  setAnswer(q.no, v === '' ? null : Number(v));
                }}
              />
            )}
            <button
              className={`typ ${q.type}`}
              aria-label={`${q.no}번 유형: ${q.type === 'choice' ? '5지선다' : '단답형'} (탭하면 바뀜)`}
              onClick={() => {
                const k = { ...answerKey };
                delete k[q.no];
                onChange(questions.map((x) => (x.no === q.no ? { ...x, type: x.type === 'choice' ? 'short' : 'choice' } : x)), k);
              }}
            >
              {q.type === 'choice' ? '객' : '단'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
