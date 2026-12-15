// 등급컷 입력: 1~8등급 원점수 하한, (선택) 표준점수·백분위.
// 사이트의 등급컷 표를 글로 붙여넣거나, 표를 캡처한 이미지를 붙여넣으면(OCR) 바로 채우고 저장한다.
import { useRef, useState } from 'react';
import type { GradeCut } from '../db/types';
import { cutsLookValid, parseCutText, suspiciousCells } from '../engine/cutText';

const GRADES = [1, 2, 3, 4, 5, 6, 7, 8];
type Row = { raw: string; std: string; pct: string };

export { parseCutText };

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
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const applyPaste = (t: string) => {
    setPaste(t);
    const cuts = parseCutText(t);
    if (cuts.length) setRows(toRows(cuts));
  };
  /** 캡처 이미지 → OCR → 표 채우기. 원점수가 차례로 내려가면 바로 저장한다. */
  const readImage = async (img: Blob) => {
    if (busy) return;
    setBusy(true);
    try {
      const { ocrImage } = await import('../pdf/ocr');
      const text = await ocrImage(img, setMsg);
      setPaste(text.trim());
      const cuts = parseCutText(text);
      if (!cuts.length) return setMsg('이미지에서 등급컷 숫자를 찾지 못했습니다. 표 부분만 잘라서 다시 붙여넣거나 직접 입력하세요.');
      setRows(toRows(cuts));
      if (cutsLookValid(cuts)) {
        await onSave(cuts);
        const odd = suspiciousCells(cuts);
        setMsg(
          odd.length
            ? `캡처에서 ${cuts.length}개 등급을 읽어 저장했습니다. 확인 필요: ${odd.join(', ')} (앞뒤 등급과 순서가 맞지 않음). 고친 뒤 [등급컷 저장]을 누르세요.`
            : `캡처에서 ${cuts.length}개 등급을 읽어 저장했습니다. 숫자가 틀리면 고치고 [등급컷 저장]을 누르세요.`,
        );
      } else {
        setMsg(`캡처에서 ${cuts.length}개 등급을 읽었지만 원점수 순서가 맞지 않습니다. 확인 후 [등급컷 저장]을 누르세요.`);
      }
    } catch {
      setMsg('이미지를 읽지 못했습니다. 다시 시도하거나 직접 입력하세요.');
    } finally {
      setBusy(false);
    }
  };
  const onPasteEvent = (e: React.ClipboardEvent) => {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (!file) return; // 글이면 textarea가 그대로 받는다
    e.preventDefault();
    readImage(file);
  };
  /** [캡처 붙여넣기] 버튼: 클립보드의 이미지(또는 글)를 읽는다. 지원하지 않으면 사진 고르기 */
  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (type) return readImage(await it.getType(type));
      }
      for (const it of items) {
        if (it.types.includes('text/plain')) return applyPaste(await (await it.getType('text/plain')).text());
      }
      setMsg('클립보드에 이미지가 없습니다. 등급컷 표를 캡처해 복사한 뒤 다시 누르세요.');
    } catch {
      fileRef.current?.click();
    }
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
      <div className="cut-capture">
        <button className="big-btn" onClick={() => pasteFromClipboard()} disabled={busy}>{busy ? '읽는 중…' : '캡처 붙여넣기'}</button>
        <button className="big-btn ghost" onClick={() => fileRef.current?.click()} disabled={busy}>사진에서 고르기</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) readImage(f); e.target.value = ''; }} />
      </div>
      <p className="muted small">등급컷 표를 캡처해서 복사한 뒤 [캡처 붙여넣기]를 누르면 숫자를 읽어 바로 채우고 저장합니다. 아래 칸에 길게 눌러 붙여넣어도 됩니다.</p>
      <label className="field">
        <span className="small">붙여넣기 (캡처 이미지, 또는 한 줄에 한 등급: 원점수 표준점수 백분위)</span>
        <textarea className="text-input cut-paste" rows={3} value={paste} onPaste={onPasteEvent} onChange={(e) => applyPaste(e.target.value)} placeholder={'1등급 88 131 96\n2등급 80 125 89\n…'} />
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
      {msg && <p className={/낮아야|못했|없습니다|맞지 않|확인 필요/.test(msg) ? 'error small' : busy ? 'muted small' : 'ok small'}>{msg}</p>}
    </div>
  );
}
