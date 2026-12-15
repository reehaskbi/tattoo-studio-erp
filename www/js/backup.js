// Backup / restore. Format: JSON Lines (one record per line) so large
// backups with many images stream in and out without huge strings.
//   line 1:  {"app":"tattoo-studio-erp","format":1,"createdAt":...,"counts":{...}}
//   line n:  {"s":"<store>","v":{...record...}}
import { db, STORES } from './db.js';
import { state, loadAll, saveSetting, DEVICE_ONLY_SETTINGS } from './store.js';
import { downloadFile } from './ui.js';

const APP_ID = 'tattoo-studio-erp';
const FORMAT = 4; // 4 = advance & split payments, masters, expense details; formats 1–3 still restore

export async function createBackup() {
  const counts = {};
  const parts = [];
  const body = [];
  for (const s of STORES) {
    counts[s] = 0;
    await db.each(s, v => {
      if (s === 'settings' && DEVICE_ONLY_SETTINGS.includes(v.key)) return;
      body.push(JSON.stringify({ s, v }) + '\n');
      counts[s]++;
    });
  }
  const createdAt = new Date().toISOString();
  parts.push(JSON.stringify({ app: APP_ID, format: FORMAT, createdAt, counts }) + '\n', ...body);
  const blob = new Blob(parts, { type: 'application/x-ndjson' });
  const stamp = createdAt.slice(0, 16).replace(/[:T]/g, '-');
  const name = `inkhouse-backup-${stamp}.tsbak`;

  if (!(await downloadFile(blob, name))) return null;
  await saveSetting('lastBackup', createdAt);
  return { name, counts, size: blob.size };
}

async function* readLines(file) {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (line.trim()) yield line;
    }
  }
  if (buf.trim()) yield buf;
}

/** Validate the whole file first; returns header with counts. Throws on any problem. */
export async function inspectBackup(file) {
  let header = null, n = 0;
  for await (const line of readLines(file)) {
    const obj = JSON.parse(line);
    if (!header) {
      if (obj.app !== APP_ID) throw new Error('This file is not an INKHOUSE backup.');
      if (obj.format > FORMAT) throw new Error('This backup was made by a newer version of the app.');
      header = obj; continue;
    }
    if (!STORES.includes(obj.s) || !obj.v) throw new Error('Backup file is damaged (unknown record).');
    n++;
  }
  if (!header) throw new Error('Backup file is empty.');
  return { ...header, records: n };
}

/** Replace all local data with the backup contents. */
export async function restoreBackup(file, onProgress) {
  await inspectBackup(file); // never wipe data for a broken file
  const keep = DEVICE_ONLY_SETTINGS.map(key => ({ key, value: state.settings[key] })).filter(x => x.value != null);
  for (const s of STORES) await db.clear(s);
  let batch = {}, size = 0, done = 0, first = true;
  const flush = async () => {
    for (const [s, list] of Object.entries(batch)) await db.bulkPut(s, list);
    batch = {}; size = 0;
    onProgress && onProgress(done);
  };
  for await (const line of readLines(file)) {
    if (first) { first = false; continue; }
    const { s, v } = JSON.parse(line);
    if (s === 'settings' && DEVICE_ONLY_SETTINGS.includes(v.key)) continue;
    (batch[s] ||= []).push(v);
    done++;
    if (++size >= 200) await flush();
  }
  await flush();
  if (keep.length) await db.bulkPut('settings', keep);
  await loadAll();
  return done;
}
