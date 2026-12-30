import { toNotebookLMMarkdown } from './richText.js';

const SETTINGS_KEY = 'philopdf_settings';
const DOC_PREFIX = 'philopdf_doc_';
const SPLIT_KEY = 'philopdf_split_ratio';
const IDB_NAME = 'philopdf_settings_db';
const IDB_STORE = 'kv';
const IDB_SETTINGS_KEY = 'settings';

export const DEFAULT_SETTINGS = {
  apiKey: '',
  model: 'gemini-2.5-flash',
  googleClientId: '',
  ocrPreset: 'auto',
  citationStyle: 'jp_humanities',
  citationTemplate: '{{author}} ({{year}})『{{title}}』p.{{page}}',
  theme: 'light',
};

// ---- IndexedDB backup for settings (#2: prevent API key loss) ----
function openSettingsDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function idbGetSettings() {
  try {
    const db = await openSettingsDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_SETTINGS_KEY);
      getReq.onsuccess = () => resolve(getReq.result || null);
      getReq.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

async function idbPutSettings(obj) {
  try {
    const db = await openSettingsDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(obj, IDB_SETTINGS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {}
  return false;
}

export function createEmptyBib(defaultTitle = '') {
  return {
    itemType: 'book', // 'book' | 'article' | 'chapter' | 'translation'
    title: defaultTitle,
    author: '',
    translator: '',
    editor: '',
    year: '',
    publisher: '',
    place: '',
    journal: '',
    volume: '',
    issue: '',
    pages: '',
    bookTitle: '',
    doi: '',
    isbn: '',
    project: '',
    pageOffset: 0,
  };
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function loadSettingsAsync() {
  const local = loadSettings();
  let localHasKey = Boolean(local.apiKey && local.apiKey.trim());
  let localExists = false;
  try {
    localExists = localStorage.getItem(SETTINGS_KEY) !== null;
  } catch {}

  const backup = await idbGetSettings();
  if (backup && typeof backup === 'object') {
    const backupHasKey = Boolean(backup.apiKey && String(backup.apiKey).trim());
    const backupHasClient = Boolean(backup.googleClientId && String(backup.googleClientId).trim());
    const localHasClient = Boolean(local.googleClientId && local.googleClientId.trim());

    if (!localExists || (!localHasKey && backupHasKey) || (!localHasClient && backupHasClient)) {
      const merged = {
        ...DEFAULT_SETTINGS,
        ...backup,
        ...local,
        apiKey: localHasKey ? local.apiKey : (backup.apiKey || ''),
        googleClientId: localHasClient ? local.googleClientId : (backup.googleClientId || ''),
      };
      saveSettings(merged);
      return { settings: merged, restoredFromBackup: true };
    }
  } else if (localExists) {
    // Mirror existing localStorage settings into IndexedDB silently
    idbPutSettings(local);
  }

  return { settings: local, restoredFromBackup: false };
}

export function saveSettings(settings) {
  const normalized = { ...DEFAULT_SETTINGS, ...settings };
  let ok = false;
  try {
    const serialized = JSON.stringify(normalized);
    localStorage.setItem(SETTINGS_KEY, serialized);
    // Read-back verification so silent failures never masquerade as success
    ok = localStorage.getItem(SETTINGS_KEY) === serialized;
  } catch (err) {
    console.warn('Failed to save settings to localStorage:', err);
    ok = false;
  }
  // Always mirror to IndexedDB asynchronously
  idbPutSettings(normalized);
  return ok;
}

export function exportSettingsJSON(settings) {
  const payload = {
    schema: 'philopdf-settings/v1',
    exportedAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ...settings },
  };
  downloadTextFile(
    'philopdf-settings.json',
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function parseSettingsJSON(jsonText) {
  const data = JSON.parse(jsonText);
  const raw = data?.schema === 'philopdf-settings/v1' ? data.settings : data;
  if (!raw || typeof raw !== 'object') {
    throw new Error('設定JSONの形式が正しくありません。');
  }
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    apiKey: String(raw.apiKey || '').trim(),
    googleClientId: String(raw.googleClientId || '').trim(),
    model: String(raw.model || DEFAULT_SETTINGS.model).trim(),
  };
}

export function loadSplitRatio() {
  try {
    const val = parseFloat(localStorage.getItem(SPLIT_KEY));
    if (Number.isFinite(val) && val >= 22 && val <= 78) return val;
  } catch {}
  return 54;
}

export function saveSplitRatio(ratioPercent) {
  try {
    localStorage.setItem(SPLIT_KEY, String(ratioPercent.toFixed(1)));
  } catch {}
}

export function createBlockId(prefix = 'blk') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyDocState(fingerprint, fileName) {
  const baseName = (fileName || 'Untitled').replace(/\.pdf$/i, '');
  return {
    fingerprint,
    fileName: fileName || 'document.pdf',
    bib: createEmptyBib(baseName),
    memo: '',
    blocks: [
      { id: createBlockId('note'), kind: 'note', content: '', pageLinks: [], updatedAt: new Date().toISOString() },
    ],
    annotations: [],
    deletedIds: [],
    lastPage: 1,
    updatedAt: new Date().toISOString(),
  };
}

function migrateToBlocks(docState) {
  const blocks = [];
  const anns = Array.isArray(docState.annotations) ? docState.annotations : [];
  const rawMemo = typeof docState.memo === 'string' ? docState.memo : '';

  const cleanedLines = [];
  const lines = rawMemo.split(/\r?\n/);
  for (const line of lines) {
    if (/^\s*>\s*—.*#pdf-loc:/.test(line)) continue;
    if (/^\s*>\s?/.test(line) && anns.length > 0) {
      const stripped = line.replace(/^\s*>\s?/, '').trim();
      const matchesAnn = anns.some((a) => (a.text || '').includes(stripped) && stripped.length > 4);
      if (matchesAnn) continue;
    }
    cleanedLines.push(line);
  }
  const leftoverNote = cleanedLines
    .join('\n')
    .replace(/\[([^\]]+)\]\(#pdf-(?:loc|page):[^)]+\)/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (leftoverNote) {
    blocks.push({
      id: createBlockId('note'),
      kind: 'note',
      content: leftoverNote,
      pageLinks: [],
      updatedAt: docState.updatedAt || new Date().toISOString(),
    });
  }

  const quoteAnns = anns
    .filter((a) => a.type === 'quote')
    .sort((a, b) => a.page - b.page || (a.rect?.y ?? 0) - (b.rect?.y ?? 0));
  for (const ann of quoteAnns) {
    blocks.push({
      id: createBlockId('qt'),
      kind: 'quote',
      annotationId: ann.id,
      comment: '',
      updatedAt: ann.updatedAt || ann.createdAt || docState.updatedAt || new Date().toISOString(),
    });
  }

  if (blocks.length === 0) {
    blocks.push({
      id: createBlockId('note'),
      kind: 'note',
      content: '',
      pageLinks: [],
      updatedAt: new Date().toISOString(),
    });
  }
  return blocks;
}

export function loadDocState(fingerprint, fileName) {
  try {
    const raw = localStorage.getItem(DOC_PREFIX + fingerprint);
    if (!raw) return createEmptyDocState(fingerprint, fileName);
    const parsed = JSON.parse(raw);
    const empty = createEmptyDocState(fingerprint, fileName);
    const merged = {
      ...empty,
      ...parsed,
      fileName: fileName || parsed.fileName || empty.fileName,
      bib: { ...createEmptyBib(empty.bib.title), ...(parsed.bib || {}) },
      annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
      deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
      lastPage: Math.max(1, Number.parseInt(parsed.lastPage ?? 1, 10) || 1),
    };
    if (Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
      merged.blocks = parsed.blocks;
    } else {
      merged.blocks = migrateToBlocks(merged);
    }
    return merged;
  } catch {
    return createEmptyDocState(fingerprint, fileName);
  }
}

export function saveDocState(docState) {
  if (!docState || !docState.fingerprint) return false;
  try {
    docState.updatedAt = docState.updatedAt || new Date().toISOString();
    localStorage.setItem(DOC_PREFIX + docState.fingerprint, JSON.stringify(docState));
    return true;
  } catch (err) {
    console.warn('Failed to save document state:', err);
    return false;
  }
}

// ---- ID-based safe bidirectional merge for multi-device Drive sync (#7) ----
function parseTime(iso) {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? t : 0;
}

export function mergeDocStates(local, remote) {
  if (!remote) return local;
  if (!local) return remote;

  const localTime = parseTime(local.updatedAt);
  const remoteTime = parseTime(remote.updatedAt);
  const remoteIsNewer = remoteTime > localTime;

  const deletedSet = new Set([
    ...(Array.isArray(local.deletedIds) ? local.deletedIds : []),
    ...(Array.isArray(remote.deletedIds) ? remote.deletedIds : []),
  ]);
  const deletedIds = [...deletedSet].slice(-500);

  // Merge annotations by id
  const annMap = new Map();
  const ingestAnn = (ann) => {
    if (!ann || !ann.id || deletedSet.has(ann.id)) return;
    const prev = annMap.get(ann.id);
    if (!prev) {
      annMap.set(ann.id, { ...ann });
      return;
    }
    const prevT = parseTime(prev.updatedAt || prev.createdAt);
    const curT = parseTime(ann.updatedAt || ann.createdAt);
    if (curT > prevT || (curT === prevT && remoteIsNewer)) {
      annMap.set(ann.id, { ...prev, ...ann });
    }
  };
  for (const a of local.annotations || []) ingestAnn(a);
  for (const a of remote.annotations || []) ingestAnn(a);
  const annotations = [...annMap.values()];

  // Merge blocks by id (and dedupe quote blocks pointing to the same annotationId)
  const primaryBlocks = remoteIsNewer ? (remote.blocks || []) : (local.blocks || []);
  const secondaryBlocks = remoteIsNewer ? (local.blocks || []) : (remote.blocks || []);
  const blockById = new Map();
  const order = [];
  const seenQuoteAnnIds = new Set();

  const ingestBlock = (blk) => {
    if (!blk || !blk.id || deletedSet.has(blk.id)) return;
    if (blk.kind === 'quote') {
      if (!blk.annotationId || deletedSet.has(blk.annotationId) || !annMap.has(blk.annotationId)) return;
      if (blockById.has(blk.id)) {
        const prev = blockById.get(blk.id);
        const prevT = parseTime(prev.updatedAt);
        const curT = parseTime(blk.updatedAt);
        if (curT > prevT) blockById.set(blk.id, { ...prev, ...blk });
        return;
      }
      if (seenQuoteAnnIds.has(blk.annotationId)) return;
      seenQuoteAnnIds.add(blk.annotationId);
      blockById.set(blk.id, { ...blk });
      order.push(blk.id);
      return;
    }

    // Note block
    if (blockById.has(blk.id)) {
      const prev = blockById.get(blk.id);
      const prevT = parseTime(prev.updatedAt);
      const curT = parseTime(blk.updatedAt);
      if (curT > prevT) {
        blockById.set(blk.id, { ...prev, ...blk });
      }
      return;
    }
    // Skip completely empty placeholder notes from the secondary side when primary already has blocks
    const isEmptyNote = !(blk.content || '').trim() && (!Array.isArray(blk.pageLinks) || blk.pageLinks.length === 0);
    if (isEmptyNote && order.length > 0 && secondaryBlocks.includes(blk)) return;

    blockById.set(blk.id, { ...blk });
    order.push(blk.id);
  };

  for (const b of primaryBlocks) ingestBlock(b);
  for (const b of secondaryBlocks) ingestBlock(b);

  // Ensure every non-deleted quote annotation has a matching quote card
  for (const ann of annotations) {
    if (ann.type === 'quote' && !seenQuoteAnnIds.has(ann.id)) {
      const newBlk = {
        id: createBlockId('qt'),
        kind: 'quote',
        annotationId: ann.id,
        comment: '',
        updatedAt: ann.updatedAt || ann.createdAt || new Date().toISOString(),
      };
      seenQuoteAnnIds.add(ann.id);
      blockById.set(newBlk.id, newBlk);
      order.push(newBlk.id);
    }
  }

  let blocks = order.map((id) => blockById.get(id)).filter(Boolean);
  if (blocks.length === 0) {
    blocks = [{ id: createBlockId('note'), kind: 'note', content: '', pageLinks: [], updatedAt: new Date().toISOString() }];
  }

  // Merge bibliography (newer wins per non-empty field)
  const newerBib = remoteIsNewer ? (remote.bib || {}) : (local.bib || {});
  const olderBib = remoteIsNewer ? (local.bib || {}) : (remote.bib || {});
  const mergedBib = createEmptyBib(local.bib?.title || remote.bib?.title || '');
  for (const key of Object.keys(mergedBib)) {
    if (key === 'pageOffset') {
      const nVal = Number.parseInt(newerBib.pageOffset ?? 0, 10) || 0;
      const oVal = Number.parseInt(olderBib.pageOffset ?? 0, 10) || 0;
      mergedBib.pageOffset = nVal !== 0 ? nVal : oVal;
    } else {
      mergedBib[key] = newerBib[key] || olderBib[key] || '';
    }
  }

  const localPage = Math.max(1, Number.parseInt(local.lastPage ?? 1, 10) || 1);
  const remotePage = Math.max(1, Number.parseInt(remote.lastPage ?? 1, 10) || 1);
  const lastPage = remoteTime > localTime ? remotePage : (localTime > remoteTime ? localPage : Math.max(localPage, remotePage));

  return {
    ...local,
    bib: mergedBib,
    annotations,
    blocks,
    deletedIds,
    lastPage,
    updatedAt: new Date(Math.max(localTime, remoteTime)).toISOString(),
  };
}

export function getPrintedPage(pdfPage, bib) {
  const offset = Number.parseInt(bib?.pageOffset ?? 0, 10) || 0;
  return pdfPage + offset;
}

export function buildNotebookLMMarkdown(docState, citationStyle = 'jp_humanities', formatters = {}) {
  const bib = docState?.bib || {};
  const lines = [];
  const heading = (bib.title || docState?.fileName || '研究メモ').trim();

  lines.push(`# ${heading}`);
  lines.push('');

  const meta = [];
  if (bib.author) meta.push(`- **著者**: ${bib.author}`);
  if (bib.translator) meta.push(`- **訳者**: ${bib.translator}`);
  if (bib.year) meta.push(`- **刊行年**: ${bib.year}`);
  if (bib.publisher) meta.push(`- **出版社**: ${bib.publisher}`);
  if (bib.journal) meta.push(`- **掲載誌**: ${bib.journal}`);
  if (bib.project) meta.push(`- **プロジェクト**: ${bib.project}`);
  if (docState?.fileName) meta.push(`- **元PDF**: ${docState.fileName}`);
  if (bib.pageOffset) meta.push(`- **ページオフセット**: ${bib.pageOffset}`);
  meta.push(`- **書き出し日時**: ${new Date().toLocaleString('ja-JP')}`);
  lines.push(...meta);

  if (typeof formatters.formatReferenceEntry === 'function') {
    const refEntry = formatters.formatReferenceEntry(bib, citationStyle);
    if (refEntry) {
      lines.push('');
      lines.push(`**参考文献表記**: ${refEntry}`);
    }
  }

  lines.push('');
  lines.push('---');
  lines.push('');

  const annMap = new Map((docState?.annotations || []).map((a) => [a.id, a]));
  const usedAnnIds = new Set();
  const blocks = Array.isArray(docState?.blocks) ? docState.blocks : [];

  let wroteContent = false;
  for (const blk of blocks) {
    if (blk.kind === 'note') {
      const content = (blk.content || '').trim();
      const pageLinks = Array.isArray(blk.pageLinks) ? blk.pageLinks : [];
      if (!content && pageLinks.length === 0) continue;
      if (content) {
        lines.push(content);
      }
      if (pageLinks.length > 0) {
        lines.push(pageLinks.map((pl) => `[p.${pl.printedPage ?? pl.page}]`).join(' '));
      }
      lines.push('');
      wroteContent = true;
    } else if (blk.kind === 'quote') {
      const ann = annMap.get(blk.annotationId);
      if (!ann) continue;
      usedAnnIds.add(ann.id);
      const quoteText = toNotebookLMMarkdown((ann.text || '').trim());
      const pp = getPrintedPage(ann.page, bib);
      const citation = typeof formatters.formatInTextCitation === 'function'
        ? formatters.formatInTextCitation(bib, ann.page, citationStyle)
        : `p.${pp}`;

      if (quoteText) {
        lines.push(
          quoteText
            .split(/\r?\n/)
            .map((l) => `> ${l}`)
            .join('\n')
        );
      }
      lines.push(`> — ${citation}`);
      if ((blk.comment || '').trim()) {
        lines.push('');
        lines.push(blk.comment.trim());
      }
      lines.push('');
      wroteContent = true;
    }
  }

  if (!wroteContent) {
    lines.push('（メモはまだ記入されていません）');
    lines.push('');
  }

  const unlinked = (docState?.annotations || []).filter((ann) => !usedAnnIds.has(ann.id));
  if (unlinked.length > 0) {
    lines.push('---');
    lines.push('');
    lines.push('## PDF上のハイライト・注釈一覧');
    lines.push('');
    const sorted = [...unlinked].sort((a, b) => a.page - b.page || (a.rect?.y ?? 0) - (b.rect?.y ?? 0));
    for (const ann of sorted) {
      const pp = getPrintedPage(ann.page, bib);
      const kind = ann.type === 'quote' ? '引用' : '注釈';
      const content = toNotebookLMMarkdown((ann.text || '').trim());
      if (content) {
        lines.push(`### ${kind} (p.${pp})`);
        lines.push(content.split(/\r?\n/).map((l) => `> ${l}`).join('\n'));
        lines.push('');
      } else {
        lines.push(`- **${kind} (p.${pp})** — 色: ${ann.color || 'yellow'}`);
      }
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function serializeDocForDrive(docState) {
  const payload = {
    schema: 'philopdf-project/v2',
    exportedAt: new Date().toISOString(),
    docState,
  };
  return JSON.stringify(payload, null, 2);
}

export function exportProjectJSON(docState) {
  const baseName = (docState?.bib?.title || docState?.fileName || 'project')
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '_');
  downloadTextFile(`${baseName}.philopdf.json`, serializeDocForDrive(docState), 'application/json;charset=utf-8');
}

export function parseProjectJSON(jsonText) {
  const data = JSON.parse(jsonText);
  const isWrapped = data?.schema === 'philopdf-project/v1' || data?.schema === 'philopdf-project/v2';
  const docState = isWrapped ? data.docState : data;
  if (!docState || typeof docState !== 'object') {
    throw new Error('プロジェクトJSONの形式が正しくありません。');
  }
  const normalized = {
    fingerprint: docState.fingerprint || null,
    fileName: docState.fileName || '',
    bib: {
      ...createEmptyBib(docState.bib?.title || ''),
      ...(docState.bib || {}),
      pageOffset: Number.parseInt(docState.bib?.pageOffset ?? 0, 10) || 0,
    },
    memo: typeof docState.memo === 'string' ? docState.memo : '',
    annotations: Array.isArray(docState.annotations) ? docState.annotations : [],
    deletedIds: Array.isArray(docState.deletedIds) ? docState.deletedIds : [],
    blocks: Array.isArray(docState.blocks) && docState.blocks.length > 0 ? docState.blocks : null,
    lastPage: Math.max(1, Number.parseInt(docState.lastPage ?? 1, 10) || 1),
    updatedAt: docState.updatedAt || '',
  };
  if (!normalized.blocks) {
    normalized.blocks = migrateToBlocks(normalized);
  }
  return normalized;
}
