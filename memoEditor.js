import { createBlockId, getPrintedPage } from './storage.js';
import { formatInTextCitation } from './citationManager.js';
import { renderRichQuoteHtml, toClipboardHtml, toPlainText } from './richText.js';

function autoResizeTextarea(el) {
  if (!el || el.hidden) return;
  el.style.height = 'auto';
  el.style.height = `${Math.max(el.scrollHeight, 36)}px`;
}

export class MemoEditor {
  constructor({
    blocksContainer,
    markdownViewEl,
    markdownOutputEl,
    annotationListEl,
    annotationCountEl,
    callbacks = {},
  }) {
    this.blocksContainer = blocksContainer;
    this.markdownViewEl = markdownViewEl;
    this.markdownOutputEl = markdownOutputEl;
    this.annotationListEl = annotationListEl;
    this.annotationCountEl = annotationCountEl;
    this.callbacks = callbacks;

    this.docState = null;
    this.citationStyle = 'jp_humanities';
    this.showingMarkdown = false;
    this.activeNoteBlockId = null;
  }

  setState(docState, citationStyle = 'jp_humanities') {
    this.docState = docState;
    this.citationStyle = citationStyle;
    if (docState && Array.isArray(docState.blocks)) {
      const firstNote = docState.blocks.find((b) => b.kind === 'note');
      this.activeNoteBlockId = firstNote ? firstNote.id : null;
    } else {
      this.activeNoteBlockId = null;
    }
    this.render();
  }

  setCitationStyle(style) {
    this.citationStyle = style;
    this.render();
  }

  setShowingMarkdown(show, compiledMarkdown = '') {
    this.showingMarkdown = !!show;
    this.blocksContainer.hidden = this.showingMarkdown;
    this.markdownViewEl.hidden = !this.showingMarkdown;
    if (this.showingMarkdown) {
      this.markdownOutputEl.value = compiledMarkdown;
    }
  }

  updateMarkdownPreview(compiledMarkdown) {
    if (this.showingMarkdown && this.markdownOutputEl) {
      this.markdownOutputEl.value = compiledMarkdown;
    }
  }

  render() {
    this.renderBlocks();
    this.renderAnnotationList();
  }

  renderBlocks() {
    const container = this.blocksContainer;
    container.innerHTML = '';

    if (!this.docState) {
      const empty = document.createElement('div');
      empty.className = 'blocks-empty';
      empty.textContent = 'PDFを開くと、ここに引用カードと自由メモが並びます。';
      container.appendChild(empty);
      return;
    }

    const blocks = Array.isArray(this.docState.blocks) ? this.docState.blocks : [];
    const annMap = new Map((this.docState.annotations || []).map((a) => [a.id, a]));
    const bib = this.docState.bib || {};

    blocks.forEach((blk, idx) => {
      if (blk.kind === 'quote') {
        const ann = annMap.get(blk.annotationId);
        if (!ann) return;
        container.appendChild(this.#buildQuoteCard(blk, ann, bib, idx, blocks.length));
      } else {
        container.appendChild(this.#buildNoteCard(blk, idx, blocks.length));
      }
    });

    const addBar = document.createElement('div');
    addBar.className = 'blocks-footer-actions';
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-subtle btn-sm';
    addBtn.textContent = '＋ メモ欄を追加';
    addBtn.addEventListener('click', () => this.addNoteBlock());
    addBar.appendChild(addBtn);
    container.appendChild(addBar);

    requestAnimationFrame(() => {
      container.querySelectorAll('textarea').forEach(autoResizeTextarea);
    });
  }

  #buildQuoteCard(blk, ann, bib, idx, total) {
    const card = document.createElement('div');
    card.className = 'quote-card';
    card.dataset.blockId = blk.id;
    card.dataset.annId = ann.id;
    card.dataset.color = ann.color || 'blue';

    const header = document.createElement('div');
    header.className = 'block-card-header';

    const left = document.createElement('div');
    left.className = 'block-card-meta';

    const badge = document.createElement('span');
    badge.className = 'quote-badge';
    badge.textContent = '引用';

    const pp = getPrintedPage(ann.page, bib);
    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'pdf-jump-link';
    jumpBtn.title = 'PDFの該当箇所へジャンプ';
    jumpBtn.textContent = `📍 p.${pp}`;
    jumpBtn.addEventListener('click', () => this.callbacks.onJumpToAnnotation?.(ann.id));

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-ghost btn-xs-text';
    copyBtn.title = '書式付きでコピー（Google Docs / Word対応）';
    copyBtn.textContent = 'コピー';
    copyBtn.addEventListener('click', () => {
      const citation = formatInTextCitation(this.docState.bib, ann.page, this.citationStyle);
      const plain = `${toPlainText(ann.text).trim()}\n— ${citation}`;
      const html = toClipboardHtml(ann.text, citation);
      if (this.callbacks.onCopyRichText) {
        this.callbacks.onCopyRichText({ text: plain, html }, '引用＋出典を書式付きでコピーしました');
      } else {
        this.callbacks.onCopyText?.(plain, '引用＋出典をコピーしました');
      }
    });

    left.append(badge, jumpBtn, copyBtn);

    const right = document.createElement('div');
    right.className = 'block-card-controls';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn-card-action';
    upBtn.title = '上へ移動';
    upBtn.textContent = '↑';
    upBtn.disabled = idx === 0;
    upBtn.addEventListener('click', () => this.#moveBlock(idx, -1));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn-card-action';
    downBtn.title = '下へ移動';
    downBtn.textContent = '↓';
    downBtn.disabled = idx >= total - 1;
    downBtn.addEventListener('click', () => this.#moveBlock(idx, 1));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'block-delete-btn';
    delBtn.title = 'この引用を削除';
    delBtn.setAttribute('aria-label', 'この引用を削除');
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      this.callbacks.onDeleteQuote?.(blk.id, ann.id);
    });

    right.append(upBtn, downBtn, delBtn);
    header.append(left, right);

    // Rich display (renders bold, italic, bouten, small kaeriten/okurigana) + click-to-edit (#4)
    const richDisplay = document.createElement('div');
    richDisplay.className = 'quote-rich-display';
    richDisplay.tabIndex = 0;
    richDisplay.title = 'クリックして引用テキスト・書式を編集';

    const updateRichDisplay = () => {
      const html = renderRichQuoteHtml(ann.text);
      if (html) {
        richDisplay.innerHTML = html;
        richDisplay.classList.remove('is-empty');
      } else {
        richDisplay.textContent = '引用テキスト（クリックして編集）';
        richDisplay.classList.add('is-empty');
      }
    };
    updateRichDisplay();

    const textArea = document.createElement('textarea');
    textArea.className = 'quote-text-input';
    textArea.rows = 2;
    textArea.value = ann.text || '';
    textArea.placeholder = '引用テキスト（**太字** / *斜体* / [[傍点:語句]] / ^[レ] / _{ヲ} 対応）';
    textArea.hidden = true;

    const enterEdit = () => {
      richDisplay.hidden = true;
      textArea.hidden = false;
      textArea.value = ann.text || '';
      autoResizeTextarea(textArea);
      textArea.focus();
    };
    const exitEdit = () => {
      textArea.hidden = true;
      richDisplay.hidden = false;
      updateRichDisplay();
    };

    richDisplay.addEventListener('click', enterEdit);
    richDisplay.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        enterEdit();
      }
    });

    textArea.addEventListener('input', () => {
      ann.text = textArea.value;
      ann.updatedAt = new Date().toISOString();
      blk.updatedAt = ann.updatedAt;
      autoResizeTextarea(textArea);
      this.callbacks.onContentChange?.();
      this.renderAnnotationList();
    });
    textArea.addEventListener('blur', exitEdit);

    // Dynamic citation line (auto-updates when bibliography or citation style changes)
    const citLine = document.createElement('div');
    citLine.className = 'quote-citation-line';
    citLine.textContent = `— ${formatInTextCitation(bib, ann.page, this.citationStyle)}`;

    // Personal reflection / comment input
    const commentArea = document.createElement('textarea');
    commentArea.className = 'quote-comment-input';
    commentArea.rows = 1;
    commentArea.value = blk.comment || '';
    commentArea.placeholder = 'この引用についてのメモ・考察…';
    commentArea.addEventListener('input', () => {
      blk.comment = commentArea.value;
      blk.updatedAt = new Date().toISOString();
      autoResizeTextarea(commentArea);
      this.callbacks.onContentChange?.();
    });

    card.append(header, richDisplay, textArea, citLine, commentArea);
    return card;
  }

  #buildNoteCard(blk, idx, total) {
    const card = document.createElement('div');
    card.className = 'note-card';
    card.dataset.blockId = blk.id;

    const header = document.createElement('div');
    header.className = 'block-card-header note-card-header';

    const label = document.createElement('span');
    label.className = 'note-label';
    label.textContent = 'メモ';

    const right = document.createElement('div');
    right.className = 'block-card-controls note-hover-controls';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn-card-action';
    upBtn.title = '上へ移動';
    upBtn.textContent = '↑';
    upBtn.disabled = idx === 0;
    upBtn.addEventListener('click', () => this.#moveBlock(idx, -1));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn-card-action';
    downBtn.title = '下へ移動';
    downBtn.textContent = '↓';
    downBtn.disabled = idx >= total - 1;
    downBtn.addEventListener('click', () => this.#moveBlock(idx, 1));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'block-delete-btn block-delete-subtle';
    delBtn.title = 'このメモ欄を削除';
    delBtn.setAttribute('aria-label', 'このメモ欄を削除');
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => this.#deleteNoteBlock(blk.id));

    right.append(upBtn, downBtn, delBtn);
    header.append(label, right);

    const ta = document.createElement('textarea');
    ta.className = 'note-textarea';
    ta.rows = 3;
    ta.value = blk.content || '';
    ta.placeholder = '自由にメモを書けます。PDF上で「範囲引用」をドラッグすると、不要部分を除外してきれいな引用カードを追加できます。';
    ta.addEventListener('focus', () => {
      this.activeNoteBlockId = blk.id;
    });
    ta.addEventListener('input', () => {
      blk.content = ta.value;
      blk.updatedAt = new Date().toISOString();
      autoResizeTextarea(ta);
      this.callbacks.onContentChange?.();
    });

    card.append(header, ta);

    const links = Array.isArray(blk.pageLinks) ? blk.pageLinks : [];
    if (links.length > 0) {
      const chipRow = document.createElement('div');
      chipRow.className = 'page-link-chips';
      links.forEach((pl, lIdx) => {
        const chip = document.createElement('span');
        chip.className = 'page-link-chip';

        const jump = document.createElement('button');
        jump.type = 'button';
        jump.className = 'pdf-jump-link';
        const pp = getPrintedPage(pl.page, this.docState?.bib);
        jump.textContent = `📍 p.${pp}`;
        jump.addEventListener('click', () => this.callbacks.onJumpToPage?.(pl.page));

        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'chip-remove-btn';
        rm.title = 'リンクを外す';
        rm.textContent = '×';
        rm.addEventListener('click', () => {
          blk.pageLinks.splice(lIdx, 1);
          blk.updatedAt = new Date().toISOString();
          this.callbacks.onContentChange?.();
          this.renderBlocks();
        });

        chip.append(jump, rm);
        chipRow.appendChild(chip);
      });
      card.appendChild(chipRow);
    }

    return card;
  }

  #moveBlock(idx, delta) {
    if (!this.docState?.blocks) return;
    const target = idx + delta;
    if (target < 0 || target >= this.docState.blocks.length) return;
    const arr = this.docState.blocks;
    const [item] = arr.splice(idx, 1);
    arr.splice(target, 0, item);
    this.callbacks.onContentChange?.();
    this.renderBlocks();
  }

  #deleteNoteBlock(blockId) {
    if (!this.docState?.blocks) return;
    const idx = this.docState.blocks.findIndex((b) => b.id === blockId);
    if (idx === -1) return;
    const blk = this.docState.blocks[idx];
    if (this.docState.blocks.length === 1) {
      blk.content = '';
      blk.pageLinks = [];
      blk.updatedAt = new Date().toISOString();
    } else {
      this.docState.blocks.splice(idx, 1);
      if (!Array.isArray(this.docState.deletedIds)) this.docState.deletedIds = [];
      if (!this.docState.deletedIds.includes(blockId)) this.docState.deletedIds.push(blockId);
    }
    this.callbacks.onContentChange?.();
    this.renderBlocks();
  }

  addNoteBlock() {
    if (!this.docState) return null;
    const newBlk = {
      id: createBlockId('note'),
      kind: 'note',
      content: '',
      pageLinks: [],
      updatedAt: new Date().toISOString(),
    };
    this.docState.blocks.push(newBlk);
    this.activeNoteBlockId = newBlk.id;
    this.callbacks.onContentChange?.();
    this.renderBlocks();
    const el = this.blocksContainer.querySelector(`[data-block-id="${CSS.escape(newBlk.id)}"] textarea`);
    if (el) {
      el.focus();
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return newBlk;
  }

  addQuoteBlock(annotationId) {
    if (!this.docState) return null;
    if (this.docState.blocks.some((b) => b.kind === 'quote' && b.annotationId === annotationId)) {
      return null;
    }
    const blk = {
      id: createBlockId('qt'),
      kind: 'quote',
      annotationId,
      comment: '',
      updatedAt: new Date().toISOString(),
    };
    this.docState.blocks.push(blk);
    this.callbacks.onContentChange?.();
    this.render();
    requestAnimationFrame(() => this.scrollToAnnotation(annotationId));
    return blk;
  }

  addPageLink(pdfPage, printedPage) {
    if (!this.docState) return;
    let target = this.docState.blocks.find((b) => b.id === this.activeNoteBlockId && b.kind === 'note');
    if (!target) {
      target = [...this.docState.blocks].reverse().find((b) => b.kind === 'note');
    }
    if (!target) {
      target = {
        id: createBlockId('note'),
        kind: 'note',
        content: '',
        pageLinks: [],
        updatedAt: new Date().toISOString(),
      };
      this.docState.blocks.push(target);
      this.activeNoteBlockId = target.id;
    }
    if (!Array.isArray(target.pageLinks)) target.pageLinks = [];
    target.pageLinks.push({ page: pdfPage, printedPage });
    target.updatedAt = new Date().toISOString();
    this.callbacks.onContentChange?.();
    this.renderBlocks();
    const el = this.blocksContainer.querySelector(`[data-block-id="${CSS.escape(target.id)}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  scrollToAnnotation(annotationId) {
    if (!annotationId) return false;
    if (this.showingMarkdown) {
      this.callbacks.onExitMarkdownView?.();
    }
    const card = this.blocksContainer.querySelector(`.quote-card[data-ann-id="${CSS.escape(annotationId)}"]`);
    if (!card) return false;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('jump-pulse');
    void card.offsetWidth;
    card.classList.add('jump-pulse');
    return true;
  }

  renderAnnotationList() {
    const list = this.docState?.annotations || [];
    const bib = this.docState?.bib || {};
    this.annotationCountEl.textContent = String(list.length);

    if (list.length === 0) {
      this.annotationListEl.innerHTML =
        '<div class="annotation-empty">まだ引用・注釈はありません。「範囲引用」または「注釈」モードでPDF上をドラッグしてください。</div>';
      return;
    }

    const sorted = [...list].sort((a, b) => a.page - b.page || (a.rect?.y ?? 0) - (b.rect?.y ?? 0));
    this.annotationListEl.innerHTML = '';

    for (const ann of sorted) {
      const pp = getPrintedPage(ann.page, bib);
      const card = document.createElement('div');
      card.className = 'ann-card';
      card.dataset.color = ann.color || 'yellow';

      const top = document.createElement('div');
      top.className = 'ann-card-top';

      const meta = document.createElement('div');
      meta.className = 'ann-card-meta';
      const typePill = document.createElement('span');
      typePill.className = 'ann-type-pill';
      typePill.textContent = ann.type === 'quote' ? '引用' : (ann.style === 'underline' ? '下線' : ann.style === 'line' ? '横線' : ann.style === 'vertical_line' ? '縦線' : '注釈');
      const pageSpan = document.createElement('span');
      pageSpan.textContent = `p.${pp}`;
      meta.append(typePill, pageSpan);

      const actions = document.createElement('div');
      actions.className = 'ann-card-actions';

      const pdfBtn = document.createElement('button');
      pdfBtn.type = 'button';
      pdfBtn.className = 'btn btn-ghost btn-sm';
      pdfBtn.textContent = 'PDFへ';
      pdfBtn.addEventListener('click', () => this.callbacks.onJumpToAnnotation?.(ann.id));

      const memoBtn = document.createElement('button');
      memoBtn.type = 'button';
      memoBtn.className = 'btn btn-ghost btn-sm';
      memoBtn.textContent = 'メモへ';
      memoBtn.addEventListener('click', () => this.callbacks.onLocateInMemo?.(ann.id));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'block-delete-btn block-delete-subtle';
      delBtn.title = '削除';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => this.callbacks.onDeleteAnnotation?.(ann.id));

      actions.append(pdfBtn, memoBtn, delBtn);
      top.append(meta, actions);

      const snippet = document.createElement('div');
      snippet.className = 'ann-card-snippet';
      snippet.textContent = toPlainText(ann.text).trim() || '（テキストなし）';

      card.append(top, snippet);
      this.annotationListEl.appendChild(card);
    }
  }
}
