// EBSi 링크 여러 개(북마크로 보낸 묶음, 붙여넣은 주소) → 회차·과목별 목록 → 한 번에 가져오기.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Exam } from '../../db/types';
import { getSubject, subjects, type SubjectId } from '../../config/subjects';
import { showError } from '../../ui/errors';
import { extractFiles, groupFiles, groupTitle, type EbsiFile, type EbsiGroup } from './catalog';
import { DOC_TYPE_LABEL, fetchErrorText, EbsiFetchError } from './ebsi';
import { attachExtras, findByGroupKey, findImported, ImportError, importGroup, loadPrefs, needsElective, savePrefs, type ImportPrefs, type ImportResult } from './importer';

type Status =
  | { s: 'idle' }
  | { s: 'run'; msg: string }
  | { s: 'done'; r: ImportResult }
  | { s: 'attached'; exam: Exam; answers: number }
  | { s: 'error'; msg: string };

interface Row {
  g: EbsiGroup;
  /** 이미 가져온 시험지 (문제지 주소가 같음) */
  imported?: Exam;
  /** 정답·해설만 있는 묶음을 붙일 시험지 */
  target?: Exam;
  checked: boolean;
  status: Status;
}

const fileLabel = (f: EbsiFile) => (f.docType === 'other' ? '기타 자료' : DOC_TYPE_LABEL[f.docType]);
const viewHref = (u: string) => `/view?src=${encodeURIComponent(u)}`;

export function ImportPanel({ initialText }: { initialText?: string }) {
  const [text, setText] = useState(initialText ?? '');
  const [rows, setRows] = useState<Row[]>([]);
  const [prefs, setPrefs] = useState<ImportPrefs>({ electives: {} });
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState('');
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    loadPrefs().then(setPrefs, showError);
    return () => abort.current?.abort();
  }, []);
  useEffect(() => {
    if (initialText) setText(initialText);
  }, [initialText]);

  const files = useMemo(() => extractFiles(text), [text]);

  // 링크가 바뀌면 목록을 다시 만든다 (이미 가져온 것은 체크 해제)
  useEffect(() => {
    let alive = true;
    (async () => {
      const groups = groupFiles(files);
      const out: Row[] = [];
      for (const g of groups) {
        const imported = g.question ? await findImported(g.question.url) : undefined;
        const target = !g.question && g.extras.length ? await findByGroupKey(g.key) : undefined;
        const can = (!!g.question && !!g.subject && !imported) || (!!target && !g.question);
        out.push({ g, imported, target, checked: can, status: { s: 'idle' } });
      }
      if (alive) setRows(out);
    })().catch(showError);
    return () => {
      alive = false;
    };
  }, [files]);

  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.g.key === key ? { ...r, ...patch } : r)));

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      setText(t);
      setMsg('');
    } catch {
      setMsg('붙여넣기 권한이 없습니다. 아래 칸을 길게 눌러 붙여넣으세요.');
    }
  };

  const checkedRows = rows.filter((r) => r.checked);
  const electiveSubjects = [...new Set(checkedRows.filter((r) => needsElective(r.g)).map((r) => r.g.subject as SubjectId))];
  const missingPref = electiveSubjects.filter((s) => !prefs.electives[s]);

  const setElective = async (s: SubjectId, id: string) => {
    const next = { electives: { ...prefs.electives, [s]: id } };
    setPrefs(next);
    await savePrefs(next);
  };

  const run = async () => {
    setRunning(true);
    const ac = new AbortController();
    abort.current = ac;
    try {
      for (const r of rows) {
        if (!r.checked || ac.signal.aborted) continue;
        const key = r.g.key;
        const onMsg = (m: string) => set(key, { status: { s: 'run', msg: m } });
        onMsg('시작…');
        try {
          if (!r.g.question && r.target) {
            const a = await attachExtras(r.target, r.g.extras, onMsg, ac.signal);
            set(key, { status: { s: 'attached', exam: r.target, answers: a.answers }, checked: false });
          } else {
            const res = await importGroup(r.g, prefs, onMsg, ac.signal);
            set(key, { status: { s: 'done', r: res }, checked: false });
          }
        } catch (e) {
          if ((e as Error).name === 'AbortError') break;
          const m = e instanceof EbsiFetchError ? fetchErrorText(e) : e instanceof ImportError ? e.message : `오류: ${(e as Error).message}`;
          set(key, { status: { s: 'error', msg: m } });
        }
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="import-panel">
      <div className="url-row">
        <textarea
          className="text-input import-text"
          rows={2}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="EBSi PDF 주소(여러 개 가능) 또는 북마크로 복사한 목록"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="import-btns">
          <button className="big-btn" onClick={paste} disabled={running}>붙여넣기</button>
          {text && <button className="big-btn ghost" onClick={() => setText('')} disabled={running}>지우기</button>}
        </div>
      </div>
      {msg && <p className="warn small">{msg}</p>}
      {text && files.length === 0 && <p className="warn small">EBSi 원문 PDF 주소(https://wdown.ebsi.co.kr/…​.pdf)를 찾지 못했습니다.</p>}

      {rows.length > 0 && (
        <>
          <ul className="import-list">
            {rows.map((r) => (
              <ImportRow key={r.g.key} row={r} disabled={running} onCheck={(v) => set(r.g.key, { checked: v })} />
            ))}
          </ul>

          {electiveSubjects.map((s) => {
            const def = getSubject(s)!;
            return (
              <div key={s} className="field">
                <span>{def.label} 선택과목 <small className="muted">(고3 선택과목형, 기기에 기억)</small></span>
                <div className="seg">
                  {subjects[s as 'korean' | 'math'].electives.map((e) => (
                    <button key={e.id} className={prefs.electives[s] === e.id ? 'active' : ''} onClick={() => setElective(s, e.id).catch(showError)} disabled={running}>
                      {e.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          <nav className="home-actions">
            {running ? (
              <button className="big-btn ghost" onClick={() => abort.current?.abort()}>멈추기</button>
            ) : (
              <button className="big-btn" disabled={!checkedRows.length || missingPref.length > 0} onClick={() => run().catch(showError)}>
                선택한 {checkedRows.length}개 가져오기
              </button>
            )}
          </nav>
          {missingPref.length > 0 && <p className="warn small">위에서 선택과목을 골라 주세요.</p>}
          <p className="muted small">문항 인식과 정답 읽기(해설 PDF의 정답표)를 자동으로 합니다. 하나씩 차례로 받으며, PDF는 이 기기에만 저장됩니다.</p>
        </>
      )}
    </div>
  );
}

function ImportRow({ row, disabled, onCheck }: { row: Row; disabled: boolean; onCheck: (v: boolean) => void }) {
  const { g, imported, target, status } = row;
  const canImport = (!!g.question && !!g.subject && !imported) || (!g.question && !!target);
  const all = [...(g.question ? [g.question] : []), ...g.extras];
  return (
    <li className={`import-row ${status.s}`}>
      <label className="import-head">
        <input type="checkbox" checked={row.checked} disabled={disabled || !canImport} onChange={(e) => onCheck(e.target.checked)} />
        <strong>{groupTitle(g)} · {g.subjectLabel}</strong>
        <span className="import-files">
          {all.map((f) => (
            <Link key={f.url} to={viewHref(f.url)} className="file-chip" title="앱에서 보기">{fileLabel(f)}</Link>
          ))}
        </span>
      </label>
      <div className="import-status small">
        {status.s === 'idle' &&
          (imported ? (
            <span>이미 가져옴 · <Link to={`/exams/${imported.id}`}>{imported.title}</Link></span>
          ) : !g.subject ? (
            <span className="muted">{g.subjectLabel}은(는) 앱에서 응시할 수 없어 보기만 됩니다.</span>
          ) : !g.question ? (
            target ? <span>'{target.title}'에 정답·해설을 연결합니다.</span> : <span className="muted">문제지가 목록에 없습니다. 보기만 됩니다.</span>
          ) : (
            <span className="muted">
              대기{g.extras.length ? ' · 해설에서 정답 읽기' : ' · 해설 PDF가 없어 정답은 나중에'} ·{' '}
              <Link to={`/exams/new?src=${encodeURIComponent(g.question.url)}`}>직접 확인하며 등록</Link>
            </span>
          ))}
        {status.s === 'run' && <span>⏳ {status.msg}</span>}
        {status.s === 'error' && <span className="error">✗ {status.msg}</span>}
        {status.s === 'attached' && (
          <span className="ok">
            ✓ '{status.exam.title}'에 연결{status.answers ? ` · 정답 ${status.answers}개` : ''} · <Link to={`/exams/${status.exam.id}`}>열기</Link>
          </span>
        )}
        {status.s === 'done' && <DoneLine r={status.r} />}
      </div>
    </li>
  );
}

function DoneLine({ r }: { r: ImportResult }) {
  const found = r.questionCount - r.missing.length;
  const ptsOk = r.missing.length > 0 || Math.abs(r.pointsTotal - r.fullScore) < 1e-6;
  return (
    <span>
      <span className="ok">✓ {r.existed ? '이미 있음' : '저장'}</span> · 문항 {found}/{r.questionCount}
      {r.edition && ` (${r.edition})`}
      {r.missing.length > 0 && <span className="warn"> (빠진 번호 {r.missing.join(', ')})</span>}
      {' · '}
      {r.answers ? `정답 ${r.answers}개` : <span className="warn">정답 없음</span>}
      {!ptsOk && <span className="warn"> · 배점 합 {r.pointsTotal}점(확인 필요)</span>}
      {' · '}
      <Link to={`/take/${r.examId}`} className="bar-btn">응시</Link>
      <Link to={`/exams/${r.examId}`} className="bar-btn">상세</Link>
      {r.missing.length > 0 && <Link to={`/exams/${r.examId}/regions`} className="bar-btn">영역 확인</Link>}
    </span>
  );
}
