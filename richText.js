// Lightweight, XSS-safe rich text renderer & converter for scholarly quotes
// Supported inline tokens:
//   **bold**          -> Bold
//   *italic*          -> Italic
//   [[傍点:text]]      -> Japanese emphasis dots (bouten / kenten)
//   ^[レ] / ^[一]      -> Small Kanbun kaeriten
//   _{ヲ} / _{テ}      -> Small Kanbun okurigana

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function applyRichTokensToEscaped(escaped, mode = 'css') {
  let out = escaped;

  // 1. Protect [[傍点:...]] first
  const boutenClass = mode === 'inline'
    ? 'style="text-emphasis: filled dot; -webkit-text-emphasis: filled dot; text-emphasis-position: over right; font-style: normal;"'
    : 'class="rt-bouten"';
  out = out.replace(/\[\[傍点:([^\]]+)\]\]/g, (_, inner) => `<span ${boutenClass}>${inner}</span>`);

  // 2. Kanbun kaeriten ^[レ] ^[一] etc.
  const kaeriAttr = mode === 'inline'
    ? 'style="font-size: 0.62em; vertical-align: -0.32em; line-height: 1; margin-right: 0.08em; color: #555;"'
    : 'class="rt-kaeriten"';
  out = out.replace(/\^\[([^\]]+)\]/g, (_, inner) => `<sup ${kaeriAttr}>${inner}</sup>`);

  // 3. Kanbun okurigana _{ヲ} _{テ} etc.
  const okuriAttr = mode === 'inline'
    ? 'style="font-size: 0.68em; vertical-align: -0.22em; line-height: 1;"'
    : 'class="rt-okurigana"';
  out = out.replace(/_\{([^}]+)\}/g, (_, inner) => `<sub ${okuriAttr}>${inner}</sub>`);

  // 4. Bold **text** (must run before italic)
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // 5. Italic *text* (avoid matching stray asterisks or already converted bold)
  out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  // 6. Line breaks
  out = out.replace(/\r?\n/g, '<br>');

  return out;
}

export function renderRichQuoteHtml(rawText) {
  const text = String(rawText || '');
  if (!text.trim()) return '';
  return applyRichTokensToEscaped(escapeHtml(text), 'css');
}

export function toClipboardHtml(rawText, citation = '') {
  const bodyHtml = applyRichTokensToEscaped(escapeHtml(String(rawText || '').trim()), 'inline');
  const citHtml = citation
    ? `<p style="margin:6px 0 0;color:#555;font-size:0.92em;">— ${escapeHtml(citation)}</p>`
    : '';
  return `<blockquote style="margin:0;padding-left:10px;border-left:3px solid #2c4a7c;">${bodyHtml}${citHtml}</blockquote>`;
}

export function toNotebookLMMarkdown(rawText) {
  return String(rawText || '')
    .replace(/\[\[傍点:([^\]]+)\]\]/g, '**$1**')
    .replace(/\^\[([^\]]+)\]/g, '（$1）')
    .replace(/_\{([^}]+)\}/g, '$1');
}

export function toPlainText(rawText) {
  return String(rawText || '')
    .replace(/\[\[傍点:([^\]]+)\]\]/g, '$1')
    .replace(/\^\[([^\]]+)\]/g, '($1)')
    .replace(/_\{([^}]+)\}/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2');
}
