// EBSi 기출 찾기 (docs/spec-ext, Phase 1). 자동 목록 조회는 하지 않는다 — 이유는 ebsi.ts 머리말.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../../db/db';
import type { Exam } from '../../db/types';
import { LEVELS, levelLabel, type Level } from '../../config/subjects';
import { showError } from '../../ui/errors';
import { DOC_TYPE_LABEL, ebsiSearchUrl, isEbsiPdfUrl, lastLevel, parseEbsiPdfUrl, rememberLevel, type DocType } from './ebsi';

export default function EbsiPage() {
  const nav = useNavigate();
  const [level, setLevel] = useState<Level>(lastLevel);
  const [url, setUrl] = useState('');
  const [docType, setDocType] = useState<DocType>('question');
  const [exams, setExams] = useState<Exam[]>([]);
  const [target, setTarget] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    db.exams.orderBy('createdAt').reverse().toArray().then(setExams, showError);
  }, []);

  const valid = isEbsiPdfUrl(url);
  const info = valid ? parseEbsiPdfUrl(url) : {};
  const fromEbsi = exams.filter((e) => e.source?.provider === 'EBSI');

  const onUrl = (v: string) => {
    setUrl(v);
    setMsg('');
    const g = parseEbsiPdfUrl(v);
    if (g.docType) setDocType(g.docType);
  };

  const paste = async () => {
    try {
      onUrl((await navigator.clipboard.readText()).trim());
    } catch {
      setMsg('붙여넣기 권한이 없습니다. 입력칸을 길게 눌러 붙여넣으세요.');
    }
  };

  const link = async () => {
    const ex = exams.find((e) => e.id === target);
    if (!ex || docType === 'question') return;
    const key = docType === 'answer' ? 'answerUrl' : 'commentaryUrl';
    const source = { provider: ex.source?.provider ?? 'USER_IMPORT', ...ex.source, [key]: url.trim() } as Exam['source'];
    await db.exams.update(ex.id, { source });
    setExams(exams.map((e) => (e.id === ex.id ? { ...e, source } : e)));
    setMsg(`'${ex.title}'에 ${DOC_TYPE_LABEL[docType]} 링크를 연결했습니다.`);
  };

  const viewHref = `/view?src=${encodeURIComponent(url.trim())}`;

  return (
    <div className="dark-page">
      <header className="page-header">
        <Link to="/" className="bar-btn">‹ 홈</Link>
        <h1>EBSi 기출 찾기</h1>
      </header>

      <section className="settings-section">
        <h2>① EBSi에서 시험지 찾기</h2>
        <div className="seg">
          {LEVELS.map((l) => (
            <button key={l} className={level === l ? 'active' : ''} onClick={() => { setLevel(l); rememberLevel(l); }}>
              {levelLabel(l)}
            </button>
          ))}
        </div>
        <p>
          <a className="big-btn" href={ebsiSearchUrl(level)} target="_blank" rel="noopener noreferrer">
            EBSi {levelLabel(level)} 기출문제 검색 열기 ↗
          </a>
        </p>
        <p className="muted small">
          연도·월·과목·자료 종류(문제지/정답/해설)는 EBSi 화면에서 고릅니다. EBSi는 다른 앱이 검색 목록을 가져가거나 화면을 앱 안에
          넣는 것을 허용하지 않아, 공식 검색 페이지를 새 탭으로 엽니다.
        </p>
      </section>

      <section className="settings-section">
        <h2>② 원문 PDF 링크 붙여넣기</h2>
        <p className="muted small">
          EBSi에서 문제지·정답·해설 PDF를 연 다음, 주소를 복사(공유 → 복사)해서 여기에 붙여넣으세요. 파일을 내려받아 다시 올릴 필요가
          없습니다.
        </p>
        <div className="url-row">
          <input
            className="text-input"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="https://wdown.ebsi.co.kr/….pdf"
            value={url}
            onChange={(e) => onUrl(e.target.value)}
          />
          <button className="big-btn ghost" onClick={paste}>붙여넣기</button>
        </div>
        {url && !valid && <p className="warn small">EBSi 원문 PDF 주소(https://wdown.ebsi.co.kr/…​.pdf)만 열 수 있습니다.</p>}
        {valid && (
          <>
            <p className="muted small">
              주소에서 읽은 정보: {info.date ?? '시행일 모름'} · {info.level ? levelLabel(info.level) : '학년 모름'}
              {info.docType ? ` · ${DOC_TYPE_LABEL[info.docType]}로 보임` : ''} (짐작이므로 아래에서 고칠 수 있음)
            </p>
            <div className="seg">
              {(Object.keys(DOC_TYPE_LABEL) as DocType[]).map((d) => (
                <button key={d} className={docType === d ? 'active' : ''} onClick={() => setDocType(d)}>
                  {DOC_TYPE_LABEL[d]}
                </button>
              ))}
            </div>
            <nav className="home-actions">
              {docType === 'question' && (
                <button className="big-btn" onClick={() => nav(`/exams/new?src=${encodeURIComponent(url.trim())}`)}>
                  시험지로 등록하고 풀기
                </button>
              )}
              <Link className={docType === 'question' ? 'big-btn ghost' : 'big-btn'} to={viewHref}>앱에서 보기</Link>
              <a className="big-btn ghost" href={url.trim()} target="_blank" rel="noopener noreferrer">새 탭에서 열기 ↗</a>
            </nav>
            {docType !== 'question' && (
              <div className="url-row">
                <select className="text-input" value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">{DOC_TYPE_LABEL[docType]}을(를) 연결할 시험지 선택…</option>
                  {exams.map((e) => (
                    <option key={e.id} value={e.id}>{levelLabel(e.level)} · {e.title}</option>
                  ))}
                </select>
                <button className="big-btn ghost" disabled={!target} onClick={() => link().catch(showError)}>연결</button>
              </div>
            )}
          </>
        )}
        {msg && <p className="ok small">{msg}</p>}
      </section>

      <section className="settings-section">
        <h2>EBSi에서 가져온 시험지</h2>
        {fromEbsi.length === 0 ? (
          <p className="muted small">아직 없습니다.</p>
        ) : (
          <ul className="record-list">
            {fromEbsi.map((e) => (
              <li key={e.id}>
                <Link to={`/exams/${e.id}`} className="record-main">
                  <span className="record-title">
                    <strong>{e.title}</strong>
                    <span className="muted small">
                      {levelLabel(e.level)}
                      {e.source?.answerUrl ? ' · 정답 링크' : ''}
                      {e.source?.commentaryUrl ? ' · 해설 링크' : ''}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="settings-section">
        <h2>다른 방법</h2>
        <p className="muted small">EBSi에 없는 자료(문제집 등 직접 가진 PDF)는 파일로 가져올 수 있습니다.</p>
        <Link to="/exams/new" className="big-btn ghost">내 PDF 가져오기</Link>
      </section>
    </div>
  );
}
