// EBSi 기출 찾기 (docs/spec-ext, Phase 1 + 빠른 가져오기). 자동 목록 조회는 하지 않는다 — 이유는 ebsi.ts 머리말.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../../db/db';
import type { Exam } from '../../db/types';
import { LEVELS, levelLabel, type Level } from '../../config/subjects';
import { showError } from '../../ui/errors';
import { ebsiSearchUrl, lastLevel, rememberLevel } from './ebsi';
import { ImportPanel } from './ImportPanel';
import { bookmarkletUrl } from './bookmarklet';

const APP_URL = new URL(import.meta.env.BASE_URL, location.origin).href;

/** 북마크의 [이 브라우저에서 기출타임 열기]가 보낸 목록 (#import=…) */
function takeHashImport(): string | undefined {
  const h = location.hash;
  if (!h.startsWith('#import=')) return undefined;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    return '기출타임 ' + decodeURIComponent(h.slice('#import='.length));
  } catch {
    return undefined;
  }
}

export default function EbsiPage() {
  const [level, setLevel] = useState<Level>(lastLevel);
  const [exams, setExams] = useState<Exam[]>([]);
  const [initial] = useState(takeHashImport);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    db.exams.orderBy('createdAt').reverse().toArray().then(setExams, showError);
  }, []);

  const fromEbsi = exams.filter((e) => e.source?.provider === 'EBSI');
  const code = bookmarkletUrl(APP_URL);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied('복사했습니다.');
    } catch {
      setCopied('복사하지 못했습니다. 아래 칸을 길게 눌러 전체 선택 후 복사하세요.');
    }
  };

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
          연도·월·과목은 EBSi 화면에서 고릅니다. 검색 결과가 나오면 <b>[기출타임으로 보내기] 북마크</b>를 누르세요(아래 ③에서 한 번만 설치).
          EBSi는 다른 앱이 목록을 가져가거나 화면을 앱 안에 넣는 것을 허용하지 않아 새 탭으로 엽니다.
        </p>
      </section>

      <section className="settings-section">
        <h2>② 가져오기</h2>
        <p className="muted small">북마크로 복사한 목록이나 PDF 주소(여러 개 가능)를 붙여넣으면 회차·과목별로 정리됩니다. 고르고 한 번에 가져오세요.</p>
        <ImportPanel initialText={initial} />
      </section>

      <section className="settings-section">
        <details className="bm-install">
          <summary><h2>③ [기출타임으로 보내기] 북마크 설치 (처음 한 번)</h2></summary>
          <ol className="steps">
            <li><button className="big-btn" onClick={() => copyCode().catch(showError)}>북마크 코드 복사</button> {copied && <span className="small ok">{copied}</span>}</li>
            <li>Safari에서 아무 페이지나 연 뒤 <b>공유 → 북마크 추가</b>. 이름은 "기출타임으로 보내기".</li>
            <li>북마크 목록(책 모양) → <b>편집</b> → 방금 만든 북마크를 눌러 <b>주소를 모두 지우고 붙여넣기</b> → 완료.</li>
            <li>EBSi에 <b>로그인</b> → 기출문제 검색 → 결과가 보이면 북마크 목록에서 [기출타임으로 보내기]를 누릅니다.</li>
            <li>뜨는 창에서 <b>[복사하기]</b> → 홈 화면의 기출타임 앱 → 여기 ②의 <b>[붙여넣기]</b>.</li>
          </ol>
          <p className="muted small">
            북마크는 지금 보고 있는 EBSi 화면의 PDF 링크만 모읍니다(EBSi에 따로 요청하지 않음). 로그인하지 않은 화면에서는 동작하지 않습니다.
            홈 화면 앱과 Safari는 저장 공간이 따로라서, 홈 화면 앱을 쓴다면 [복사하기]를 쓰세요.
          </p>
          <textarea className="text-input code-box" readOnly rows={3} value={code} onFocus={(e) => e.currentTarget.select()} />
        </details>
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
                      {Object.keys(e.answerKey ?? {}).length ? ' · 정답 있음' : ''}
                      {e.source?.commentaryUrl ? ' · 해설 링크' : ''}
                      {e.detection.missing.length ? ` · 빠진 번호 ${e.detection.missing.length}개` : ''}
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
