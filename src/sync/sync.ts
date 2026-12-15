// 여러 기기 동기화 (Supabase). 기록마다 마지막에 쓴 쪽이 이긴다.
// 서버 표 구조는 docs/supabase.sql. 시험지 PDF는 EBSi 원문이면 주소로 다시 받고, 직접 올린 PDF만 서버 파일함에 둔다.
import type { SupabaseClient, Session as AuthSession } from '@supabase/supabase-js';
import { applyingFromServer, clearDirty, db, dirtyKeys, LOCAL_ONLY_SETTING, markDirty, onDirty } from '../db/db';
import type { Exam } from '../db/types';

export interface SyncConfig {
  url: string;
  key: string;
}
// 앱에 넣어 둔 서버 주소 (공개 키라 저장소에 있어도 된다: 읽기·쓰기는 행 보안 정책으로 본인 것만)
const BUILT_IN: SyncConfig = {
  url: import.meta.env.VITE_SUPABASE_URL || 'https://greataxnjrtmlxlqpacq.supabase.co',
  key: import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_IuagfwWhcWehSKQLXUt0yg_DJ84iOVx',
};
const CFG_KEY = 'ttay.sync.config';
const CURSOR_KEY = 'ttay.sync.cursor';
const UPLOADED_KEY = 'ttay.sync.uploaded';
const BUCKET = 'pdfs';
const TABLE = 'records';

export function getConfig(): SyncConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) ?? 'null') as SyncConfig | null;
    if (c?.url && c.key) return c;
  } catch {
    /* 무시 */
  }
  return BUILT_IN;
}
export const hasBuiltInConfig = () => !!BUILT_IN;
export function setConfig(c: SyncConfig | null) {
  if (c) localStorage.setItem(CFG_KEY, JSON.stringify({ url: c.url.trim().replace(/\/+$/, ''), key: c.key.trim() }));
  else localStorage.removeItem(CFG_KEY);
  client = null;
}

let client: SupabaseClient | null = null;
async function sb(): Promise<SupabaseClient | null> {
  const c = getConfig();
  if (!c) return null;
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'ttay.auth' } });
    client.auth.onAuthStateChange(() => emit());
  }
  return client;
}

// ---------- 상태 ----------
export interface SyncStatus {
  configured: boolean;
  email: string | null;
  busy: boolean;
  lastSync: number | null;
  pending: number;
  error: string;
}
const status: SyncStatus = { configured: false, email: null, busy: false, lastSync: null, pending: 0, error: '' };
const listeners = new Set<(s: SyncStatus) => void>();
function emit() {
  status.configured = !!getConfig();
  status.pending = dirtyKeys().length;
  listeners.forEach((f) => f({ ...status }));
}
export function subscribe(f: (s: SyncStatus) => void) {
  listeners.add(f);
  f({ ...status, configured: !!getConfig(), pending: dirtyKeys().length });
  return () => void listeners.delete(f);
}

async function currentUser(): Promise<AuthSession['user'] | null> {
  const c = await sb();
  if (!c) return null;
  const { data } = await c.auth.getSession();
  return data.session?.user ?? null;
}

// ---------- 로그인 (이메일로 받은 6자리 코드 또는 링크) ----------
export async function sendCode(email: string) {
  const c = await sb();
  if (!c) throw new Error('서버 설정이 없습니다.');
  const { error } = await c.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: location.origin + import.meta.env.BASE_URL + 'settings' } });
  if (error) throw new Error(authErrorText(error.message));
}
export async function verifyCode(email: string, code: string) {
  const c = await sb();
  if (!c) throw new Error('서버 설정이 없습니다.');
  const { error } = await c.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw new Error(authErrorText(error.message));
  await afterLogin();
}
/** 이메일+비밀번호. 계정이 없으면 만든다 (Supabase에서 'Confirm email'을 끄면 바로 로그인). */
export async function signInWithPassword(email: string, password: string) {
  const c = await sb();
  if (!c) throw new Error('서버 설정이 없습니다.');
  let { error } = await c.auth.signInWithPassword({ email: email.trim(), password });
  if (error && /invalid login credentials/i.test(error.message)) {
    const r = await c.auth.signUp({ email: email.trim(), password });
    if (r.error) throw new Error(r.error.message);
    if (!r.data.session) throw new Error('가입은 됐지만 메일 확인이 필요합니다. 메일의 링크를 누르거나, Supabase에서 Confirm email을 꺼 주세요. (이미 있는 계정이면 비밀번호가 틀렸습니다)');
    error = null;
  }
  if (error) throw new Error(authErrorText(error.message));
  await afterLogin();
}
export async function signOut() {
  const c = await sb();
  await c?.auth.signOut();
  localStorage.removeItem(CURSOR_KEY);
  status.email = null;
  emit();
}
function authErrorText(m: string) {
  if (/rate limit/i.test(m)) return '잠시 뒤 다시 시도해 주세요 (메일 발송 횟수 제한).';
  if (/expired|invalid/i.test(m)) return '코드가 틀렸거나 만료됐습니다. 새 코드를 받아 주세요.';
  return m;
}

/** 처음 로그인한 기기: 이 기기에 있던 기록도 모두 올린다 (같은 id는 나중에 쓴 쪽이 남음). */
async function afterLogin() {
  const [e, s, st] = await Promise.all([db.exams.toCollection().primaryKeys(), db.sessions.toCollection().primaryKeys(), db.settings.toCollection().primaryKeys()]);
  for (const id of e) markDirty('exam', String(id));
  for (const id of s) markDirty('session', String(id));
  for (const id of st) if (!LOCAL_ONLY_SETTING(String(id))) markDirty('setting', String(id));
  await syncNow();
}

// ---------- 보내기·받기 ----------
interface Row {
  kind: 'exam' | 'session' | 'setting';
  id: string;
  data: unknown;
  deleted: boolean;
  updated_at?: string;
}

const uploaded = (): Set<string> => new Set(JSON.parse(localStorage.getItem(UPLOADED_KEY) ?? '[]'));
const setUploaded = (s: Set<string>) => localStorage.setItem(UPLOADED_KEY, JSON.stringify([...s]));
/** EBSi 원문 주소가 있으면 서버에 PDF를 두지 않는다 */
export const needsPdfUpload = (e: Exam) => !e.source?.questionUrl && e.pdf.size > 0;

/** 서버 오류를 원인과 할 일이 보이는 문장으로. 원문은 괄호에 남긴다. */
export function syncErrorText(what: string, raw: string): string {
  const m = raw.toLowerCase();
  let hint = '';
  if (/could not find the table|schema cache|does not exist|relation .* does not exist|42p01|pgrst205/.test(m))
    hint = '서버에 기록 표(records)가 없습니다. Supabase → SQL Editor에 docs/supabase.sql 내용을 붙여넣고 Run 하세요.';
  else if (/column .* does not exist|42703/.test(m)) hint = '서버의 기록 표 모양이 다릅니다. docs/supabase.sql을 다시 Run 하세요.';
  else if (/permission denied for (table|schema)/.test(m))
    hint = '서버 표에 쓰기 권한이 없습니다. Supabase SQL Editor에서 grant select, insert, update, delete on public.records to authenticated; 를 Run 하세요(최신 docs/supabase.sql에 포함).';
  else if (/row-level security|violates row|42501|permission denied/.test(m)) hint = '서버의 접근 규칙(RLS 정책)이 없습니다. docs/supabase.sql을 다시 Run 하세요.';
  else if (/jwt|invalid api key|apikey|401/.test(m)) hint = '로그인이 만료됐거나 서버 키가 맞지 않습니다. 로그아웃 후 다시 로그인하세요.';
  else if (/load failed|failed to fetch|network/.test(m)) hint = '서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.';
  else if (/bucket not found/.test(m)) hint = 'PDF 파일함(pdfs)이 없습니다. docs/supabase.sql을 다시 Run 하세요.';
  return `${what} 실패: ${hint || '알 수 없는 오류'} (${raw})`;
}

async function push(c: SupabaseClient, uid: string) {
  const keys = dirtyKeys();
  if (!keys.length) return;
  const up = uploaded();
  for (let i = 0; i < keys.length; i += 20) {
    const batch = keys.slice(i, i + 20);
    const rows: Row[] = [];
    for (const k of batch) {
      const [kind, ...rest] = k.split(':');
      const id = rest.join(':');
      if (kind === 'exam') {
        const e = await db.exams.get(id);
        if (e && needsPdfUpload(e) && !up.has(id)) {
          const { error } = await c.storage.from(BUCKET).upload(`${uid}/${id}.pdf`, e.pdf, { upsert: true, contentType: 'application/pdf' });
          if (error) throw new Error(syncErrorText('PDF 올리기', error.message));
          up.add(id);
          setUploaded(up);
        }
        rows.push(e ? { kind, id, data: { ...e, pdf: undefined }, deleted: false } : { kind, id, data: null, deleted: true });
      } else if (kind === 'session') {
        const s = await db.sessions.get(id);
        rows.push(s ? { kind, id, data: s, deleted: false } : { kind, id, data: null, deleted: true });
      } else if (kind === 'setting') {
        const s = await db.settings.get(id);
        rows.push(s ? { kind, id, data: s, deleted: false } : { kind, id, data: null, deleted: true });
      }
    }
    const { error } = await c.from(TABLE).upsert(rows.map((r) => ({ ...r, user_id: uid })), { onConflict: 'user_id,kind,id' });
    if (error) throw new Error(syncErrorText('기록 올리기', error.message));
    clearDirty(batch);
  }
}

async function pull(c: SupabaseClient) {
  let cursor = localStorage.getItem(CURSOR_KEY) ?? '1970-01-01T00:00:00Z';
  for (;;) {
    // 같은 시각에 쓴 행을 놓치지 않도록 이상(gte)으로 받고 중복은 그냥 다시 쓴다
    const { data, error } = await c.from(TABLE).select('kind,id,data,deleted,updated_at').gte('updated_at', cursor).order('updated_at').limit(200);
    if (error) throw new Error(syncErrorText('기록 받기', error.message));
    const rows = (data ?? []) as Row[];
    const dirty = new Set(dirtyKeys());
    await applyingFromServer(async () => {
      for (const r of rows) {
        // 이 기기에서 아직 안 보낸 변경이 있으면 그쪽이 더 새것
        if (dirty.has(`${r.kind}:${r.id}`)) continue;
        if (r.kind === 'exam') {
          if (r.deleted) await db.exams.delete(r.id);
          else {
            const local = await db.exams.get(r.id);
            const pdf = local?.pdf && local.pdf.size > 0 ? local.pdf : new Blob([], { type: 'application/pdf' });
            await db.exams.put({ ...(r.data as Exam), pdf });
          }
        } else if (r.kind === 'session') {
          if (r.deleted) await db.sessions.delete(r.id);
          else await db.sessions.put(r.data as never);
        } else if (r.kind === 'setting') {
          if (r.deleted) await db.settings.delete(r.id);
          else await db.settings.put(r.data as never);
        }
      }
    });
    const last = rows.at(-1)?.updated_at;
    if (last) localStorage.setItem(CURSOR_KEY, last);
    if (rows.length < 200 || !last || last === cursor) break;
    cursor = last;
  }
}

let running: Promise<void> | null = null;
let again = false;
/** 보내고 받는다. 로그인 전이거나 설정이 없으면 아무것도 안 함. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      const c = await sb();
      const user = await currentUser();
      status.email = user?.email ?? null;
      if (!c || !user || !navigator.onLine) return;
      status.busy = true;
      status.error = '';
      emit();
      await push(c, user.id);
      await pull(c);
      status.lastSync = Date.now();
    } catch (e) {
      const msg = (e as Error).message;
      status.error = msg.includes('실패') ? msg : syncErrorText('동기화', msg);
    } finally {
      status.busy = false;
      running = null;
      emit();
      if (again) {
        again = false;
        void syncNow();
      }
    }
  })();
  return running;
}

/** 다른 기기에서 받은 시험지의 PDF: EBSi 원문 주소 → 서버 파일함 순으로 받는다. */
export async function fetchMissingPdf(e: Exam): Promise<Blob | null> {
  if (e.source?.questionUrl) {
    const { fetchEbsiPdf } = await import('../features/ebsi/ebsi');
    try {
      return await fetchEbsiPdf(e.source.questionUrl, () => {});
    } catch {
      /* 서버 파일함으로 */
    }
  }
  const c = await sb();
  const user = await currentUser();
  if (!c || !user) return null;
  const { data, error } = await c.storage.from(BUCKET).download(`${user.id}/${e.id}.pdf`);
  if (error || !data) return null;
  return new Blob([data], { type: 'application/pdf' });
}

// ---------- 자동 실행 ----------
let started = false;
export function setupSync() {
  if (!getConfig()) return emit();
  if (started) return void syncNow();
  started = true;
  let timer = 0;
  const soon = (ms = 3000) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void syncNow(), ms);
  };
  onDirty(() => {
    emit();
    soon();
  });
  document.addEventListener('visibilitychange', () => soon(document.hidden ? 0 : 500));
  window.addEventListener('online', () => soon(0));
  setInterval(() => soon(0), 60_000);
  void syncNow();
}
