import * as pdfjsLib from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';

const PDFJS_CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38';
pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN}/build/pdf.worker.min.mjs`;

const SVG_NS = 'http://www.w3.org/2000/svg';

function computeBoundingRect(points) {
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return {
    x: Math.max(0, minX),
    y: Math.max(0, minY),
    w: Math.max(0.005, Math.min(1, maxX) - Math.max(0, minX)),
    h: Math.max(0.005, Math.min(1, maxY) - Math.max(0, minY)),
  };
}

export class PdfViewer {
  constructor({ scrollContainer, pagesContainer, paneEl, callbacks = {} }) {
    this.scrollContainer = scrollContainer;
    this.pagesContainer = pagesContainer;
    this.paneEl = paneEl;
    this.callbacks = callbacks;

    this.pdfDoc = null;
    this.rawBytes = null;
    this.numPages = 0;
    this.currentPage = 1;
    this.scale = 1.2;
    this.mode = 'view'; // 'view' | 'ocr' | 'annotate'
    this.annotationStyle = 'highlight'; // 'highlight' | 'underline' | 'line' | 'vertical_line'
    this.annotations = [];

    this.pageEntries = new Map();
    this.observer = null;
    this.scrollTrackRaf = null;
    this.activePolyEditor = null; // { overlay, pageNum, points, confirm, cancel }

    this.scrollContainer.addEventListener('scroll', () => this.#handleScroll(), { passive: true });
  }

  setMode(mode) {
    this.mode = mode;
    this.paneEl.dataset.mode = mode;
    if (mode !== 'ocr') {
      this.cancelPendingSelection();
    }
  }

  setAnnotationStyle(style) {
    this.annotationStyle = style || 'highlight';
  }

  setAnnotations(annotations) {
    this.annotations = Array.isArray(annotations) ? annotations : [];
    for (const pageNum of this.pageEntries.keys()) {
      this.renderAnnotationsForPage(pageNum);
    }
  }

  getRawBytesCopy() {
    return this.rawBytes ? this.rawBytes.slice(0) : null;
  }

  hasPendingSelection() {
    return Boolean(this.activePolyEditor);
  }

  confirmPendingSelection() {
    if (this.activePolyEditor) {
      this.activePolyEditor.confirm();
      return true;
    }
    return false;
  }

  cancelPendingSelection() {
    if (this.activePolyEditor) {
      this.activePolyEditor.cancel();
      return true;
    }
    return false;
  }

  async loadFromBytes(uint8Array) {
    this.destroy();
    this.rawBytes = uint8Array.slice(0);
    const workerCopy = uint8Array.slice(0);

    const loadingTask = pdfjsLib.getDocument({
      data: workerCopy,
      cMapUrl: `${PDFJS_CDN}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${PDFJS_CDN}/standard_fonts/`,
    });

    this.pdfDoc = await loadingTask.promise;
    this.numPages = this.pdfDoc.numPages;
    this.currentPage = 1;

    const fingerprint = (this.pdfDoc.fingerprints && this.pdfDoc.fingerprints[0]) || `pdf_${this.rawBytes.byteLength}`;

    const firstPage = await this.pdfDoc.getPage(1);
    const defaultBaseViewport = firstPage.getViewport({ scale: 1 });

    this.pagesContainer.innerHTML = '';
    this.pageEntries.clear();

    for (let p = 1; p <= this.numPages; p++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'pdf-page-wrapper';
      wrapper.dataset.page = String(p);
      wrapper.style.width = `${Math.round(defaultBaseViewport.width * this.scale)}px`;
      wrapper.style.height = `${Math.round(defaultBaseViewport.height * this.scale)}px`;

      const canvas = document.createElement('canvas');
      canvas.className = 'pdf-page-canvas';

      const annLayer = document.createElement('div');
      annLayer.className = 'pdf-annotation-layer';

      const intLayer = document.createElement('div');
      intLayer.className = 'pdf-interaction-layer';
      this.#attachSelectionHandlers(intLayer, p);

      const pageLabel = document.createElement('span');
      pageLabel.className = 'pdf-page-label';
      pageLabel.textContent = String(p);

      wrapper.append(canvas, annLayer, intLayer, pageLabel);
      this.pagesContainer.appendChild(wrapper);

      this.pageEntries.set(p, {
        wrapper,
        canvas,
        annLayer,
        intLayer,
        renderTask: null,
        renderedScale: null,
        baseViewport: defaultBaseViewport,
      });
    }

    this.#setupObserver();
    this.callbacks.onPageChange?.(1, this.numPages);
    this.callbacks.onZoomChange?.(this.scale);

    await this.renderPage(1);

    return { fingerprint, numPages: this.numPages };
  }

  destroy() {
    this.cancelPendingSelection();
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    for (const entry of this.pageEntries.values()) {
      if (entry.renderTask) {
        try { entry.renderTask.cancel(); } catch {}
        entry.renderTask = null;
      }
    }
    this.pageEntries.clear();
    this.pagesContainer.innerHTML = '';
    if (this.pdfDoc) {
      try { this.pdfDoc.destroy(); } catch {}
      this.pdfDoc = null;
    }
    this.numPages = 0;
  }

  #setupObserver() {
    if (this.observer) this.observer.disconnect();
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const item of entries) {
          if (item.isIntersecting) {
            const pageNum = Number.parseInt(item.target.dataset.page, 10);
            if (pageNum) {
              this.renderPage(pageNum);
            }
          }
        }
      },
      {
        root: this.scrollContainer,
        rootMargin: '420px 0px',
      }
    );
    for (const entry of this.pageEntries.values()) {
      this.observer.observe(entry.wrapper);
    }
  }

  async renderPage(pageNum) {
    if (!this.pdfDoc) return;
    const entry = this.pageEntries.get(pageNum);
    if (!entry) return;
    if (entry.renderedScale === this.scale) return;

    if (entry.renderTask) {
      try { entry.renderTask.cancel(); } catch {}
      entry.renderTask = null;
    }

    const page = await this.pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    entry.baseViewport = baseViewport;

    const cssViewport = page.getViewport({ scale: this.scale });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    entry.wrapper.style.width = `${Math.round(cssViewport.width)}px`;
    entry.wrapper.style.height = `${Math.round(cssViewport.height)}px`;

    const canvas = entry.canvas;
    canvas.width = Math.round(cssViewport.width * dpr);
    canvas.height = Math.round(cssViewport.height * dpr);
    canvas.style.width = `${Math.round(cssViewport.width)}px`;
    canvas.style.height = `${Math.round(cssViewport.height)}px`;

    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const task = page.render({
      canvasContext: ctx,
      viewport: cssViewport,
    });
    entry.renderTask = task;

    try {
      await task.promise;
      entry.renderedScale = this.scale;
      entry.renderTask = null;
      this.renderAnnotationsForPage(pageNum);
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error(`Failed to render page ${pageNum}:`, err);
      }
    }
  }

  async setScale(newScale) {
    if (!this.pdfDoc) return;
    this.cancelPendingSelection();
    const clamped = Math.max(0.45, Math.min(3.5, Number(newScale.toFixed(2))));
    if (clamped === this.scale) return;

    const prevPage = this.currentPage;
    this.scale = clamped;
    this.callbacks.onZoomChange?.(this.scale);

    for (const entry of this.pageEntries.values()) {
      if (entry.renderTask) {
        try { entry.renderTask.cancel(); } catch {}
        entry.renderTask = null;
      }
      entry.renderedScale = null;
      const vp = entry.baseViewport;
      entry.wrapper.style.width = `${Math.round(vp.width * this.scale)}px`;
      entry.wrapper.style.height = `${Math.round(vp.height * this.scale)}px`;
      entry.canvas.style.width = `${Math.round(vp.width * this.scale)}px`;
      entry.canvas.style.height = `${Math.round(vp.height * this.scale)}px`;
    }

    const visiblePages = this.#getVisiblePages();
    const priority = new Set([prevPage, prevPage - 1, prevPage + 1, ...visiblePages]);
    for (const p of priority) {
      if (p >= 1 && p <= this.numPages) {
        this.renderPage(p);
      }
    }
  }

  async fitWidth() {
    if (!this.pdfDoc) return;
    const entry = this.pageEntries.get(this.currentPage) || this.pageEntries.get(1);
    if (!entry) return;
    const availableWidth = Math.max(240, this.scrollContainer.clientWidth - 40);
    const targetScale = availableWidth / entry.baseViewport.width;
    await this.setScale(targetScale);
  }

  #getVisiblePages() {
    const containerRect = this.scrollContainer.getBoundingClientRect();
    const result = [];
    for (const [pageNum, entry] of this.pageEntries.entries()) {
      const r = entry.wrapper.getBoundingClientRect();
      if (r.bottom >= containerRect.top - 300 && r.top <= containerRect.bottom + 300) {
        result.push(pageNum);
      }
    }
    return result;
  }

  #handleScroll() {
    if (!this.pdfDoc || this.scrollTrackRaf) return;
    this.scrollTrackRaf = requestAnimationFrame(() => {
      this.scrollTrackRaf = null;
      const containerRect = this.scrollContainer.getBoundingClientRect();
      const midY = containerRect.top + containerRect.height * 0.35;

      let bestPage = this.currentPage;
      let bestDist = Infinity;

      for (const [pageNum, entry] of this.pageEntries.entries()) {
        const r = entry.wrapper.getBoundingClientRect();
        if (r.top <= midY && r.bottom >= midY) {
          bestPage = pageNum;
          break;
        }
        const center = (r.top + r.bottom) / 2;
        const dist = Math.abs(center - midY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = pageNum;
        }
      }

      if (bestPage !== this.currentPage) {
        this.currentPage = bestPage;
        this.callbacks.onPageChange?.(bestPage, this.numPages);
      }
    });
  }

  renderAnnotationsForPage(pageNum) {
    const entry = this.pageEntries.get(pageNum);
    if (!entry) return;
    const layer = entry.annLayer;
    layer.innerHTML = '';

    const pageAnns = this.annotations.filter((a) => a.page === pageNum && a.rect);
    for (const ann of pageAnns) {
      const styleType = ann.style || 'highlight';
      const hasPoly = Array.isArray(ann.points) && ann.points.length >= 3;

      const box = document.createElement('div');
      box.className = 'pdf-ann-box';
      box.dataset.annId = ann.id;
      box.dataset.color = ann.color || 'yellow';
      box.dataset.style = styleType;
      if (hasPoly) box.dataset.hasPoly = 'true';
      box.style.left = `${ann.rect.x * 100}%`;
      box.style.top = `${ann.rect.y * 100}%`;
      box.style.width = `${ann.rect.w * 100}%`;
      box.style.height = `${ann.rect.h * 100}%`;
      box.title = ann.text ? ann.text.slice(0, 120) : (ann.type === 'quote' ? '引用' : '注釈');

      if (hasPoly) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'pdf-ann-poly-svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('preserveAspectRatio', 'none');
        const poly = document.createElementNS(SVG_NS, 'polygon');
        const ptsAttr = ann.points.map((pt) => {
          const px = ((pt.x - ann.rect.x) / ann.rect.w) * 100;
          const py = ((pt.y - ann.rect.y) / ann.rect.h) * 100;
          return `${px.toFixed(2)},${py.toFixed(2)}`;
        }).join(' ');
        poly.setAttribute('points', ptsAttr);
        poly.setAttribute('class', 'pdf-ann-poly-shape');
        svg.appendChild(poly);
        box.appendChild(svg);
      } else if (styleType === 'line' || styleType === 'vertical_line') {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'pdf-ann-line-svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('preserveAspectRatio', 'none');
        const line = document.createElementNS(SVG_NS, 'line');
        if (styleType === 'line') {
          line.setAttribute('x1', '0'); line.setAttribute('y1', '50');
          line.setAttribute('x2', '100'); line.setAttribute('y2', '50');
        } else {
          line.setAttribute('x1', '50'); line.setAttribute('y1', '0');
          line.setAttribute('x2', '50'); line.setAttribute('y2', '100');
        }
        line.setAttribute('class', 'pdf-ann-line-stroke');
        svg.appendChild(line);
        box.appendChild(svg);
      }

      const badge = document.createElement('span');
      badge.className = 'pdf-ann-badge';
      badge.textContent = ann.type === 'quote' ? '引用' : (
        styleType === 'underline' ? '下線' :
        styleType === 'line' ? '横線' :
        styleType === 'vertical_line' ? '縦線' : '注釈'
      );
      box.appendChild(badge);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'pdf-ann-delete-btn';
      delBtn.title = ann.type === 'quote' ? 'この引用を削除' : 'この注釈を削除';
      delBtn.setAttribute('aria-label', delBtn.title);
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onAnnotationDelete?.(ann);
      });
      box.appendChild(delBtn);

      box.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onAnnotationClick?.(ann, box);
      });

      layer.appendChild(box);
    }
  }

  #attachSelectionHandlers(intLayer, pageNum) {
    let startX = 0;
    let startY = 0;
    let dragging = false;
    let marquee = null;

    intLayer.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'ocr' && this.mode !== 'annotate') return;
      if (e.button !== 0) return;
      if (e.target.closest('.poly-overlay')) return;

      const bounds = intLayer.getBoundingClientRect();
      startX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
      startY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));
      dragging = true;

      marquee = document.createElement('div');
      marquee.className = 'pdf-marquee';
      if (this.mode === 'annotate') marquee.dataset.style = this.annotationStyle;
      marquee.style.left = `${startX}px`;
      marquee.style.top = `${startY}px`;
      marquee.style.width = '0px';
      marquee.style.height = '0px';
      intLayer.appendChild(marquee);
      intLayer.setPointerCapture(e.pointerId);
    });

    intLayer.addEventListener('pointermove', (e) => {
      if (!dragging || !marquee) return;
      const bounds = intLayer.getBoundingClientRect();
      const curX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
      const curY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));

      const left = Math.min(startX, curX);
      const top = Math.min(startY, curY);
      const width = Math.abs(curX - startX);
      const height = Math.abs(curY - startY);

      marquee.style.left = `${left}px`;
      marquee.style.top = `${top}px`;
      marquee.style.width = `${width}px`;
      marquee.style.height = `${height}px`;
    });

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { intLayer.releasePointerCapture(e.pointerId); } catch {}

      const bounds = intLayer.getBoundingClientRect();
      const endX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
      const endY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));

      if (marquee) {
        marquee.remove();
        marquee = null;
      }

      const pxW = Math.abs(endX - startX);
      const pxH = Math.abs(endY - startY);
      if (bounds.width <= 0 || bounds.height <= 0) return;

      // Allow thin lines in annotate mode for horizontal/vertical lines
      const isLineStyle = this.mode === 'annotate' && (this.annotationStyle === 'line' || this.annotationStyle === 'vertical_line');
      if (isLineStyle) {
        if (Math.max(pxW, pxH) < 12) return;
      } else if (pxW < 8 || pxH < 8) {
        return;
      }

      let x = Math.min(startX, endX) / bounds.width;
      let y = Math.min(startY, endY) / bounds.height;
      let w = pxW / bounds.width;
      let h = pxH / bounds.height;

      if (this.mode === 'annotate' && this.annotationStyle === 'line' && h < 0.018) {
        y = Math.max(0, y - (0.018 - h) / 2);
        h = 0.018;
      } else if (this.mode === 'annotate' && this.annotationStyle === 'vertical_line' && w < 0.018) {
        x = Math.max(0, x - (0.018 - w) / 2);
        w = 0.018;
      }

      const rect = { x, y, w, h };

      if (this.mode === 'ocr') {
        // Launch intuitive Exclude-Rect + Eraser mask editor before quoting
        this.#openMaskEditor(pageNum, rect);
      } else {
        this.callbacks.onRegionSelected?.({
          page: pageNum,
          rect,
          mode: this.mode,
          style: this.annotationStyle,
        });
      }
    };

    intLayer.addEventListener('pointerup', finishDrag);
    intLayer.addEventListener('pointercancel', finishDrag);
  }

  #openMaskEditor(pageNum, rect) {
    this.cancelPendingSelection();
    const entry = this.pageEntries.get(pageNum);
    if (!entry) return;

    const excludeRects = [];    // [{ x, y, w, h }] in normalized page coords

    const overlay = document.createElement('div');
    overlay.className = 'mask-overlay';

    // Dim everything outside the chosen quote rectangle
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'mask-svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');

    const maskId = `cropDim_${Date.now().toString(36)}`;
    const defs = document.createElementNS(SVG_NS, 'defs');
    const mask = document.createElementNS(SVG_NS, 'mask');
    mask.setAttribute('id', maskId);
    const maskBg = document.createElementNS(SVG_NS, 'rect');
    maskBg.setAttribute('x', '0'); maskBg.setAttribute('y', '0');
    maskBg.setAttribute('width', '100'); maskBg.setAttribute('height', '100');
    maskBg.setAttribute('fill', 'white');
    const maskHole = document.createElementNS(SVG_NS, 'rect');
    maskHole.setAttribute('x', String(rect.x * 100));
    maskHole.setAttribute('y', String(rect.y * 100));
    maskHole.setAttribute('width', String(rect.w * 100));
    maskHole.setAttribute('height', String(rect.h * 100));
    maskHole.setAttribute('fill', 'black');
    mask.append(maskBg, maskHole);
    defs.appendChild(mask);

    const dimRect = document.createElementNS(SVG_NS, 'rect');
    dimRect.setAttribute('x', '0'); dimRect.setAttribute('y', '0');
    dimRect.setAttribute('width', '100'); dimRect.setAttribute('height', '100');
    dimRect.setAttribute('fill', 'rgba(15, 23, 42, 0.30)');
    dimRect.setAttribute('mask', `url(#${maskId})`);

    const outline = document.createElementNS(SVG_NS, 'rect');
    outline.setAttribute('x', String(rect.x * 100));
    outline.setAttribute('y', String(rect.y * 100));
    outline.setAttribute('width', String(rect.w * 100));
    outline.setAttribute('height', String(rect.h * 100));
    outline.setAttribute('class', 'mask-frame-outline');

    const excludesGroup = document.createElementNS(SVG_NS, 'g');
    const liveGroup = document.createElementNS(SVG_NS, 'g');

    svg.append(defs, dimRect, excludesGroup, liveGroup, outline);

    // Interactive drawing surface strictly inside the chosen rect
    const drawZone = document.createElement('div');
    drawZone.className = 'mask-draw-zone';
    drawZone.style.left = `${rect.x * 100}%`;
    drawZone.style.top = `${rect.y * 100}%`;
    drawZone.style.width = `${rect.w * 100}%`;
    drawZone.style.height = `${rect.h * 100}%`;

    // Floating action bar mounted on pdfPane so it NEVER scrolls off screen or gets clipped
    const actionBar = document.createElement('div');
    actionBar.className = 'mask-action-bar';
    actionBar.addEventListener('pointerdown', (e) => e.stopPropagation());

    const hintSpan = document.createElement('span');
    hintSpan.className = 'mask-hint';
    hintSpan.textContent = '不要部分は枠内をドラッグで除外';

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'btn btn-ghost btn-sm';
    undoBtn.textContent = '↶ 戻す';
    undoBtn.disabled = true;

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost btn-sm';
    cancelBtn.textContent = 'キャンセル';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'btn btn-primary btn-sm';
    confirmBtn.textContent = '✓ 引用する';

    actionBar.append(hintSpan, undoBtn, cancelBtn, confirmBtn);
    overlay.append(svg, drawZone);
    entry.intLayer.appendChild(overlay);
    this.paneEl.appendChild(actionBar);

    const renderMasks = () => {
      excludesGroup.innerHTML = '';
      for (const er of excludeRects) {
        const rEl = document.createElementNS(SVG_NS, 'rect');
        rEl.setAttribute('x', String(er.x * 100));
        rEl.setAttribute('y', String(er.y * 100));
        rEl.setAttribute('width', String(er.w * 100));
        rEl.setAttribute('height', String(er.h * 100));
        rEl.setAttribute('class', 'mask-exclude-shape');
        excludesGroup.appendChild(rEl);
      }
      undoBtn.disabled = excludeRects.length === 0;
    };

    undoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      excludeRects.pop();
      renderMasks();
    });

    // Exclude-rect drag inside drawZone
    let drawing = false;
    let startPt = null;
    let liveEl = null;

    const toNormPage = (clientX, clientY) => {
      const ovBounds = overlay.getBoundingClientRect();
      const nx = Math.max(rect.x, Math.min(rect.x + rect.w, (clientX - ovBounds.left) / ovBounds.width));
      const ny = Math.max(rect.y, Math.min(rect.y + rect.h, (clientY - ovBounds.top) / ovBounds.height));
      return { x: nx, y: ny };
    };

    drawZone.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      drawing = true;
      startPt = toNormPage(e.clientX, e.clientY);
      drawZone.setPointerCapture(e.pointerId);
      liveGroup.innerHTML = '';

      liveEl = document.createElementNS(SVG_NS, 'rect');
      liveEl.setAttribute('class', 'mask-exclude-shape mask-exclude-live');
      liveEl.setAttribute('x', String(startPt.x * 100));
      liveEl.setAttribute('y', String(startPt.y * 100));
      liveEl.setAttribute('width', '0');
      liveEl.setAttribute('height', '0');
      liveGroup.appendChild(liveEl);
    });

    drawZone.addEventListener('pointermove', (e) => {
      if (!drawing || !liveEl) return;
      const cur = toNormPage(e.clientX, e.clientY);
      const x = Math.min(startPt.x, cur.x);
      const y = Math.min(startPt.y, cur.y);
      const w = Math.abs(cur.x - startPt.x);
      const h = Math.abs(cur.y - startPt.y);
      liveEl.setAttribute('x', String(x * 100));
      liveEl.setAttribute('y', String(y * 100));
      liveEl.setAttribute('width', String(w * 100));
      liveEl.setAttribute('height', String(h * 100));
    });

    const endDraw = (e) => {
      if (!drawing) return;
      drawing = false;
      try { drawZone.releasePointerCapture(e.pointerId); } catch {}
      const cur = toNormPage(e.clientX, e.clientY);
      liveGroup.innerHTML = '';

      const x = Math.min(startPt.x, cur.x);
      const y = Math.min(startPt.y, cur.y);
      const w = Math.abs(cur.x - startPt.x);
      const h = Math.abs(cur.y - startPt.y);
      if (w > 0.006 && h > 0.006) {
        excludeRects.push({ x, y, w, h });
        renderMasks();
      }
      liveEl = null;
    };

    drawZone.addEventListener('pointerup', endDraw);
    drawZone.addEventListener('pointercancel', endDraw);

    const cleanup = () => {
      overlay.remove();
      actionBar.remove();
      if (this.activePolyEditor?.overlay === overlay) {
        this.activePolyEditor = null;
      }
    };

    const confirm = () => {
      const exCopy = excludeRects.map((r) => ({ ...r }));
      cleanup();
      this.callbacks.onRegionSelected?.({
        page: pageNum,
        rect,
        excludeRects: exCopy,
        mode: 'ocr',
      });
    };

    cancelBtn.addEventListener('click', (e) => { e.stopPropagation(); cleanup(); });
    confirmBtn.addEventListener('click', (e) => { e.stopPropagation(); confirm(); });

    this.activePolyEditor = { overlay, pageNum, confirm, cancel: cleanup };
  }

  async cropRegionWithMaskAsPngBase64(pageNumber, rect, { excludeRects = [] } = {}) {
    if (!excludeRects || excludeRects.length === 0) {
      return this.cropRegionAsPngBase64(pageNumber, rect);
    }
    if (!this.pdfDoc) throw new Error('PDFが読み込まれていません。');
    const page = await this.pdfDoc.getPage(pageNumber);
    const baseVp = page.getViewport({ scale: 1 });

    const desiredScale = Math.min(3.0, Math.max(2.5, this.scale * (window.devicePixelRatio || 1)));
    const maxDim = Math.max(baseVp.width, baseVp.height);
    const safeScale = Math.min(desiredScale, 4096 / maxDim);
    const vp = page.getViewport({ scale: safeScale });

    const offscreen = document.createElement('canvas');
    offscreen.width = Math.ceil(vp.width);
    offscreen.height = Math.ceil(vp.height);
    const offCtx = offscreen.getContext('2d', { alpha: false });
    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, offscreen.width, offscreen.height);
    await page.render({ canvasContext: offCtx, viewport: vp }).promise;

    const pad = 4;
    const sx = Math.max(0, Math.floor(rect.x * offscreen.width) - pad);
    const sy = Math.max(0, Math.floor(rect.y * offscreen.height) - pad);
    const sw = Math.min(offscreen.width - sx, Math.ceil(rect.w * offscreen.width) + pad * 2);
    const sh = Math.min(offscreen.height - sy, Math.ceil(rect.h * offscreen.height) + pad * 2);

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = Math.max(1, sw);
    cropCanvas.height = Math.max(1, sh);
    const ctx = cropCanvas.getContext('2d');
    ctx.drawImage(offscreen, sx, sy, sw, sh, 0, 0, sw, sh);

    // Paint pure white over excluded rectangles so OCR ignores them completely
    ctx.fillStyle = '#ffffff';
    for (const er of excludeRects) {
      const rx = er.x * offscreen.width - sx;
      const ry = er.y * offscreen.height - sy;
      const rw = er.w * offscreen.width;
      const rh = er.h * offscreen.height;
      ctx.fillRect(rx, ry, rw, rh);
    }

    return cropCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  }

  async cropRegionAsPngBase64(pageNumber, rect) {
    if (!this.pdfDoc) throw new Error('PDFが読み込まれていません。');
    const page = await this.pdfDoc.getPage(pageNumber);
    const baseVp = page.getViewport({ scale: 1 });

    const desiredScale = Math.min(3.0, Math.max(2.5, this.scale * (window.devicePixelRatio || 1)));
    const maxDim = Math.max(baseVp.width, baseVp.height);
    const safeScale = Math.min(desiredScale, 4096 / maxDim);
    const vp = page.getViewport({ scale: safeScale });

    const offscreen = document.createElement('canvas');
    offscreen.width = Math.ceil(vp.width);
    offscreen.height = Math.ceil(vp.height);
    const offCtx = offscreen.getContext('2d', { alpha: false });
    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

    await page.render({ canvasContext: offCtx, viewport: vp }).promise;

    const pad = 4;
    const sx = Math.max(0, Math.floor(rect.x * offscreen.width) - pad);
    const sy = Math.max(0, Math.floor(rect.y * offscreen.height) - pad);
    const sw = Math.min(offscreen.width - sx, Math.ceil(rect.w * offscreen.width) + pad * 2);
    const sh = Math.min(offscreen.height - sy, Math.ceil(rect.h * offscreen.height) + pad * 2);

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = Math.max(1, sw);
    cropCanvas.height = Math.max(1, sh);
    const cropCtx = cropCanvas.getContext('2d');
    cropCtx.drawImage(offscreen, sx, sy, sw, sh, 0, 0, sw, sh);

    return cropCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  }

  async cropPolygonAsPngBase64(pageNumber, points) {
    if (!Array.isArray(points) || points.length < 3) {
      return this.cropRegionAsPngBase64(pageNumber, computeBoundingRect(points || []));
    }
    if (!this.pdfDoc) throw new Error('PDFが読み込まれていません。');
    const page = await this.pdfDoc.getPage(pageNumber);
    const baseVp = page.getViewport({ scale: 1 });
    const rect = computeBoundingRect(points);

    const desiredScale = Math.min(3.0, Math.max(2.5, this.scale * (window.devicePixelRatio || 1)));
    const maxDim = Math.max(baseVp.width, baseVp.height);
    const safeScale = Math.min(desiredScale, 4096 / maxDim);
    const vp = page.getViewport({ scale: safeScale });

    const offscreen = document.createElement('canvas');
    offscreen.width = Math.ceil(vp.width);
    offscreen.height = Math.ceil(vp.height);
    const offCtx = offscreen.getContext('2d', { alpha: false });
    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, offscreen.width, offscreen.height);
    await page.render({ canvasContext: offCtx, viewport: vp }).promise;

    const pad = 4;
    const sx = Math.max(0, Math.floor(rect.x * offscreen.width) - pad);
    const sy = Math.max(0, Math.floor(rect.y * offscreen.height) - pad);
    const sw = Math.min(offscreen.width - sx, Math.ceil(rect.w * offscreen.width) + pad * 2);
    const sh = Math.min(offscreen.height - sy, Math.ceil(rect.h * offscreen.height) + pad * 2);

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = Math.max(1, sw);
    cropCanvas.height = Math.max(1, sh);
    const cropCtx = cropCanvas.getContext('2d');
    // Mask everything outside the polygon with pure white so extraneous text cannot confuse OCR (#5)
    cropCtx.fillStyle = '#ffffff';
    cropCtx.fillRect(0, 0, sw, sh);

    cropCtx.save();
    cropCtx.beginPath();
    points.forEach((pt, idx) => {
      const px = pt.x * offscreen.width - sx;
      const py = pt.y * offscreen.height - sy;
      if (idx === 0) cropCtx.moveTo(px, py);
      else cropCtx.lineTo(px, py);
    });
    cropCtx.closePath();
    cropCtx.clip();
    cropCtx.drawImage(offscreen, sx, sy, sw, sh, 0, 0, sw, sh);
    cropCtx.restore();

    return cropCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  }

  async renderPageAsPngBase64(pageNumber) {
    if (!this.pdfDoc) throw new Error('PDFが読み込まれていません。');
    const safePage = Math.max(1, Math.min(this.numPages, Number.parseInt(pageNumber, 10) || 1));
    const page = await this.pdfDoc.getPage(safePage);
    const baseVp = page.getViewport({ scale: 1 });
    const maxDim = Math.max(baseVp.width, baseVp.height);
    const safeScale = Math.min(1.8, 2200 / maxDim);
    const vp = page.getViewport({ scale: safeScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  }

  async getPdfMetadata() {
    if (!this.pdfDoc) return { title: '', author: '', year: '' };
    try {
      const meta = await this.pdfDoc.getMetadata();
      const info = meta?.info || {};
      const dateRaw = String(info.CreationDate || info.ModDate || '');
      const yearMatch = dateRaw.match(/(?:D:)?(\d{4})/);
      return {
        title: String(info.Title || '').trim(),
        author: String(info.Author || '').trim(),
        year: yearMatch ? yearMatch[1] : '',
      };
    } catch {
      return { title: '', author: '', year: '' };
    }
  }

  async extractNativeTextInRect(pageNumber, rect) {
    if (!this.pdfDoc) return '';
    const page = await this.pdfDoc.getPage(pageNumber);
    const vp = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const hits = [];
    for (const item of textContent.items || []) {
      if (!item.str) continue;
      const tx = pdfjsLib.Util.transform(vp.transform, item.transform);
      const x = tx[4] / vp.width;
      const itemHeight = Math.max(0.01, (item.height || Math.abs(tx[3]) || 10) / vp.height);
      const yBottom = tx[5] / vp.height;
      const yTop = yBottom - itemHeight;
      const itemWidth = (item.width || 0) / vp.width;

      const cx = x + itemWidth / 2;
      const cy = (yTop + yBottom) / 2;

      const intersects =
        (cx >= rect.x && cx <= rect.x + rect.w && cy >= rect.y && cy <= rect.y + rect.h) ||
        (x < rect.x + rect.w &&
          x + itemWidth > rect.x &&
          yTop < rect.y + rect.h &&
          yBottom > rect.y);

      if (intersects) {
        hits.push({ str: item.str, x, y: yTop, hasEOL: !!item.hasEOL });
      }
    }

    hits.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 0.012) return a.y - b.y;
      return a.x - b.x;
    });

    let out = '';
    for (let i = 0; i < hits.length; i++) {
      const cur = hits[i];
      const prev = hits[i - 1];
      if (prev) {
        if (Math.abs(cur.y - prev.y) > 0.014) {
          out += '\n';
        } else if (!out.endsWith(' ') && !cur.str.startsWith(' ') && /^[A-Za-z0-9.,;:]/.test(cur.str)) {
          out += ' ';
        }
      }
      out += cur.str;
    }

    return out.trim();
  }

  async jumpToLocation({ page, rect = null, annotationId = null }) {
    if (!this.pdfDoc) return;
    const targetPage = Math.max(1, Math.min(this.numPages, Number.parseInt(page, 10) || 1));
    const entry = this.pageEntries.get(targetPage);
    if (!entry) return;

    this.currentPage = targetPage;
    this.callbacks.onPageChange?.(targetPage, this.numPages);

    const container = this.scrollContainer;
    const pageOffsetTop = entry.wrapper.offsetTop;
    let targetScrollTop = pageOffsetTop - 16;

    if (rect) {
      const pageH = entry.wrapper.offsetHeight;
      targetScrollTop = pageOffsetTop + rect.y * pageH - Math.max(40, (container.clientHeight - rect.h * pageH) / 2);
    }

    container.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'smooth' });
    await this.renderPage(targetPage);

    if (annotationId) {
      const box = entry.annLayer.querySelector(`[data-ann-id="${CSS.escape(annotationId)}"]`);
      if (box) {
        box.classList.remove('jump-pulse');
        void box.offsetWidth;
        box.classList.add('jump-pulse');
        return;
      }
    }

    if (rect) {
      const pulse = document.createElement('div');
      pulse.className = 'pdf-jump-target jump-pulse';
      pulse.style.left = `${rect.x * 100}%`;
      pulse.style.top = `${rect.y * 100}%`;
      pulse.style.width = `${rect.w * 100}%`;
      pulse.style.height = `${rect.h * 100}%`;
      entry.annLayer.appendChild(pulse);
      setTimeout(() => pulse.remove(), 2200);
    } else {
      entry.wrapper.classList.remove('jump-pulse');
      void entry.wrapper.offsetWidth;
      entry.wrapper.classList.add('jump-pulse');
      setTimeout(() => entry.wrapper.classList.remove('jump-pulse'), 1900);
    }
  }
}
