// 설정 → 기기 동기화: 이메일로 받은 6자리 코드로 로그인하면 iPad·노트북·휴대폰 기록이 하나로 합쳐진다.
import { useEffect, useState } from 'react';
import { getConfig, hasBuiltInConfig, sendCode, setConfig, setupSync, signOut, subscribe, syncNow, verifyCode, type SyncStatus } from './sync';

const ago = (t: number | null) => {
  if (!t) return '아직 안 함';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? '방금' : s < 3600 ? `${Math.round(s / 60)}분 전` : new Date(t).toLocaleString();
};

export function SyncSection() {
  const [st, setSt] = useState<SyncStatus | null>(null);
  const [email, setEmail] = useState(() => localStorage.getItem('ttay.sync.email') ?? '');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [cfg, setCfg] = useState(() => getConfig() ?? { url: '', key: '' });
  useEffect(() => subscribe(setSt), []);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await f();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!st) return null;
  return (
    <section className="settings-section">
      <h2>기기 동기화 (iPad·노트북·휴대폰)</h2>
      {!st.configured || (!hasBuiltInConfig() && !st.email) ? (
        <details open={!st.configured}>
          <summary className="muted small">서버 설정 {st.configured ? '(입력됨)' : '— 처음 한 번'}</summary>
          <p className="muted small">Supabase 프로젝트의 Project URL과 anon(public) key. 앱에 넣어 두면 이 칸은 사라집니다.</p>
          <input placeholder="https://xxxx.supabase.co" value={cfg.url} onChange={(e) => setCfg({ ...cfg, url: e.target.value })} />
          <input placeholder="anon key (eyJ…)" value={cfg.key} onChange={(e) => setCfg({ ...cfg, key: e.target.value })} />
          <button
            className="bar-btn"
            disabled={!cfg.url || !cfg.key}
            onClick={() => {
              setConfig(cfg);
              setupSync();
              setMsg('저장했습니다.');
            }}
          >
            저장
          </button>
        </details>
      ) : null}

      {st.configured && !st.email && (
        <>
          <p className="muted small">모든 기기에서 같은 이메일로 로그인하면 시험지·응시 기록·필기·설정이 합쳐집니다. 비밀번호는 없고, 메일로 온 6자리 코드를 넣습니다.</p>
          <div className="url-row">
            <input type="email" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            <button
              className="bar-btn"
              disabled={busy || !/.+@.+\..+/.test(email)}
              onClick={() =>
                run(async () => {
                  localStorage.setItem('ttay.sync.email', email.trim());
                  await sendCode(email);
                  setSent(true);
                  setMsg('메일을 보냈습니다. 6자리 코드를 넣어 주세요.');
                })
              }
            >
              {sent ? '코드 다시 받기' : '코드 받기'}
            </button>
          </div>
          {sent && (
            <div className="url-row">
              <input inputMode="numeric" placeholder="6자리 코드" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))} />
              <button className="bar-btn primary" disabled={busy || code.length < 6} onClick={() => run(() => verifyCode(email, code))}>
                로그인
              </button>
            </div>
          )}
        </>
      )}

      {st.email && (
        <>
          <p>
            <strong>{st.email}</strong> 로 로그인됨 · 마지막 동기화 {ago(st.lastSync)}
            {st.pending > 0 && ` · 보낼 변경 ${st.pending}개`}
            {st.busy && ' · 동기화 중…'}
          </p>
          <div className="url-row">
            <button className="bar-btn" disabled={st.busy} onClick={() => void syncNow()}>
              지금 동기화
            </button>
            <button className="bar-btn" onClick={() => confirm('로그아웃할까요? 이 기기의 기록은 그대로 남습니다.') && void signOut()}>
              로그아웃
            </button>
          </div>
          <p className="muted small">EBSi에서 가져온 시험지 PDF는 다른 기기에서 처음 열 때 원문 주소로 다시 받습니다. 직접 올린 PDF만 서버에 저장합니다.</p>
        </>
      )}
      {(msg || st.error) && <p className="warn small">{msg || st.error}</p>}
    </section>
  );
}
