// 등급컷 입력: 1~8등급 원점수 하한, (선택) 표준점수·백분위. 사이트의 등급컷 표를 붙여넣어도 된다.
import { useState } from 'react';
import type { GradeCut } from '../db/types';

const GRADES = [1, 2, 3, 4, 5, 6, 7, 8];
type Row = { raw: string; std: string; pct: string };

/** "1등급 88 131 96" 또는 "88 131 96" 줄들 → 등급컷. 줄마다 숫자를 원점수·표준점수·백분위 순으로 읽는다. */
export function parseCutText(text: string): GradeCut[] {
  const out: GradeCut[] = [];
  let next = 1;
  for (const line of text.split(/\n+/)) {
    let nums = (line.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (!nums.length) continue;
    let grade = next;
    const g = /(\d)\s*등급/.exec(line);
    if (g) {
      grade = Number(g[1]);
      nums = nums.slice(1);
    }
    if (!nums.length || grade < 1 || grade > 8) continue;
    out.push({ grade, raw: nums[0], std: nums[1], pct: nums[2] });
    next = grade + 1;
  }
  return out;
}

const toRows = (cuts?: GradeCut[]): Row[] =>
  GRADES.map((g) => {
    const c = cuts?.find((x) => x.grade === g);
    return { raw: c?.raw?.toString() ?? '', std: c?.std?.toString() ?? '', pct: c?.pct?.toString() ?? '' };
  });

export function GradeCutEditor({ value, onSave, hint }: { value?: GradeCut[]; onSave: (cuts: GradeCut[] | undefined) => Promise<void> | void; hint?: string }) {
  const [rows, setRows] = useState<Row[]>(() => toRows(value));
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');

  const set = (i: number, k: keyof Row, v: string) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v.replace(/[^\d.]/g, '') } : r)));
    setMsg('');
  };
  const applyPaste = (t: string) => {
    setPaste(t);
    const cuts = parseCutText(t);
    if (cuts.length) setRows(toRows(cuts));
  };
  const save = async () => {
    const cuts: GradeCut[] = [];
    rows.forEach((r, i) => {
      if (r.raw === '') return;
      cuts.push({ grade: i + 1, raw: Number(r.raw), std: r.std === '' ? undefined : Number(r.std), pct: r.pct === '' ? undefined : Number(r.pct) });
    });
    for (let i = 1; i < cuts.length; i++) {
      if (cuts[i].raw >= cuts[i - 1].raw) return setMsg(`${cuts[i].grade}등급 컷이 ${cuts[i - 1].grade}등급 컷보다 낮아야 합니다.`);
    }
    await onSave(cuts.length ? cuts : undefined);
    setMsg(cuts.length ? '저장했습니다.' : '등급컷을 지웠습니다.');
  };

  return (
    <div className="cut-editor">
      {hint && <p className="muted small">{hint}</p>}
      <label className="field">
        <span className="small">붙여넣기 (한 줄에 한 등급: 원점수 표준점수 백분위)</span>
        <textarea className="text-input cut-paste" rows={3} value={paste} onChange={(e) => applyPaste(e.target.value)} placeholder={'1등급 88 131 96\n2등급 80 125 89\n…'} />
      </label>
      <table className="cut-table">
        <thead>
          <tr><th>등급</th><th>원점수 컷</th><th>표준점수</th><th>백분위</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              {(['raw', 'std', 'pct'] as const).map((k) => (
                <td key={k}>
                  <input inputMode="decimal" value={r[k]} onChange={(e) => set(i, k, e.target.value)} aria-label={`${i + 1}등급 ${k === 'raw' ? '원점수 컷' : k === 'std' ? '표준점수' : '백분위'}`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="home-actions" style={{ marginTop: 10 }}>
        <button className="big-btn" onClick={save}>등급컷 저장</button>
        <button className="big-btn ghost" onClick={() => { setRows(toRows()); setPaste(''); }}>비우기</button>
      </div>
      {msg && <p className={msg.includes('낮아야') ? 'error small' : 'ok small'}>{msg}</p>}
    </div>
  );
}
