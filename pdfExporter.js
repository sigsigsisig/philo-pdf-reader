const COLOR_MAP = {
  yellow: { r: 0.98, g: 0.8, b: 0.08 },
  blue: { r: 0.23, g: 0.51, b: 0.96 },
  green: { r: 0.13, g: 0.77, b: 0.37 },
  pink: { r: 0.96, g: 0.45, b: 0.71 },
};

export async function exportAnnotatedPdf({ rawBytes, annotations, fileName }) {
  if (!window.PDFLib) {
    throw new Error('pdf-lib が読み込まれていません。ネットワーク接続を確認してください。');
  }
  if (!rawBytes || rawBytes.byteLength === 0) {
    throw new Error('元のPDFデータが見つかりません。');
  }

  const { PDFDocument, PDFName, PDFHexString, rgb } = window.PDFLib;
  const pdfDoc = await PDFDocument.load(rawBytes.slice(0), { ignoreEncryption: true });
  const pages = pdfDoc.getPages();

  for (const ann of annotations || []) {
    if (!ann.rect) continue;
    const pageIdx = (ann.page || 1) - 1;
    const page = pages[pageIdx];
    if (!page) continue;

    const { width, height } = page.getSize();
    const x = ann.rect.x * width;
    const w = ann.rect.w * width;
    const h = ann.rect.h * height;
    const y = height * (1 - ann.rect.y - ann.rect.h);

    const c = COLOR_MAP[ann.color] || COLOR_MAP.yellow;
    const color = rgb(c.r, c.g, c.b);
    const styleType = ann.style || 'highlight';

    if (Array.isArray(ann.points) && ann.points.length >= 3) {
      // Draw closed polygon outline for custom multi-vertex quotes
      for (let i = 0; i < ann.points.length; i++) {
        const a = ann.points[i];
        const b = ann.points[(i + 1) % ann.points.length];
        page.drawLine({
          start: { x: a.x * width, y: height * (1 - a.y) },
          end: { x: b.x * width, y: height * (1 - b.y) },
          thickness: 1.5,
          color,
          opacity: 0.85,
        });
      }
    } else if (styleType === 'underline') {
      page.drawLine({
        start: { x, y },
        end: { x: x + w, y },
        thickness: 2.0,
        color,
        opacity: 0.9,
      });
    } else if (styleType === 'line') {
      page.drawLine({
        start: { x, y: y + h / 2 },
        end: { x: x + w, y: y + h / 2 },
        thickness: 2.0,
        color,
        opacity: 0.9,
      });
    } else if (styleType === 'vertical_line') {
      page.drawLine({
        start: { x: x + w / 2, y },
        end: { x: x + w / 2, y: y + h },
        thickness: 2.0,
        color,
        opacity: 0.9,
      });
    } else {
      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color,
        opacity: 0.26,
        borderColor: color,
        borderWidth: 0.8,
        borderOpacity: 0.65,
      });
    }

    const noteText = (ann.text || '').trim();
    if (noteText) {
      const noteSize = 18;
      const noteX = Math.max(4, Math.min(width - noteSize - 4, x + w - noteSize * 0.5));
      const noteY = Math.max(4, Math.min(height - noteSize - 4, y + h - noteSize * 0.5));

      const annotDict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [noteX, noteY, noteX + noteSize, noteY + noteSize],
        Contents: PDFHexString.fromText(noteText),
        Name: 'Comment',
        C: [c.r, c.g, c.b],
        T: PDFHexString.fromText(ann.type === 'quote' ? 'PhiloPDF Quote' : 'PhiloPDF Note'),
        Open: false,
      });

      const annotRef = pdfDoc.context.register(annotDict);
      let annots = page.node.lookup(PDFName.of('Annots'));
      if (!annots) {
        annots = pdfDoc.context.obj([]);
        page.node.set(PDFName.of('Annots'), annots);
      }
      if (typeof annots.push === 'function') {
        annots.push(annotRef);
      }
    }
  }

  const savedBytes = await pdfDoc.save();
  const blob = new Blob([savedBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const baseName = (fileName || 'document').replace(/\.pdf$/i, '');

  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}_annotated.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
