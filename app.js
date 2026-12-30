import {
  createEmptyBib,
  loadSettings,
  loadSettingsAsync,
  saveSettings,
  requestPersistentStorage,
  exportSettingsJSON,
  parseSettingsJSON,
  loadDocState,
  saveDocState,
  mergeDocStates,
  loadSplitRatio,
  saveSplitRatio,
  getPrintedPage,
  buildNotebookLMMarkdown,
  downloadTextFile,
  serializeDocForDrive,
  exportProjectJSON,
  parseProjectJSON,
} from './storage.js';
import { toClipboardHtml, toPlainText } from './richText.js';
import { GoogleDriveClient } from './googleDrive.js';
import {
  extractTextWithGemini,
  extractBibliographyWithGemini,
  listAvailableModels,
} from './ocrService.js';
import {
  formatInTextCitation,
  formatReferenceEntry,
  searchOnlineMetadata,
} from './citationManager.js';
import { PdfViewer } from './pdfViewer.js';
import { MemoEditor } from './memoEditor.js';
import { exportAnnotatedPdf } from './pdfExporter.js';

const $ = (id) => document.getElementById(id);

const els = {
  pdfFileInput: $('pdfFileInput'),
  emptyFileInput: $('emptyFileInput'),
  driveOpenBtn: $('driveOpenBtn'),
  emptyDriveBtn: $('emptyDriveBtn'),
  driveSyncBtn: $('driveSyncBtn'),
  loadSampleBtn: $('loadSampleBtn'),
  bibBtn: $('bibBtn'),
  docTitleLabel: $('docTitleLabel'),
  prevPageBtn: $('prevPageBtn'),
  nextPageBtn: $('nextPageBtn'),
  pageInput: $('pageInput'),
  totalPagesLabel: $('totalPagesLabel'),
  zoomOutBtn: $('zoomOutBtn'),
  zoomInBtn: $('zoomInBtn'),
  zoomLabel: $('zoomLabel'),
  fitWidthBtn: $('fitWidthBtn'),
  annotateControls: $('annotateControls'),
  annotateStyleSelect: $('annotateStyleSelect'),
  colorPalette: $('colorPalette'),
  ocrPresetSelect: $('ocrPresetSelect'),
  exportMenuBtn: $('exportMenuBtn'),
  exportMenu: $('exportMenu'),
  jsonImportInput: $('jsonImportInput'),
  themeToggleBtn: $('themeToggleBtn'),
  settingsBtn: $('settingsBtn'),
  workspace: $('workspace'),
  mobileTabBar: $('mobileTabBar'),
  mobileMemoBadge: $('mobileMemoBadge'),
  pdfPane: $('pdfPane'),
  pdfScrollContainer: $('pdfScrollContainer'),
  pdfPagesContainer: $('pdfPagesContainer'),
  emptyState: $('emptyState'),
  pdfDropOverlay: $('pdfDropOverlay'),
  splitResizer: $('splitResizer'),
  addNoteBtn: $('addNoteBtn'),
  insertPageLinkBtn: $('insertPageLinkBtn'),
  citationStyleSelect: $('citationStyleSelect'),
  toggleAnnotationsBtn: $('toggleAnnotationsBtn'),
  toggleMdViewBtn: $('toggleMdViewBtn'),
  annotationDrawer: $('annotationDrawer'),
  annotationList: $('annotationList'),
  annotationCount: $('annotationCount'),
  saveStatus: $('saveStatus'),
  memoBlocksContainer: $('memoBlocksContainer'),
  memoMarkdownView: $('memoMarkdownView'),
  memoMarkdownOutput: $('memoMarkdownOutput'),
  copyCompiledMdBtn: $('copyCompiledMdBtn'),
  closeMdViewBtn: $('closeMdViewBtn'),
  popover: $('annotationPopover'),
  popoverBadge: $('popoverBadge'),
  popoverPage: $('popoverPage'),
  popoverCloseBtn: $('popoverCloseBtn'),
  popoverText: $('popoverText'),
  popoverJumpMemoBtn: $('popoverJumpMemoBtn'),
  popoverCopyBtn: $('popoverCopyBtn'),
  popoverReOcrBtn: $('popoverReOcrBtn'),
  popoverDeleteBtn: $('popoverDeleteBtn'),
  settingsModal: $('settingsModal'),
  apiKeyInput: $('apiKeyInput'),
  settingsStorageStatus: $('settingsStorageStatus'),
  exportSettingsBtn: $('exportSettingsBtn'),
  importSettingsInput: $('importSettingsInput'),
  toggleApiKeyVisBtn: $('toggleApiKeyVisBtn'),
  modelInput: $('modelInput'),
  modelOptions: $('modelOptions'),
  modelSelect: $('modelSelect'),
  fetchModelsBtn: $('fetchModelsBtn'),
  modelFetchStatus: $('modelFetchStatus'),
  googleClientIdInput: $('googleClientIdInput'),
  currentOriginText: $('currentOriginText'),
  copyOriginBtn: $('copyOriginBtn'),
  settingsDriveStatus: $('settingsDriveStatus'),
  driveSignOutBtn: $('driveSignOutBtn'),
  saveSettingsBtn: $('saveSettingsBtn'),
  driveModal: $('driveModal'),
  driveAccountLabel: $('driveAccountLabel'),
  driveSearchInput: $('driveSearchInput'),
  driveSearchBtn: $('driveSearchBtn'),
  driveRefreshBtn: $('driveRefreshBtn'),
  driveBreadcrumbs: $('driveBreadcrumbs'),
  driveModalStatus: $('driveModalStatus'),
  driveFileList: $('driveFileList'),
  bibModal: $('bibModal'),
  bibSearchInput: $('bibSearchInput'),
  bibSearchBtn: $('bibSearchBtn'),
  bibAiExtractBtn: $('bibAiExtractBtn'),
  bibPdfMetaBtn: $('bibPdfMetaBtn'),
  bibSearchStatus: $('bibSearchStatus'),
  bibSearchResults: $('bibSearchResults'),
  bibItemTypeSelect: $('bibItemTypeSelect'),
  bibProjectInput: $('bibProjectInput'),
  bibTitleInput: $('bibTitleInput'),
  bibAuthorInput: $('bibAuthorInput'),
  bibTranslatorInput: $('bibTranslatorInput'),
  bibYearInput: $('bibYearInput'),
  bibPublisherInput: $('bibPublisherInput'),
  bibPageOffsetInput: $('bibPageOffsetInput'),
  bibJournalInput: $('bibJournalInput'),
  bibBookTitleInput: $('bibBookTitleInput'),
  bibEditorInput: $('bibEditorInput'),
  bibVolumeInput: $('bibVolumeInput'),
  bibIssueInput: $('bibIssueInput'),
  bibPagesInput: $('bibPagesInput'),
  bibPlaceInput: $('bibPlaceInput'),
  bibDoiInput: $('bibDoiInput'),
  bibIsbnInput: $('bibIsbnInput'),
  bibPreviewStyleSelect: $('bibPreviewStyleSelect'),
  bibInTextPreview: $('bibInTextPreview'),
  bibRefPreview: $('bibRefPreview'),
  copyInTextBtn: $('copyInTextBtn'),
  copyRefBtn: $('copyRefBtn'),
  saveBibBtn: $('saveBibBtn'),
  ocrBusyBadge: $('ocrBusyBadge'),
  ocrBusyText: $('ocrBusyText'),
  toastContainer: $('toastContainer'),
};

// ---- App State ----
const driveClient = new GoogleDriveClient();
let settings = loadSettings();
let docState = null;
let currentMode = 'view';
let currentColor = 'yellow';
let activePopoverAnnId = null;
let saveTimer = null;
let driveSyncTimer = null;
let activeDriveContext = null; // { fileId, fileName, parentFolderId, jsonFileId, mdFileId, syncing, dirty }
let suppressPageSave = false;
let driveTab = 'recent'; // 'recent' | 'browse'
let driveBreadcrumbs = [{ id: 'root', name: 'マイドライブ' }];

applyTheme(settings.theme);
els.ocrPresetSelect.value = settings.ocrPreset || 'auto';
els.citationStyleSelect.value = settings.citationStyle || 'jp_humanities';
els.workspace.style.setProperty('--left-width', `${loadSplitRatio()}%`);

// ---- Helpers ----
function showToast(message, type = 'info', durationMs = 3400, action = null) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);

  let removed = false;
  const dismiss = () => {
    if (removed) return;
    removed = true;
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  };

  if (action && action.label && typeof action.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action-btn';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      action.onClick();
      dismiss();
    });
    el.appendChild(btn);
  }

  els.toastContainer.appendChild(el);
  setTimeout(dismiss, durationMs);
}

function setBusy(busy, text = 'テキストを抽出中…') {
  els.ocrBusyText.textContent = text;
  els.ocrBusyBadge.hidden = !busy;
}

function applyTheme(theme) {
  const t = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  els.themeToggleBtn.textContent = t === 'dark' ? '☀' : '☾';
  els.themeToggleBtn.title = t === 'dark' ? 'ライトテーマへ切替' : 'ダークテーマへ切替';
}

function compileMarkdown() {
  if (!docState) return '';
  return buildNotebookLMMarkdown(docState, settings.citationStyle || 'jp_humanities', {
    formatInTextCitation,
    formatReferenceEntry,
  });
}

function updateMobileMemoBadge() {
  if (!els.mobileMemoBadge) return;
  const count = docState
    ? (docState.blocks || []).filter((b) => b.kind === 'quote' || (b.content || '').trim().length > 0).length
    : 0;
  els.mobileMemoBadge.textContent = String(count);
}

function setMobileTab(tab) {
  const safe = tab === 'memo' ? 'memo' : 'pdf';
  els.workspace.dataset.mobileTab = safe;
  document.querySelectorAll('[data-mobile-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mobileTab === safe);
  });
}

function isMobileLayout() {
  return window.innerWidth <= 820;
}

function updateDriveSyncBadge(state = 'synced', label = '') {
  if (!activeDriveContext) {
    els.driveSyncBtn.hidden = true;
    return;
  }
  els.driveSyncBtn.hidden = false;
  els.driveSyncBtn.classList.remove('syncing', 'error');
  if (state === 'syncing') {
    els.driveSyncBtn.classList.add('syncing');
    els.driveSyncBtn.textContent = label || '☁ 同期中…';
  } else if (state === 'error') {
    els.driveSyncBtn.classList.add('error');
    els.driveSyncBtn.textContent = label || '☁ 要再ログイン';
  } else if (state === 'pending') {
    els.driveSyncBtn.textContent = label || '☁ 保存待ち…';
  } else {
    els.driveSyncBtn.textContent = label || '☁ Drive同期済';
  }
}

function getBaseFileName(fileName) {
  return String(fileName || 'document').replace(/\.pdf$/i, '');
}

function scheduleDriveSync(delayMs = 1000) {
  if (!activeDriveContext || !docState) return;
  activeDriveContext.dirty = true;
  updateDriveSyncBadge('pending');
  clearTimeout(driveSyncTimer);
  driveSyncTimer = setTimeout(() => {
    syncToDriveNow();
  }, delayMs);
}

let lastPullAt = 0;

async function pullAndMergeFromDrive({ quiet = true } = {}) {
  if (!activeDriveContext || !docState) return false;
  const ctx = activeDriveContext;
  if (ctx.syncing || !driveClient.isSignedIn(settings.googleClientId)) return false;

  const now = Date.now();
  if (quiet && now - lastPullAt < 10_000) return false;
  lastPullAt = now;

  try {
    const baseName = getBaseFileName(ctx.fileName);
    const jsonName = `${baseName}.philopdf.json`;
    const foundJson = ctx.jsonFileId
      ? { id: ctx.jsonFileId }
      : await driveClient.findCompanionFile(jsonName, ctx.parentFolderId).catch(() => null);
    if (!foundJson?.id) return false;
    ctx.jsonFileId = foundJson.id;

    const remoteText = await driveClient.downloadTextFile(foundJson.id);
    const remote = parseProjectJSON(remoteText);
    const beforeUpdated = docState.updatedAt;
    const beforeCount = `${(docState.annotations || []).length}|${(docState.blocks || []).length}|${docState.lastPage}`;
    docState = mergeDocStates(docState, remote);
    const afterCount = `${(docState.annotations || []).length}|${(docState.blocks || []).length}|${docState.lastPage}`;
    const changed = docState.updatedAt !== beforeUpdated || beforeCount !== afterCount;

    if (changed) {
      saveDocState(docState);
      viewer.setAnnotations(docState.annotations);
      memoEditor.setState(docState, settings.citationStyle || 'jp_humanities');
      updateDocHeaderLabel();
      updateMobileMemoBadge();
      if (!quiet) showToast('Driveの最新メモ・引用を反映しました', 'success', 2200);
    }
    return changed;
  } catch (err) {
    if (err?.code === 'AUTH_EXPIRED') {
      updateDriveSyncBadge('error', '☁ 再ログインが必要');
    }
    return false;
  }
}

async function syncToDriveNow({ quiet = true, pullFirst = true } = {}) {
  if (!activeDriveContext || !docState) return;
  if (activeDriveContext.syncing) {
    activeDriveContext.dirty = true;
    return;
  }
  clearTimeout(driveSyncTimer);
  const ctx = activeDriveContext;
  ctx.syncing = true;
  ctx.dirty = false;
  updateDriveSyncBadge('syncing');

  try {
    if (!driveClient.isSignedIn(settings.googleClientId)) {
      const refreshed = await driveClient.trySilentRefresh(settings.googleClientId);
      if (!refreshed) {
        throw Object.assign(new Error('Google Drive のログイン期限が切れました。'), { code: 'AUTH_EXPIRED' });
      }
    }

    const baseName = getBaseFileName(ctx.fileName);
    const jsonName = `${baseName}.philopdf.json`;
    const mdName = `${baseName}_memo.md`;

    // Always pull & merge remote state before pushing so mobile/PC never overwrite each other (#7)
    if (pullFirst) {
      try {
        const remoteMeta = ctx.jsonFileId
          ? { id: ctx.jsonFileId }
          : await driveClient.findCompanionFile(jsonName, ctx.parentFolderId).catch(() => null);
        if (remoteMeta?.id) {
          ctx.jsonFileId = remoteMeta.id;
          const remoteText = await driveClient.downloadTextFile(remoteMeta.id).catch(() => null);
          if (remoteText) {
            const remote = parseProjectJSON(remoteText);
            docState = mergeDocStates(docState, remote);
            saveDocState(docState);
            viewer.setAnnotations(docState.annotations);
            memoEditor.setState(docState, settings.citationStyle || 'jp_humanities');
            updateDocHeaderLabel();
            updateMobileMemoBadge();
          }
        }
      } catch (pullErr) {
        if (pullErr?.code === 'AUTH_EXPIRED') throw pullErr;
        console.warn('Pull before push skipped:', pullErr);
      }
    }

    docState.updatedAt = new Date().toISOString();
    saveDocState(docState);

    const jsonContent = serializeDocForDrive(docState);
    const mdContent = compileMarkdown();

    const [jsonRes, mdRes] = await Promise.all([
      driveClient.upsertTextFile({
        existingFileId: ctx.jsonFileId,
        fileName: jsonName,
        parentFolderId: ctx.parentFolderId,
        mimeType: 'application/json; charset=utf-8',
        content: jsonContent,
      }),
      driveClient.upsertTextFile({
        existingFileId: ctx.mdFileId,
        fileName: mdName,
        parentFolderId: ctx.parentFolderId,
        mimeType: 'text/markdown; charset=utf-8',
        content: mdContent,
      }),
    ]);

    ctx.jsonFileId = jsonRes.id;
    ctx.mdFileId = mdRes.id;
    updateDriveSyncBadge('synced');
    if (!quiet) {
      showToast('Google Drive に双方向同期しました', 'success', 2200);
    }
  } catch (err) {
    ctx.dirty = true;
    console.warn('Drive sync failed:', err);
    if (err?.code === 'AUTH_EXPIRED') {
      updateDriveSyncBadge('error', '☁ 再ログインが必要');
      if (!quiet) showToast('Google Drive の再ログインが必要です。上の「☁ 再ログインが必要」を押してください。', 'error', 4800);
    } else {
      updateDriveSyncBadge('error', '☁ 同期失敗');
      if (!quiet) showToast(`Drive同期に失敗しました: ${err.message}`, 'error', 4800);
    }
  } finally {
    ctx.syncing = false;
  }
}

function scheduleSave() {
  if (!docState) return;
  docState.updatedAt = new Date().toISOString();
  els.saveStatus.textContent = '保存中…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const ok = saveDocState(docState);
    els.saveStatus.textContent = ok ? '自動保存済' : '保存失敗';
    memoEditor.updateMarkdownPreview(compileMarkdown());
    updateMobileMemoBadge();
  }, 300);
  scheduleDriveSync(1000);
}

function saveNow() {
  if (!docState) return;
  docState.updatedAt = new Date().toISOString();
  clearTimeout(saveTimer);
  const ok = saveDocState(docState);
  els.saveStatus.textContent = ok ? '自動保存済' : '保存失敗';
  memoEditor.updateMarkdownPreview(compileMarkdown());
  updateMobileMemoBadge();
  scheduleDriveSync(250);
}

function updateDocControlsEnabled(enabled) {
  [
    els.bibBtn,
    els.prevPageBtn,
    els.nextPageBtn,
    els.pageInput,
    els.zoomOutBtn,
    els.zoomInBtn,
    els.fitWidthBtn,
    els.addNoteBtn,
    els.insertPageLinkBtn,
  ].forEach((btn) => {
    btn.disabled = !enabled;
  });
}

function updateDocHeaderLabel() {
  if (!docState) {
    els.docTitleLabel.textContent = '書誌・引用';
    document.title = 'PhiloPDF Reader — 哲学研究PDFビューアー & メモ';
    return;
  }
  const title = (docState.bib?.title || docState.fileName || '無題の文献').trim();
  els.docTitleLabel.textContent = title;
  document.title = `${title} — PhiloPDF Reader`;
}

function setInteractionMode(mode) {
  currentMode = mode;
  viewer.setMode(mode);
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  els.annotateControls.hidden = mode !== 'annotate';
  if (mode === 'ocr' && !settings.apiKey) {
    showToast('APIキー未設定のため、PDF内部のテキスト層から抽出します（スキャンPDFは⚙でGemini APIキーを設定）', 'info', 4600);
  }
}

function setHighlightColor(color) {
  currentColor = color;
  document.querySelectorAll('[data-color]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.color === color);
  });
}

function generateId(prefix = 'ann') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

async function copyText(text, successMsg = 'コピーしました') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg, 'success', 2000);
  } catch {
    showToast('コピーに失敗しました。', 'error');
  }
}

async function copyRichText({ text, html }, successMsg = '書式付きでコピーしました') {
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      showToast(successMsg, 'success', 2200);
      return;
    }
  } catch {}
  await copyText(text, successMsg);
}

// ---- Delete with Undo & Tombstone (#7) ----
function deleteQuoteOrAnnotation(annId) {
  if (!docState || !annId) return;
  const annIndex = docState.annotations.findIndex((a) => a.id === annId);
  if (annIndex === -1) return;

  const removedAnn = docState.annotations[annIndex];
  const blockIndex = docState.blocks.findIndex((b) => b.kind === 'quote' && b.annotationId === annId);
  const removedBlock = blockIndex >= 0 ? docState.blocks[blockIndex] : null;

  docState.annotations.splice(annIndex, 1);
  if (blockIndex >= 0) docState.blocks.splice(blockIndex, 1);

  if (!Array.isArray(docState.deletedIds)) docState.deletedIds = [];
  if (!docState.deletedIds.includes(annId)) docState.deletedIds.push(annId);
  if (removedBlock && !docState.deletedIds.includes(removedBlock.id)) docState.deletedIds.push(removedBlock.id);

  if (activePopoverAnnId === annId) hidePopover();

  viewer.setAnnotations(docState.annotations);
  memoEditor.render();
  saveNow();

  const label = removedAnn.type === 'quote' ? '引用を削除しました' : '注釈を削除しました';
  showToast(label, 'info', 6000, {
    label: '元に戻す',
    onClick() {
      if (!docState) return;
      docState.deletedIds = (docState.deletedIds || []).filter((id) => id !== annId && id !== removedBlock?.id);
      docState.annotations.splice(Math.min(annIndex, docState.annotations.length), 0, removedAnn);
      if (removedBlock) {
        docState.blocks.splice(Math.min(blockIndex, docState.blocks.length), 0, removedBlock);
      }
      viewer.setAnnotations(docState.annotations);
      memoEditor.render();
      saveNow();
      showToast('元に戻しました', 'success', 1800);
    },
  });
}

// ---- Initialize Modules ----
const memoEditor = new MemoEditor({
  blocksContainer: els.memoBlocksContainer,
  markdownViewEl: els.memoMarkdownView,
  markdownOutputEl: els.memoMarkdownOutput,
  annotationListEl: els.annotationList,
  annotationCountEl: els.annotationCount,
  callbacks: {
    onContentChange() {
      scheduleSave();
    },
    onCopyText(text, msg) {
      copyText(text, msg);
    },
    onCopyRichText(payload, msg) {
      copyRichText(payload, msg);
    },
    onJumpToAnnotation(annId) {
      if (isMobileLayout()) setMobileTab('pdf');
      jumpToAnnotationInPdf(annId);
    },
    onJumpToPage(pageNum) {
      if (!viewer.pdfDoc) return;
      if (isMobileLayout()) setMobileTab('pdf');
      viewer.jumpToLocation({ page: pageNum });
    },
    onLocateInMemo(annId) {
      if (isMobileLayout()) setMobileTab('memo');
      const found = memoEditor.scrollToAnnotation(annId);
      if (!found) {
        showToast('この注釈の引用カードはまだ右側に追加されていません。', 'info');
      }
    },
    onDeleteQuote(_blockId, annId) {
      deleteQuoteOrAnnotation(annId);
    },
    onDeleteAnnotation(annId) {
      deleteQuoteOrAnnotation(annId);
    },
    onExitMarkdownView() {
      setMarkdownViewVisible(false);
    },
  },
});

const viewer = new PdfViewer({
  scrollContainer: els.pdfScrollContainer,
  pagesContainer: els.pdfPagesContainer,
  paneEl: els.pdfPane,
  callbacks: {
    onPageChange(page, total) {
      els.pageInput.value = String(page);
      els.pageInput.max = String(total);
      els.totalPagesLabel.textContent = String(total);
      if (docState && !suppressPageSave && docState.lastPage !== page) {
        docState.lastPage = page;
        scheduleSave();
      }
    },
    onZoomChange(scale) {
      els.zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    },
    onRegionSelected({ page, rect, points, excludeRects, mode, style }) {
      if (!docState) return;
      if (mode === 'ocr') {
        handleOcrRegion({ page, rect, points, excludeRects });
      } else if (mode === 'annotate') {
        handleAddHighlight({ page, rect, style });
      }
    },
    onAnnotationClick(ann, anchorEl) {
      openAnnotationPopover(ann, anchorEl);
    },
    onAnnotationDelete(ann) {
      deleteQuoteOrAnnotation(ann.id);
    },
  },
});

viewer.setMode(currentMode);

function setMarkdownViewVisible(show) {
  memoEditor.setShowingMarkdown(show, show ? compileMarkdown() : '');
  els.toggleMdViewBtn.setAttribute('aria-pressed', String(show));
  els.toggleMdViewBtn.classList.toggle('active', show);
}

// ---- PDF Loading ----
async function loadPdfFromBytes(uint8Array, fileName, { driveContext = null, remoteJsonText = null } = {}) {
  try {
    suppressPageSave = true;
    setBusy(true, 'PDFを読み込み中…');
    hidePopover();
    activeDriveContext = driveContext;
    updateDriveSyncBadge(driveContext ? 'synced' : 'hidden');

    const { fingerprint } = await viewer.loadFromBytes(uint8Array);
    docState = loadDocState(fingerprint, fileName);

    // If opened from Google Drive and a companion JSON exists, merge safely (#7)
    if (remoteJsonText) {
      try {
        const remote = parseProjectJSON(remoteJsonText);
        docState = mergeDocStates(docState, remote);
        saveDocState(docState);
      } catch (parseErr) {
        console.warn('Could not parse Drive companion JSON:', parseErr);
      }
    }

    viewer.setAnnotations(docState.annotations);
    memoEditor.setState(docState, settings.citationStyle || 'jp_humanities');
    setMarkdownViewVisible(false);
    els.emptyState.hidden = true;
    updateDocControlsEnabled(true);
    updateDocHeaderLabel();
    updateMobileMemoBadge();
    els.saveStatus.textContent = '自動保存済';

    if (isMobileLayout()) {
      setMobileTab('pdf');
      await viewer.fitWidth();
    }

    const resumePage = Number.parseInt(docState.lastPage ?? 1, 10) || 1;
    if (resumePage > 1 && resumePage <= viewer.numPages) {
      await viewer.jumpToLocation({ page: resumePage });
      const pp = getPrintedPage(resumePage, docState.bib);
      showToast(`前回の続き（p.${pp}）から再開しました`, 'info', 2800);
    } else {
      showToast(`「${fileName}」を開きました`, 'success', 2200);
    }
  } catch (err) {
    console.error(err);
    showToast(`PDFの読み込みに失敗しました: ${err.message}`, 'error', 5000);
  } finally {
    setTimeout(() => { suppressPageSave = false; }, 350);
    setBusy(false);
  }
}

async function handleFileSelect(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    showToast('PDFファイルを選択してください。', 'error');
    return;
  }
  const buf = await file.arrayBuffer();
  await loadPdfFromBytes(new Uint8Array(buf), file.name);
}

async function loadSamplePdf() {
  try {
    const res = await fetch('./samples/sample-philosophy.pdf');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    await loadPdfFromBytes(new Uint8Array(buf), 'sample-philosophy.pdf');
    if (docState && !docState.bib.author) {
      docState.bib.title = 'Philosophy Reading Excerpts';
      docState.bib.author = 'Aristotle / Kant';
      docState.bib.year = 'Sample';
      docState.bib.project = 'サンプル';
      saveNow();
      updateDocHeaderLabel();
      memoEditor.render();
    }
  } catch (err) {
    showToast(`サンプルPDFを読み込めませんでした: ${err.message}`, 'error');
  }
}

// ---- OCR & Annotation Handlers ----
async function extractTextForRegion(page, rect, preset, points = null, mask = null) {
  if (settings.apiKey) {
    const hasMask = mask && (mask.excludeRects?.length || 0) > 0;
    const imageBase64 = hasMask
      ? await viewer.cropRegionWithMaskAsPngBase64(page, rect, mask)
      : (Array.isArray(points) && points.length >= 3)
        ? await viewer.cropPolygonAsPngBase64(page, points)
        : await viewer.cropRegionAsPngBase64(page, rect);
    try {
      const result = await extractTextWithGemini({
        apiKey: settings.apiKey,
        model: settings.model,
        imageBase64,
        preset,
        onStatus: (msg) => setBusy(true, msg),
      });
      return {
        text: result.text,
        source: 'gemini',
        usedModel: result.usedModel,
        fellBack: result.fellBack,
      };
    } catch (err) {
      // Final RECITATION fallback: if PDF has embedded text layer, use it (#6)
      if (err?.code === 'RECITATION') {
        const nativeFallback = await viewer.extractNativeTextInRect(page, rect);
        if (nativeFallback) {
          return {
            text: nativeFallback,
            source: 'native-recitation',
            usedModel: '',
            fellBack: true,
          };
        }
      }
      throw err;
    }
  }

  const nativeText = await viewer.extractNativeTextInRect(page, rect);
  if (!nativeText) {
    throw new Error('この範囲にテキスト層が見つかりません。スキャンPDFの場合は設定（⚙）からGemini APIキーを入力してください。');
  }
  return { text: nativeText, source: 'native', usedModel: '', fellBack: false };
}

async function handleOcrRegion({ page, rect, points = null, excludeRects = [] }) {
  const preset = els.ocrPresetSelect.value || 'auto';
  try {
    setBusy(true, settings.apiKey ? 'Gemini Visionで抽出中…' : 'PDFテキスト層から抽出中…');
    const mask = excludeRects.length > 0 ? { excludeRects } : null;
    const { text, source, usedModel, fellBack } = await extractTextForRegion(page, rect, preset, points, mask);

    const now = new Date().toISOString();
    const annId = generateId('ann');
    const ann = {
      id: annId,
      type: 'quote',
      page,
      rect,
      points: (Array.isArray(points) && points.length >= 3) ? points : null,
      excludeRects: excludeRects.length > 0 ? excludeRects : null,
      color: 'blue',
      text,
      preset,
      createdAt: now,
      updatedAt: now,
    };

    docState.annotations.push(ann);
    viewer.setAnnotations(docState.annotations);
    memoEditor.addQuoteBlock(annId);

    const citation = formatInTextCitation(docState.bib, page, settings.citationStyle || 'jp_humanities');
    await copyRichText({
      text: `${toPlainText(text).trim()}\n— ${citation}`,
      html: toClipboardHtml(text, citation),
    }, source === 'native-recitation'
      ? '保護フィルタ回避のためPDF文字データから抽出＆コピーしました'
      : (source === 'gemini'
          ? (fellBack ? `混雑回避で ${usedModel} に切替し抽出＆コピーしました` : 'Gemini OCRで引用カードを追加＆コピーしました')
          : 'テキスト層で引用カードを追加＆コピーしました'));

    saveNow();
    if (isMobileLayout()) setMobileTab('memo');
  } catch (err) {
    console.error('OCR failed:', err);
    showToast(err.message || 'テキスト抽出に失敗しました。', 'error', 6200);
  } finally {
    setBusy(false);
  }
}

function handleAddHighlight({ page, rect, style = 'highlight' }) {
  const now = new Date().toISOString();
  const annId = generateId('ann');
  const ann = {
    id: annId,
    type: 'highlight',
    style: style || 'highlight',
    page,
    rect,
    color: currentColor,
    text: '',
    createdAt: now,
    updatedAt: now,
  };

  docState.annotations.push(ann);
  viewer.setAnnotations(docState.annotations);
  memoEditor.renderAnnotationList();
  saveNow();

  const pageEntry = viewer.pageEntries.get(page);
  const box = pageEntry?.annLayer?.querySelector(`[data-ann-id="${CSS.escape(annId)}"]`);
  if (box) {
    openAnnotationPopover(ann, box);
    els.popoverText.focus();
  }
}

function jumpToAnnotationInPdf(annId) {
  if (!docState || !viewer.pdfDoc) return;
  const ann = docState.annotations.find((a) => a.id === annId);
  if (!ann) {
    showToast('該当する注釈が見つかりません。', 'info');
    return;
  }
  viewer.jumpToLocation({ page: ann.page, rect: ann.rect, annotationId: ann.id });
}

// ---- Annotation Popover ----
function openAnnotationPopover(ann, anchorEl) {
  activePopoverAnnId = ann.id;
  const pp = getPrintedPage(ann.page, docState?.bib);
  els.popoverBadge.textContent = ann.type === 'quote' ? '引用' : '注釈';
  els.popoverPage.textContent = `p.${pp} (PDF ${ann.page})`;
  els.popoverText.value = ann.text || '';

  document.querySelectorAll('[data-pop-color]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.popColor === (ann.color || 'yellow'));
  });

  els.popover.hidden = false;
  const rect = anchorEl.getBoundingClientRect();
  const popRect = els.popover.getBoundingClientRect();

  let left = rect.right + 10;
  let top = rect.top;
  if (left + popRect.width > window.innerWidth - 12) {
    left = Math.max(12, rect.left - popRect.width - 10);
  }
  if (left < 12) {
    left = Math.max(12, Math.min(window.innerWidth - popRect.width - 12, rect.left));
  }
  if (top + popRect.height > window.innerHeight - 12) {
    top = Math.max(12, window.innerHeight - popRect.height - 12);
  }
  top = Math.max(12, top);

  els.popover.style.left = `${left}px`;
  els.popover.style.top = `${top}px`;
}

function hidePopover() {
  activePopoverAnnId = null;
  els.popover.hidden = true;
}

function getActiveAnnotation() {
  if (!docState || !activePopoverAnnId) return null;
  return docState.annotations.find((a) => a.id === activePopoverAnnId) || null;
}

els.popoverCloseBtn.addEventListener('click', hidePopover);

els.popoverText.addEventListener('input', () => {
  const ann = getActiveAnnotation();
  if (!ann) return;
  ann.text = els.popoverText.value;
  viewer.renderAnnotationsForPage(ann.page);
  memoEditor.render();
  scheduleSave();
});

document.querySelectorAll('[data-pop-color]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const ann = getActiveAnnotation();
    if (!ann) return;
    ann.color = btn.dataset.popColor;
    document.querySelectorAll('[data-pop-color]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    viewer.renderAnnotationsForPage(ann.page);
    memoEditor.render();
    saveNow();
  });
});

els.popoverJumpMemoBtn.addEventListener('click', () => {
  const ann = getActiveAnnotation();
  if (!ann) return;
  if (isMobileLayout()) setMobileTab('memo');
  const found = memoEditor.scrollToAnnotation(ann.id);
  if (!found) {
    memoEditor.addQuoteBlock(ann.id);
    saveNow();
    showToast('右側に引用カードを追加しました', 'info', 2000);
  }
  hidePopover();
});

els.popoverCopyBtn.addEventListener('click', () => {
  const ann = getActiveAnnotation();
  if (!ann) return;
  const text = (ann.text || '').trim();
  if (!text) {
    showToast('コピーするテキストがありません。', 'info');
    return;
  }
  copyText(text, 'テキストをコピーしました');
});

els.popoverReOcrBtn.addEventListener('click', async () => {
  const ann = getActiveAnnotation();
  if (!ann) return;
  try {
    setBusy(true, 'OCRを再実行中…');
    const preset = els.ocrPresetSelect.value || ann.preset || 'auto';
    const mask = ann.excludeRects?.length ? { excludeRects: ann.excludeRects } : null;
    const { text, usedModel, fellBack } = await extractTextForRegion(ann.page, ann.rect, preset, ann.points || null, mask);
    ann.text = text;
    ann.preset = preset;
    ann.updatedAt = new Date().toISOString();
    els.popoverText.value = text;
    viewer.renderAnnotationsForPage(ann.page);
    memoEditor.render();
    saveNow();
    showToast(fellBack ? `${usedModel} でOCRテキストを更新しました` : 'OCRテキストを更新しました', 'success', 2200);
  } catch (err) {
    showToast(err.message || 'OCR再実行に失敗しました。', 'error', 5000);
  } finally {
    setBusy(false);
  }
});

els.popoverDeleteBtn.addEventListener('click', () => {
  const ann = getActiveAnnotation();
  if (!ann) return;
  deleteQuoteOrAnnotation(ann.id);
});

document.addEventListener('click', (e) => {
  if (els.popover.hidden) return;
  if (els.popover.contains(e.target)) return;
  if (e.target.closest('.pdf-ann-box')) return;
  hidePopover();
});

// ---- Toolbar Wiring ----
els.pdfFileInput.addEventListener('change', (e) => {
  handleFileSelect(e.target.files?.[0]);
  e.target.value = '';
});
els.emptyFileInput.addEventListener('change', (e) => {
  handleFileSelect(e.target.files?.[0]);
  e.target.value = '';
});
els.loadSampleBtn.addEventListener('click', loadSamplePdf);

els.prevPageBtn.addEventListener('click', () => {
  if (!viewer.pdfDoc) return;
  viewer.jumpToLocation({ page: Math.max(1, viewer.currentPage - 1) });
});
els.nextPageBtn.addEventListener('click', () => {
  if (!viewer.pdfDoc) return;
  viewer.jumpToLocation({ page: Math.min(viewer.numPages, viewer.currentPage + 1) });
});
els.pageInput.addEventListener('change', () => {
  if (!viewer.pdfDoc) return;
  const p = Number.parseInt(els.pageInput.value, 10);
  if (Number.isFinite(p)) viewer.jumpToLocation({ page: p });
});

els.zoomOutBtn.addEventListener('click', () => viewer.setScale(viewer.scale - 0.15));
els.zoomInBtn.addEventListener('click', () => viewer.setScale(viewer.scale + 0.15));
els.fitWidthBtn.addEventListener('click', () => viewer.fitWidth());

document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setInteractionMode(btn.dataset.mode));
});
document.querySelectorAll('[data-color]').forEach((btn) => {
  btn.addEventListener('click', () => setHighlightColor(btn.dataset.color));
});

els.annotateStyleSelect.addEventListener('change', () => {
  viewer.setAnnotationStyle(els.annotateStyleSelect.value);
});

els.ocrPresetSelect.addEventListener('change', () => {
  settings.ocrPreset = els.ocrPresetSelect.value;
  saveSettings(settings);
});

els.citationStyleSelect.addEventListener('change', () => {
  settings.citationStyle = els.citationStyleSelect.value;
  saveSettings(settings);
  memoEditor.setCitationStyle(settings.citationStyle);
  memoEditor.updateMarkdownPreview(compileMarkdown());
});

els.themeToggleBtn.addEventListener('click', () => {
  settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
  applyTheme(settings.theme);
  saveSettings(settings);
});

// Memo Pane controls
els.addNoteBtn.addEventListener('click', () => memoEditor.addNoteBlock());
els.insertPageLinkBtn.addEventListener('click', () => {
  if (!docState || !viewer.pdfDoc) return;
  const pp = getPrintedPage(viewer.currentPage, docState.bib);
  memoEditor.addPageLink(viewer.currentPage, pp);
});
els.toggleAnnotationsBtn.addEventListener('click', () => {
  const nextHidden = !els.annotationDrawer.hidden;
  els.annotationDrawer.hidden = nextHidden;
  els.toggleAnnotationsBtn.setAttribute('aria-expanded', String(!nextHidden));
});
els.toggleMdViewBtn.addEventListener('click', () => {
  setMarkdownViewVisible(els.memoMarkdownView.hidden);
});
els.closeMdViewBtn.addEventListener('click', () => setMarkdownViewVisible(false));
els.copyCompiledMdBtn.addEventListener('click', () => {
  copyText(compileMarkdown(), 'Markdownをコピーしました');
});

// ---- Export Dropdown ----
els.exportMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextHidden = !els.exportMenu.hidden;
  els.exportMenu.hidden = nextHidden;
  els.exportMenuBtn.setAttribute('aria-expanded', String(!nextHidden));
});

document.addEventListener('click', (e) => {
  if (!els.exportMenu.hidden && !els.exportMenu.contains(e.target) && e.target !== els.exportMenuBtn) {
    els.exportMenu.hidden = true;
    els.exportMenuBtn.setAttribute('aria-expanded', 'false');
  }
});

function exportMarkdownDownload() {
  if (!docState) {
    showToast('PDFを開いてから書き出してください。', 'info');
    return;
  }
  const md = compileMarkdown();
  const baseName = (docState.bib?.title || docState.fileName || 'notes')
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '_');
  downloadTextFile(`${baseName}_memo.md`, md, 'text/markdown;charset=utf-8');
  showToast('NotebookLM用Markdownを保存しました', 'success', 2400);
}

els.exportMenu.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-export]');
  if (!btn) return;
  els.exportMenu.hidden = true;
  els.exportMenuBtn.setAttribute('aria-expanded', 'false');

  if (!docState) {
    showToast('先にPDFファイルを開いてください。', 'info');
    return;
  }
  const action = btn.dataset.export;
  try {
    if (action === 'md-download') {
      exportMarkdownDownload();
    } else if (action === 'md-copy') {
      await copyText(compileMarkdown(), 'Markdownをコピーしました');
    } else if (action === 'pdf-annotated') {
      setBusy(true, '注釈付きPDFを生成中…');
      await exportAnnotatedPdf({
        rawBytes: viewer.getRawBytesCopy(),
        annotations: docState.annotations,
        fileName: docState.fileName,
      });
      showToast('注釈付きPDFを保存しました', 'success', 2500);
    } else if (action === 'json-export') {
      exportProjectJSON(docState);
      showToast('プロジェクトJSONを保存しました', 'success', 2200);
    }
  } catch (err) {
    console.error(err);
    showToast(`書き出しに失敗しました: ${err.message}`, 'error', 4800);
  } finally {
    setBusy(false);
  }
});

els.jsonImportInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  els.exportMenu.hidden = true;
  if (!file) return;
  if (!docState) {
    showToast('先に元のPDFを開いてからJSONを読み込んでください。', 'info');
    return;
  }
  try {
    const text = await file.text();
    const imported = parseProjectJSON(text);
    docState.bib = { ...docState.bib, ...imported.bib };
    docState.annotations = imported.annotations;
    docState.blocks = imported.blocks;
    viewer.setAnnotations(docState.annotations);
    memoEditor.setState(docState, settings.citationStyle || 'jp_humanities');
    updateDocHeaderLabel();
    saveNow();
    showToast('プロジェクトJSONを読み込みました', 'success', 2400);
  } catch (err) {
    showToast(`JSON読込に失敗しました: ${err.message}`, 'error', 4800);
  }
});

// ---- Modals Helpers ----
function openModal(id) {
  const el = $(id);
  if (el) el.hidden = false;
}
function closeModal(id) {
  const el = $(id);
  if (el) el.hidden = true;
}

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
});
[els.settingsModal, els.bibModal, els.driveModal].forEach((backdrop) => {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.hidden = true;
  });
});

// ---- Mobile Tab Bar ----
document.querySelectorAll('#mobileTabBar [data-mobile-tab]').forEach((btn) => {
  btn.addEventListener('click', () => setMobileTab(btn.dataset.mobileTab));
});

// ---- Google Drive Integration ----
function formatBytes(sizeStr) {
  const n = Number(sizeStr);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateJa(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    return '';
  }
}

function renderDriveBreadcrumbs() {
  if (driveTab !== 'browse') {
    els.driveBreadcrumbs.hidden = true;
    return;
  }
  els.driveBreadcrumbs.hidden = false;
  els.driveBreadcrumbs.innerHTML = '';
  driveBreadcrumbs.forEach((crumb, idx) => {
    if (idx > 0) {
      const sep = document.createElement('span');
      sep.className = 'drive-crumb-sep';
      sep.textContent = '›';
      els.driveBreadcrumbs.appendChild(sep);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drive-crumb';
    btn.textContent = crumb.name;
    btn.addEventListener('click', () => {
      driveBreadcrumbs = driveBreadcrumbs.slice(0, idx + 1);
      refreshDriveList();
    });
    els.driveBreadcrumbs.appendChild(btn);
  });
}

function renderDriveFileItems(items) {
  els.driveFileList.innerHTML = '';
  if (!items || items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'annotation-empty';
    empty.textContent = '表示できるPDF・フォルダが見つかりませんでした。';
    els.driveFileList.appendChild(empty);
    return;
  }

  for (const item of items) {
    const isFolder = item.mimeType === 'application/vnd.google-apps.folder';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drive-item';

    const icon = document.createElement('span');
    icon.className = 'drive-item-icon';
    icon.textContent = isFolder ? '📁' : '📄';

    const body = document.createElement('div');
    body.className = 'drive-item-body';
    const name = document.createElement('div');
    name.className = 'drive-item-name';
    name.textContent = item.name || '無題';
    const meta = document.createElement('div');
    meta.className = 'drive-item-meta';
    meta.textContent = isFolder
      ? 'フォルダ'
      : [formatDateJa(item.modifiedTime), formatBytes(item.size)].filter(Boolean).join(' / ');
    body.append(name, meta);

    btn.append(icon, body);
    btn.addEventListener('click', () => {
      if (isFolder) {
        driveTab = 'browse';
        updateDriveTabButtons();
        driveBreadcrumbs.push({ id: item.id, name: item.name });
        refreshDriveList();
      } else {
        openPdfFromDrive(item);
      }
    });
    els.driveFileList.appendChild(btn);
  }
}

function updateDriveTabButtons() {
  document.querySelectorAll('[data-drive-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.driveTab === driveTab);
  });
}

async function refreshDriveList(searchQuery = '') {
  els.driveModalStatus.textContent = 'Google Drive を読み込み中…';
  els.driveFileList.innerHTML = '';
  renderDriveBreadcrumbs();
  try {
    let items = [];
    if (searchQuery) {
      items = await driveClient.searchPdfs(searchQuery);
      els.driveModalStatus.textContent = `検索結果: ${items.length} 件`;
    } else if (driveTab === 'recent') {
      items = await driveClient.listRecentPdfs(30);
      els.driveModalStatus.textContent = `最近のPDF: ${items.length} 件`;
    } else {
      const folder = driveBreadcrumbs[driveBreadcrumbs.length - 1];
      items = await driveClient.listFolder(folder.id);
      els.driveModalStatus.textContent = `${folder.name}: ${items.length} 件`;
    }
    renderDriveFileItems(items);
  } catch (err) {
    els.driveModalStatus.textContent = err.message || 'Drive の読み込みに失敗しました。';
    if (err?.code === 'AUTH_EXPIRED') {
      closeModal('driveModal');
      showToast('ログイン期限が切れました。もう一度「Driveから開く」を押してください。', 'info', 4000);
    }
  }
}

async function openDriveBrowser() {
  if (!settings.googleClientId) {
    els.apiKeyInput.value = settings.apiKey || '';
    els.modelInput.value = settings.model || 'gemini-2.5-flash';
    els.googleClientIdInput.value = '';
    els.currentOriginText.textContent = window.location.origin;
    els.settingsDriveStatus.textContent = 'Google Drive 未設定';
    els.driveSignOutBtn.hidden = true;
    openModal('settingsModal');
    els.googleClientIdInput.focus();
    showToast('先に設定（⚙）で Google OAuth クライアントID を入力してください。', 'info', 4500);
    return;
  }

  try {
    setBusy(true, 'Google アカウントでログイン中…');
    const { userEmail } = await driveClient.signIn(settings.googleClientId);
    els.driveAccountLabel.textContent = userEmail ? `接続中: ${userEmail}` : 'Google Drive 接続中';
    els.driveSearchInput.value = '';
    driveTab = 'recent';
    updateDriveTabButtons();
    openModal('driveModal');
    await refreshDriveList();
  } catch (err) {
    showToast(err.message || 'Google ログインに失敗しました。', 'error', 5200);
  } finally {
    setBusy(false);
  }
}

async function openPdfFromDrive(fileItem) {
  closeModal('driveModal');
  setBusy(true, `Driveから「${fileItem.name}」を取得中…`);
  try {
    const parentFolderId = Array.isArray(fileItem.parents) ? fileItem.parents[0] || null : null;
    const baseName = getBaseFileName(fileItem.name);
    const jsonName = `${baseName}.philopdf.json`;
    const mdName = `${baseName}_memo.md`;

    const [pdfBytes, jsonMeta, mdMeta] = await Promise.all([
      driveClient.downloadPdfBytes(fileItem.id),
      driveClient.findCompanionFile(jsonName, parentFolderId).catch(() => null),
      driveClient.findCompanionFile(mdName, parentFolderId).catch(() => null),
    ]);

    let remoteJsonText = null;
    if (jsonMeta?.id) {
      remoteJsonText = await driveClient.downloadTextFile(jsonMeta.id).catch(() => null);
    }

    const driveContext = {
      fileId: fileItem.id,
      fileName: fileItem.name,
      parentFolderId,
      jsonFileId: jsonMeta?.id || null,
      mdFileId: mdMeta?.id || null,
      syncing: false,
      dirty: false,
    };

    await loadPdfFromBytes(pdfBytes, fileItem.name, { driveContext, remoteJsonText });
  } catch (err) {
    console.error(err);
    showToast(`Google Drive からPDFを開けませんでした: ${err.message}`, 'error', 5200);
    setBusy(false);
  }
}

els.driveOpenBtn.addEventListener('click', openDriveBrowser);
els.emptyDriveBtn.addEventListener('click', openDriveBrowser);
els.driveSyncBtn.addEventListener('click', async () => {
  if (!activeDriveContext) return;
  if (!driveClient.isSignedIn(settings.googleClientId)) {
    try {
      await driveClient.signIn(settings.googleClientId);
    } catch (err) {
      showToast(err.message || '再ログインに失敗しました。', 'error');
      return;
    }
  }
  syncToDriveNow({ quiet: false });
});

document.querySelectorAll('[data-drive-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    driveTab = btn.dataset.driveTab;
    updateDriveTabButtons();
    els.driveSearchInput.value = '';
    if (driveTab === 'browse') {
      driveBreadcrumbs = [{ id: 'root', name: 'マイドライブ' }];
    }
    refreshDriveList();
  });
});

els.driveSearchBtn.addEventListener('click', () => {
  refreshDriveList(els.driveSearchInput.value.trim());
});
els.driveSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    refreshDriveList(els.driveSearchInput.value.trim());
  }
});
els.driveRefreshBtn.addEventListener('click', () => {
  refreshDriveList(els.driveSearchInput.value.trim());
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && activeDriveContext?.dirty) {
    syncToDriveNow({ quiet: true, pullFirst: false });
  } else if (document.visibilityState === 'visible' && activeDriveContext) {
    pullAndMergeFromDrive({ quiet: true });
  }
});

window.addEventListener('focus', () => {
  if (activeDriveContext) {
    pullAndMergeFromDrive({ quiet: true });
  }
});

// ---- Settings Modal ----
els.settingsBtn.addEventListener('click', () => {
  els.apiKeyInput.value = settings.apiKey || '';
  els.apiKeyInput.type = 'password';
  els.toggleApiKeyVisBtn.textContent = '表示';
  els.modelInput.value = settings.model || 'gemini-2.5-flash';
  els.modelSelect.hidden = true;
  els.googleClientIdInput.value = settings.googleClientId || '';
  els.currentOriginText.textContent = window.location.origin;
  els.settingsStorageStatus.textContent = `保存先URL: ${window.location.origin}（二重保存有効）`;
  const signedIn = driveClient.isSignedIn(settings.googleClientId);
  els.settingsDriveStatus.textContent = signedIn
    ? `ログイン中: ${driveClient.getUserEmail() || 'Google アカウント'}`
    : (driveClient.getUserEmail() ? `前回ログイン: ${driveClient.getUserEmail()}（再接続待ち）` : (settings.googleClientId ? 'Google Drive 未ログイン' : 'OAuth クライアントID未設定'));
  els.driveSignOutBtn.hidden = !signedIn && !driveClient.getUserEmail();
  openModal('settingsModal');
});

els.exportSettingsBtn.addEventListener('click', () => {
  exportSettingsJSON(settings);
  showToast('設定ファイルを保存しました（大切に保管してください）', 'success', 2600);
});

els.importSettingsInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const parsed = parseSettingsJSON(await file.text());
    settings = { ...settings, ...parsed };
    const ok = saveSettings(settings);
    els.apiKeyInput.value = settings.apiKey || '';
    els.modelInput.value = settings.model || 'gemini-2.5-flash';
    els.googleClientIdInput.value = settings.googleClientId || '';
    showToast(ok ? '設定を読み込んで保存しました' : '読込完了（ただしブラウザ保存に失敗しました）', ok ? 'success' : 'error', 3200);
  } catch (err) {
    showToast(`設定読込に失敗しました: ${err.message}`, 'error', 4200);
  }
});

els.copyOriginBtn.addEventListener('click', () => {
  copyText(window.location.origin, 'URLをコピーしました');
});

els.driveSignOutBtn.addEventListener('click', () => {
  driveClient.signOut();
  els.settingsDriveStatus.textContent = 'サインアウトしました';
  els.driveSignOutBtn.hidden = true;
  if (activeDriveContext) {
    updateDriveSyncBadge('error', '☁ 再ログインが必要');
  }
  showToast('Google Drive からサインアウトしました', 'info', 2200);
});

els.toggleApiKeyVisBtn.addEventListener('click', () => {
  const isPw = els.apiKeyInput.type === 'password';
  els.apiKeyInput.type = isPw ? 'text' : 'password';
  els.toggleApiKeyVisBtn.textContent = isPw ? '隠す' : '表示';
});

els.fetchModelsBtn.addEventListener('click', async () => {
  const key = els.apiKeyInput.value.trim();
  els.fetchModelsBtn.disabled = true;
  els.modelFetchStatus.textContent = '画像対応モデル一覧を取得中…';
  try {
    const models = await listAvailableModels(key);
    if (models.length === 0) {
      els.modelFetchStatus.textContent = '利用可能な画像対応Geminiモデルが見つかりませんでした。';
      return;
    }
    els.modelOptions.innerHTML = '';
    els.modelSelect.innerHTML = '';
    for (const m of models) {
      const dlOpt = document.createElement('option');
      dlOpt.value = m.id;
      dlOpt.textContent = m.displayName;
      els.modelOptions.appendChild(dlOpt);

      const selOpt = document.createElement('option');
      selOpt.value = m.id;
      selOpt.textContent = `${m.id} (${m.displayName})`;
      els.modelSelect.appendChild(selOpt);
    }
    els.modelSelect.hidden = false;
    if (models.some((m) => m.id === els.modelInput.value.trim())) {
      els.modelSelect.value = els.modelInput.value.trim();
    } else {
      els.modelSelect.value = models[0].id;
    }
    els.modelFetchStatus.textContent = `${models.length} 件の画像対応モデルを取得しました（TTS/音声専用は除外済）。`;
  } catch (err) {
    els.modelFetchStatus.textContent = err.message;
  } finally {
    els.fetchModelsBtn.disabled = false;
  }
});

els.modelSelect.addEventListener('change', () => {
  els.modelInput.value = els.modelSelect.value;
});

els.saveSettingsBtn.addEventListener('click', () => {
  settings.apiKey = els.apiKeyInput.value.trim();
  settings.model = els.modelInput.value.trim() || 'gemini-2.5-flash';
  settings.googleClientId = els.googleClientIdInput.value.trim();
  const ok = saveSettings(settings);
  if (!ok) {
    showToast('ブラウザの保存領域に書き込めませんでした（プライベートモード・容量制限をご確認ください）', 'error', 5200);
    return;
  }
  closeModal('settingsModal');
  showToast('設定を保存しました（localStorage + IndexedDB 二重保存済）', 'success', 2400);
});

// ---- Zotero-style Bibliography Modal ----
function fillBibForm(bib) {
  els.bibItemTypeSelect.value = bib.itemType || 'book';
  els.bibProjectInput.value = bib.project || '';
  els.bibTitleInput.value = bib.title || '';
  els.bibAuthorInput.value = bib.author || '';
  els.bibTranslatorInput.value = bib.translator || '';
  els.bibYearInput.value = bib.year || '';
  els.bibPublisherInput.value = bib.publisher || '';
  els.bibPageOffsetInput.value = String(bib.pageOffset ?? 0);
  els.bibJournalInput.value = bib.journal || '';
  els.bibBookTitleInput.value = bib.bookTitle || '';
  els.bibEditorInput.value = bib.editor || '';
  els.bibVolumeInput.value = bib.volume || '';
  els.bibIssueInput.value = bib.issue || '';
  els.bibPagesInput.value = bib.pages || '';
  els.bibPlaceInput.value = bib.place || '';
  els.bibDoiInput.value = bib.doi || '';
  els.bibIsbnInput.value = bib.isbn || '';
  updateBibPreviews();
}

function readBibForm() {
  return {
    itemType: els.bibItemTypeSelect.value || 'book',
    project: els.bibProjectInput.value.trim(),
    title: els.bibTitleInput.value.trim(),
    author: els.bibAuthorInput.value.trim(),
    translator: els.bibTranslatorInput.value.trim(),
    year: els.bibYearInput.value.trim(),
    publisher: els.bibPublisherInput.value.trim(),
    pageOffset: Number.parseInt(els.bibPageOffsetInput.value, 10) || 0,
    journal: els.bibJournalInput.value.trim(),
    bookTitle: els.bibBookTitleInput.value.trim(),
    editor: els.bibEditorInput.value.trim(),
    volume: els.bibVolumeInput.value.trim(),
    issue: els.bibIssueInput.value.trim(),
    pages: els.bibPagesInput.value.trim(),
    place: els.bibPlaceInput.value.trim(),
    doi: els.bibDoiInput.value.trim(),
    isbn: els.bibIsbnInput.value.trim(),
  };
}

function updateBibPreviews() {
  const draft = readBibForm();
  const style = els.bibPreviewStyleSelect.value || settings.citationStyle || 'jp_humanities';
  const curPage = viewer.pdfDoc ? viewer.currentPage : 1;
  els.bibInTextPreview.textContent = formatInTextCitation(draft, curPage, style);
  els.bibRefPreview.textContent = formatReferenceEntry(draft, style) || '（書名・著者などを入力してください）';
}

function renderSearchResults(container, results, onPick) {
  container.innerHTML = '';
  if (!results || results.length === 0) {
    container.hidden = true;
    return;
  }
  for (const r of results) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bib-result-item';
    const label = document.createElement('span');
    label.textContent = r.label;
    const src = document.createElement('span');
    src.className = 'bib-result-source';
    src.textContent = r.source;
    btn.append(label, src);
    btn.addEventListener('click', () => onPick(r.bib));
    container.appendChild(btn);
  }
  container.hidden = false;
}

els.bibBtn.addEventListener('click', () => {
  if (!docState) return;
  els.bibSearchInput.value = docState.bib?.doi || docState.bib?.isbn || docState.bib?.title || '';
  els.bibSearchStatus.textContent = '';
  els.bibSearchResults.hidden = true;
  els.bibPreviewStyleSelect.value = settings.citationStyle || 'jp_humanities';
  fillBibForm(docState.bib || createEmptyBib(''));
  openModal('bibModal');
});

[
  els.bibItemTypeSelect,
  els.bibTitleInput,
  els.bibAuthorInput,
  els.bibTranslatorInput,
  els.bibYearInput,
  els.bibPublisherInput,
  els.bibPageOffsetInput,
  els.bibJournalInput,
  els.bibBookTitleInput,
  els.bibEditorInput,
  els.bibVolumeInput,
  els.bibIssueInput,
  els.bibPagesInput,
  els.bibPlaceInput,
  els.bibDoiInput,
  els.bibIsbnInput,
  els.bibPreviewStyleSelect,
].forEach((el) => {
  el.addEventListener('input', updateBibPreviews);
  el.addEventListener('change', updateBibPreviews);
});

els.copyInTextBtn.addEventListener('click', () => {
  copyText(els.bibInTextPreview.textContent, '本文引用をコピーしました');
});
els.copyRefBtn.addEventListener('click', () => {
  copyText(els.bibRefPreview.textContent, '参考文献表記をコピーしました');
});

els.bibSearchBtn.addEventListener('click', async () => {
  const q = els.bibSearchInput.value.trim();
  if (!q) {
    els.bibSearchStatus.textContent = 'DOI・ISBN・タイトルを入力してください。';
    return;
  }
  els.bibSearchBtn.disabled = true;
  els.bibSearchStatus.textContent = 'Crossref / OpenBD / Google Books で検索中…';
  els.bibSearchResults.hidden = true;
  try {
    const results = await searchOnlineMetadata(q);
    if (results.length === 0) {
      els.bibSearchStatus.textContent = '候補が見つかりませんでした。別のキーワードやISBN/DOIを試してください。';
      return;
    }
    els.bibSearchStatus.textContent = `${results.length} 件の候補が見つかりました。クリックで自動入力します。`;
    renderSearchResults(els.bibSearchResults, results, (pickedBib) => {
      const current = readBibForm();
      fillBibForm({
        ...current,
        ...pickedBib,
        project: current.project,
        pageOffset: current.pageOffset,
      });
      els.bibSearchResults.hidden = true;
      els.bibSearchStatus.textContent = '書誌情報を自動入力しました。内容を確認して「書誌情報を保存」を押してください。';
    });
  } catch (err) {
    els.bibSearchStatus.textContent = err.message || '検索に失敗しました。';
  } finally {
    els.bibSearchBtn.disabled = false;
  }
});

els.bibAiExtractBtn.addEventListener('click', async () => {
  if (!viewer.pdfDoc) return;
  if (!settings.apiKey) {
    els.bibSearchStatus.textContent = '先に設定（⚙）でGemini APIキーを入力してください。';
    return;
  }
  els.bibAiExtractBtn.disabled = true;
  els.bibSearchStatus.textContent = `PDF ${viewer.currentPage}ページ目をGeminiで解析中…`;
  try {
    const imgB64 = await viewer.renderPageAsPngBase64(viewer.currentPage);
    const { bib, usedModel, fellBack } = await extractBibliographyWithGemini({
      apiKey: settings.apiKey,
      model: settings.model,
      imageBase64: imgB64,
      onStatus: (msg) => { els.bibSearchStatus.textContent = msg; },
    });
    const current = readBibForm();
    // Merge only non-empty extracted fields so we don't wipe existing good data
    const merged = { ...current };
    for (const [k, v] of Object.entries(bib)) {
      if (v) merged[k] = v;
    }
    fillBibForm(merged);
    els.bibSearchStatus.textContent = fellBack
      ? `${usedModel} で自動抽出しました。内容を確認して保存してください。`
      : 'AIで書誌情報を自動抽出しました。内容を確認して保存してください。';
  } catch (err) {
    els.bibSearchStatus.textContent = err.message || 'AI自動取得に失敗しました。';
  } finally {
    els.bibAiExtractBtn.disabled = false;
  }
});

els.bibPdfMetaBtn.addEventListener('click', async () => {
  if (!viewer.pdfDoc) return;
  const meta = await viewer.getPdfMetadata();
  const current = readBibForm();
  const changed = meta.title || meta.author || meta.year;
  if (!changed) {
    els.bibSearchStatus.textContent = 'このPDFには内蔵メタデータがありませんでした。';
    return;
  }
  fillBibForm({
    ...current,
    title: meta.title || current.title,
    author: meta.author || current.author,
    year: meta.year || current.year,
  });
  els.bibSearchStatus.textContent = 'PDF内蔵情報から入力しました。';
});

els.saveBibBtn.addEventListener('click', () => {
  if (!docState) return;
  docState.bib = readBibForm();
  updateDocHeaderLabel();
  memoEditor.render();
  saveNow();
  closeModal('bibModal');
  showToast('書誌情報を保存しました（全引用カードに反映済）', 'success', 2200);
});

// ---- Drag & Drop PDF ----
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
  dragDepth++;
  els.pdfDropOverlay.hidden = false;
});
window.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) els.pdfDropOverlay.hidden = true;
});
window.addEventListener('drop', (e) => {
  dragDepth = 0;
  els.pdfDropOverlay.hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  e.preventDefault();
  handleFileSelect(file);
});

// ---- Split Pane Resizer ----
let resizing = false;
els.splitResizer.addEventListener('pointerdown', (e) => {
  resizing = true;
  els.splitResizer.classList.add('dragging');
  els.splitResizer.setPointerCapture(e.pointerId);
});
els.splitResizer.addEventListener('pointermove', (e) => {
  if (!resizing) return;
  const rect = els.workspace.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = ((e.clientX - rect.left) / rect.width) * 100;
  const clamped = Math.max(22, Math.min(78, ratio));
  els.workspace.style.setProperty('--left-width', `${clamped}%`);
});
const stopResize = (e) => {
  if (!resizing) return;
  resizing = false;
  els.splitResizer.classList.remove('dragging');
  try { els.splitResizer.releasePointerCapture(e.pointerId); } catch {}
  const val = parseFloat(getComputedStyle(els.workspace).getPropertyValue('--left-width'));
  if (Number.isFinite(val)) saveSplitRatio(val);
};
els.splitResizer.addEventListener('pointerup', stopResize);
els.splitResizer.addEventListener('pointercancel', stopResize);

// ---- Keyboard Shortcuts ----
document.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName?.toLowerCase();
  const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;

  if (e.key === 'Escape') {
    if (viewer.cancelPendingSelection()) return;
    hidePopover();
    closeModal('settingsModal');
    closeModal('bibModal');
    closeModal('driveModal');
    els.exportMenu.hidden = true;
    return;
  }

  if (e.key === 'Enter' && !isTyping && viewer.hasPendingSelection()) {
    e.preventDefault();
    viewer.confirmPendingSelection();
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    exportMarkdownDownload();
    return;
  }

  if (isTyping) return;

  if (e.key === '1') setInteractionMode('view');
  else if (e.key === '2') setInteractionMode('ocr');
  else if (e.key === '3') setInteractionMode('annotate');
  else if (e.key === 'ArrowLeft' && viewer.pdfDoc) {
    e.preventDefault();
    viewer.jumpToLocation({ page: Math.max(1, viewer.currentPage - 1) });
  } else if (e.key === 'ArrowRight' && viewer.pdfDoc) {
    e.preventDefault();
    viewer.jumpToLocation({ page: Math.min(viewer.numPages, viewer.currentPage + 1) });
  }
});

// ---- Startup Persistence & Silent Drive Refresh (#2, #3) ----
(async () => {
  requestPersistentStorage();
  try {
    const { settings: loaded, restoredFromBackup } = await loadSettingsAsync();
    settings = loaded;
    applyTheme(settings.theme);
    els.ocrPresetSelect.value = settings.ocrPreset || 'auto';
    els.citationStyleSelect.value = settings.citationStyle || 'jp_humanities';
    if (restoredFromBackup) {
      showToast('バックアップ（IndexedDB）からAPIキー・設定を自動復元しました', 'success', 3400);
    }
    if (settings.googleClientId && driveClient.getUserEmail() && driveClient.isExpiringSoon()) {
      setTimeout(() => {
        driveClient.trySilentRefresh(settings.googleClientId);
      }, 1500);
    }
  } catch {}
})();
