// JSON 내보내기·가져오기 (SPEC 3-5). PDF는 선택해서 넣는다(base64).
import { db } from '../db/db';
import type { Exam, Session, SettingRow } from '../db/types';

interface BackupExam extends Omit<Exam, 'pdf'> {
  /** data URL. PDF를 빼고 내보냈으면 null */
  pdf: string | null;
}
export interface BackupFile {
  app: 'ttay';
  format: 1;
  exportedAt: string;
  exams: BackupExam[];
  sessions: Session[];
  settings: SettingRow[];
}

const toDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

export async function exportBackup(includePdf: boolean): Promise<Blob> {
  const [exams, sessions, settings] = await Promise.all([db.exams.toArray(), db.sessions.toArray(), db.settings.toArray()]);
  const out: BackupFile = {
    app: 'ttay',
    format: 1,
    exportedAt: new Date().toISOString(),
    exams: await Promise.all(exams.map(async (e) => ({ ...e, pdf: includePdf ? await toDataUrl(e.pdf) : null }))),
    sessions,
    settings,
  };
  return new Blob([JSON.stringify(out)], { type: 'application/json' });
}

/** iPad: 공유 시트(파일에 저장)가 되면 그걸 쓰고, 안 되면 다운로드 링크 */
export async function saveFile(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function parseBackup(text: string): BackupFile {
  const data = JSON.parse(text) as BackupFile;
  if (data?.app !== 'ttay' || !Array.isArray(data.exams) || !Array.isArray(data.sessions)) throw new Error('이 앱의 백업 파일이 아닙니다.');
  return data;
}

/** 같은 id는 덮어쓴다. PDF 없이 내보낸 시험지는 기기에 있는 PDF를 그대로 둔다. */
export async function importBackup(data: BackupFile): Promise<{ exams: number; sessions: number; noPdf: number }> {
  let noPdf = 0;
  const exams: Exam[] = [];
  for (const e of data.exams) {
    let pdf: Blob;
    if (e.pdf) pdf = await (await fetch(e.pdf)).blob();
    else {
      const existing = await db.exams.get(e.id);
      if (existing) pdf = existing.pdf;
      else {
        pdf = new Blob([], { type: 'application/pdf' });
        noPdf++;
      }
    }
    exams.push({ ...e, pdf });
  }
  await db.transaction('rw', db.exams, db.sessions, db.settings, async () => {
    await db.exams.bulkPut(exams);
    await db.sessions.bulkPut(data.sessions);
    if (data.settings?.length) await db.settings.bulkPut(data.settings);
  });
  return { exams: exams.length, sessions: data.sessions.length, noPdf };
}

export async function deleteAll() {
  await db.transaction('rw', db.exams, db.sessions, db.settings, async () => {
    await db.exams.clear();
    await db.sessions.clear();
    await db.settings.clear();
  });
}
