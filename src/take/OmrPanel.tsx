// OMR 패널 (SPEC 3-3): 5지선다는 원형 버튼, 단답형은 숫자 키패드(0~999). 같은 번호를 다시 누르면 취소.
// 줄 끝 ☆ → ★ 다시 보기 → ? 헷갈림 → 해제. 문항 번호를 누르면 시험지에서 그 문항으로 이동 (docs/DECISIONS.md)
import { useState } from 'react';
import type { Question, QuestionMark } from '../db/types';
import { MARK_LABEL, nextMark } from './session';

const CIRCLED = ['①', '②', '③', '④', '⑤'];

interface Props {
  questions: Question[];
  answers: Record<number, number | null>;
  onAnswer: (no: number, value: number | null) => void;
  onClose: () => void;
  marks: Record<number, QuestionMark>;
  onMark: (no: number, mark: QuestionMark | null) => void;
  /** 번호를 누르면 시험지에서 그 문항으로 이동 */
  onJump: (no: number) => void;
}

export function OmrPanel({ questions, answers, onAnswer, onClose, marks, onMark, onJump }: Props) {
  const [pad, setPad] = useState<{ no: number; text: string } | null>(null);
  const marked = questions.filter((q) => answers[q.no] != null).length;
  const flagged = questions.filter((q) => marks[q.no]).length;

  const press = (k: string) => {
    if (!pad) return;
    if (k === '⌫') return setPad({ ...pad, text: pad.text.slice(0, -1) });
    if (pad.text.length >= 3) return;
    setPad({ ...pad, text: pad.text === '0' ? k : pad.text + k });
  };
  const confirm = () => {
    if (!pad) return;
    onAnswer(pad.no, pad.text === '' ? null : Number(pad.text));
    setPad(null);
  };

  return (
    <aside className="omr" aria-label="답안 표기">
      <div className="omr-head">
        <strong>답안</strong>
        <span className="omr-count">{marked}/{questions.length}{flagged > 0 && <span className="omr-flagged"> · 표시 {flagged}</span>}</span>
        <button className="omr-close" onClick={onClose} aria-label="답안 패널 접기">›</button>
      </div>
      {pad && (
        <div className="keypad" role="dialog" aria-label={`${pad.no}번 단답 입력`}>
          <div className="keypad-display">
            <span>{pad.no}번</span>
            <strong>{pad.text || ' '}</strong>
          </div>
          <div className="keypad-grid">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => (
              <button key={k} onClick={() => press(k)}>{k}</button>
            ))}
            <button onClick={() => setPad({ ...pad, text: '' })}>지움</button>
          </div>
          <div className="keypad-actions">
            <button onClick={() => setPad(null)}>취소</button>
            <button className="primary" onClick={confirm}>확인</button>
          </div>
        </div>
      )}
      <div className="omr-list">
        {questions.map((q) => {
          const v = answers[q.no] ?? null;
          return (
            <div key={q.no} className={`omr-row ${v != null ? 'done' : ''}`}>
              <button className="omr-no" aria-label={`${q.no}번으로 이동`} onClick={() => onJump(q.no)}>{q.no}</button>
              {q.type === 'choice' ? (
                CIRCLED.map((c, i) => (
                  <button
                    key={i}
                    className={`omr-c ${v === i + 1 ? 'on' : ''}`}
                    aria-label={`${q.no}번 ${i + 1}`}
                    aria-pressed={v === i + 1}
                    onClick={() => onAnswer(q.no, v === i + 1 ? null : i + 1)}
                  >
                    {c}
                  </button>
                ))
              ) : (
                <button className={`omr-short ${pad?.no === q.no ? 'editing' : ''}`} onClick={() => setPad({ no: q.no, text: v == null ? '' : String(v) })}>
                  {v ?? '단답 입력'}
                </button>
              )}
              <button
                className={`omr-mark ${marks[q.no] ?? ''}`}
                aria-label={`${q.no}번 표시: ${marks[q.no] ? MARK_LABEL[marks[q.no]] : '없음'}`}
                onClick={() => onMark(q.no, nextMark(marks[q.no]))}
              >
                {marks[q.no] === 'review' ? '★' : marks[q.no] === 'unsure' ? '?' : '☆'}
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
