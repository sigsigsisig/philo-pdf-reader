import { createEmptyBib, getPrintedPage } from './storage.js';

export const CITATION_STYLES = {
  jp_humanities: { label: '日本語・人文哲学' },
  apa7: { label: 'APA 7th' },
  chicago: { label: 'Chicago' },
  mla9: { label: 'MLA 9th' },
  bibtex: { label: 'BibTeX' },
};

function clean(val) {
  return String(val || '').trim();
}

function makeCiteKey(bib) {
  const authorRaw = clean(bib?.author).split(/[,、;]/)[0] || 'ref';
  const asciiAuthor = authorRaw
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toLowerCase()
    .slice(0, 16) || 'ref';
  const year = clean(bib?.year).replace(/[^0-9]/g, '').slice(0, 4) || 'nd';
  return `${asciiAuthor}${year}`;
}

export function formatInTextCitation(bib, pdfPage, style = 'jp_humanities') {
  const page = String(getPrintedPage(pdfPage, bib));
  const author = clean(bib?.author);
  const year = clean(bib?.year);
  const title = clean(bib?.title);
  const isArticle = bib?.itemType === 'article' || bib?.itemType === 'chapter';

  switch (style) {
    case 'apa7': {
      const parts = [];
      if (author) parts.push(author);
      if (year) parts.push(year);
      parts.push(`p. ${page}`);
      return `(${parts.join(', ')})`;
    }
    case 'chicago': {
      const parts = [];
      if (author) parts.push(author);
      if (title) parts.push(isArticle ? `"${title}"` : title);
      const base = parts.join(', ');
      if (year) {
        return `${base ? `${base} ` : ''}(${year}), ${page}.`;
      }
      return `${base ? `${base}, ` : ''}${page}.`;
    }
    case 'mla9': {
      const lead = author || (title ? title.slice(0, 24) : '');
      return lead ? `(${lead} ${page})` : `(p. ${page})`;
    }
    case 'bibtex': {
      return `\\cite[p. ${page}]{${makeCiteKey(bib)}}`;
    }
    case 'jp_humanities':
    default: {
      const parts = [];
      if (author && year) parts.push(`${author}（${year}）`);
      else if (author) parts.push(author);
      else if (year) parts.push(`（${year}）`);
      if (title) parts.push(isArticle ? `「${title}」` : `『${title}』`);
      parts.push(`p.${page}`);
      return parts.join('');
    }
  }
}

export function formatReferenceEntry(bib, style = 'jp_humanities') {
  const itemType = bib?.itemType || 'book';
  const title = clean(bib?.title);
  const author = clean(bib?.author);
  const translator = clean(bib?.translator);
  const editor = clean(bib?.editor);
  const year = clean(bib?.year);
  const publisher = clean(bib?.publisher);
  const place = clean(bib?.place);
  const journal = clean(bib?.journal);
  const volume = clean(bib?.volume);
  const issue = clean(bib?.issue);
  const pages = clean(bib?.pages);
  const bookTitle = clean(bib?.bookTitle);
  const doi = clean(bib?.doi);
  const isbn = clean(bib?.isbn);

  if (style === 'bibtex') {
    const entryType =
      itemType === 'article' ? 'article' : itemType === 'chapter' ? 'incollection' : 'book';
    const fields = [];
    if (author) fields.push(`  author = {${author}}`);
    if (title) fields.push(`  title = {${title}}`);
    if (translator) fields.push(`  translator = {${translator}}`);
    if (editor) fields.push(`  editor = {${editor}}`);
    if (year) fields.push(`  year = {${year}}`);
    if (entryType === 'article' && journal) fields.push(`  journal = {${journal}}`);
    if (entryType === 'incollection' && bookTitle) fields.push(`  booktitle = {${bookTitle}}`);
    if (volume) fields.push(`  volume = {${volume}}`);
    if (issue) fields.push(`  number = {${issue}}`);
    if (pages) fields.push(`  pages = {${pages}}`);
    if (publisher) fields.push(`  publisher = {${publisher}}`);
    if (place) fields.push(`  address = {${place}}`);
    if (doi) fields.push(`  doi = {${doi}}`);
    if (isbn) fields.push(`  isbn = {${isbn}}`);
    return `@${entryType}{${makeCiteKey(bib)},\n${fields.join(',\n')}\n}`;
  }

  if (style === 'apa7') {
    const head = [];
    if (author) head.push(`${author}.`);
    head.push(year ? `(${year}).` : '(n.d.).');

    if (itemType === 'article') {
      if (title) head.push(`${title}.`);
      let jPart = journal;
      if (volume) jPart += `, ${volume}`;
      if (issue) jPart += `(${issue})`;
      if (pages) jPart += `, ${pages}`;
      if (jPart) head.push(`${jPart}.`);
    } else if (itemType === 'chapter') {
      if (title) head.push(`${title}.`);
      const edPart = editor ? `${editor} (Ed.), ` : '';
      const ppPart = pages ? ` (pp. ${pages})` : '';
      if (bookTitle) head.push(`In ${edPart}${bookTitle}${ppPart}.`);
      if (publisher) head.push(`${publisher}.`);
    } else {
      if (title) head.push(`${title}.`);
      if (translator) head.push(`(${translator}, Trans.).`);
      if (publisher) head.push(`${publisher}.`);
    }
    if (doi) head.push(`https://doi.org/${doi.replace(/^https?:\/\/doi\.org\//i, '')}`);
    return head.join(' ').replace(/\s{2,}/g, ' ').trim();
  }

  if (style === 'chicago') {
    const parts = [];
    if (author) parts.push(`${author}.`);
    if (itemType === 'article') {
      if (title) parts.push(`"${title}."`);
      let j = journal;
      if (volume) j += ` ${volume}`;
      if (issue) j += `, no. ${issue}`;
      if (year) j += ` (${year})`;
      if (pages) j += `: ${pages}`;
      if (j) parts.push(`${j}.`);
    } else if (itemType === 'chapter') {
      if (title) parts.push(`"${title}."`);
      if (bookTitle) {
        let b = `In ${bookTitle}`;
        if (editor) b += `, edited by ${editor}`;
        if (pages) b += `, ${pages}`;
        parts.push(`${b}.`);
      }
      const pub = [place && publisher ? `${place}: ${publisher}` : publisher || place, year].filter(Boolean).join(', ');
      if (pub) parts.push(`${pub}.`);
    } else {
      if (title) parts.push(`${title}.`);
      if (translator) parts.push(`Translated by ${translator}.`);
      const pub = [place && publisher ? `${place}: ${publisher}` : publisher || place, year].filter(Boolean).join(', ');
      if (pub) parts.push(`${pub}.`);
    }
    if (doi) parts.push(`https://doi.org/${doi.replace(/^https?:\/\/doi\.org\//i, '')}.`);
    return parts.join(' ').replace(/\s{2,}/g, ' ').trim();
  }

  if (style === 'mla9') {
    const parts = [];
    if (author) parts.push(`${author}.`);
    if (itemType === 'article') {
      if (title) parts.push(`"${title}."`);
      const details = [];
      if (journal) details.push(journal);
      if (volume) details.push(`vol. ${volume}`);
      if (issue) details.push(`no. ${issue}`);
      if (year) details.push(year);
      if (pages) details.push(`pp. ${pages}`);
      if (details.length) parts.push(`${details.join(', ')}.`);
    } else if (itemType === 'chapter') {
      if (title) parts.push(`"${title}."`);
      const details = [];
      if (bookTitle) details.push(bookTitle);
      if (editor) details.push(`edited by ${editor}`);
      if (publisher) details.push(publisher);
      if (year) details.push(year);
      if (pages) details.push(`pp. ${pages}`);
      if (details.length) parts.push(`${details.join(', ')}.`);
    } else {
      if (title) parts.push(`${title}.`);
      const details = [];
      if (translator) details.push(`Translated by ${translator}`);
      if (publisher) details.push(publisher);
      if (year) details.push(year);
      if (details.length) parts.push(`${details.join(', ')}.`);
    }
    return parts.join(' ').replace(/\s{2,}/g, ' ').trim();
  }

  // Default: jp_humanities (日本語・人文哲学標準)
  const segs = [];
  if (author) segs.push(author);
  if (translator) segs.push(`${translator}訳`);
  if (year) segs.push(`（${year}）`);

  let core = segs.join('');
  if (itemType === 'article') {
    if (title) core += `「${title}」`;
    const jParts = [];
    if (journal) jParts.push(`『${journal}』`);
    if (volume && issue) jParts.push(`${volume}巻${issue}号`);
    else if (volume) jParts.push(`${volume}巻`);
    else if (issue) jParts.push(`${issue}号`);
    if (pages) jParts.push(`pp.${pages}`);
    if (jParts.length) core += jParts.join(' ');
  } else if (itemType === 'chapter') {
    if (title) core += `「${title}」`;
    const cParts = [];
    if (editor) cParts.push(`${editor}編`);
    if (bookTitle) cParts.push(`『${bookTitle}』`);
    if (publisher) cParts.push(publisher);
    if (pages) cParts.push(`pp.${pages}`);
    if (cParts.length) core += cParts.join('、');
  } else {
    if (title) core += `『${title}』`;
    if (publisher) core += `${publisher}`;
  }
  if (doi) core += `（DOI: ${doi}）`;
  return core.trim() + (core && !core.endsWith('。') && !core.endsWith('.') ? '。' : '');
}

export function generateBibliography(items, style = 'jp_humanities') {
  const collator = new Intl.Collator('ja', { sensitivity: 'base' });
  const sorted = [...(items || [])].sort((a, b) => {
    const ba = a.bib || a;
    const bb = b.bib || b;
    const cAuthor = collator.compare(clean(ba.author), clean(bb.author));
    if (cAuthor !== 0) return cAuthor;
    const cYear = collator.compare(clean(ba.year), clean(bb.year));
    if (cYear !== 0) return cYear;
    return collator.compare(clean(ba.title), clean(bb.title));
  });

  const sep = style === 'bibtex' ? '\n\n' : '\n\n';
  return sorted
    .map((item) => formatReferenceEntry(item.bib || item, style))
    .filter(Boolean)
    .join(sep);
}

// ---- Online Metadata Auto-Fetch (DOI / ISBN / Title) ----
function extractDoi(raw) {
  const m = String(raw || '').trim().match(/(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)/i);
  return m ? m[1] : null;
}

function extractIsbn(raw) {
  const digits = String(raw || '').replace(/[-\s]/g, '');
  if (/^(97[89])?\d{9}[\dXx]$/.test(digits) && (digits.length === 10 || digits.length === 13)) {
    return digits.toUpperCase();
  }
  return null;
}

function mapCrossrefItem(msg) {
  const title = Array.isArray(msg.title) ? msg.title[0] : (msg.title || '');
  const authors = Array.isArray(msg.author)
    ? msg.author
        .map((a) => [a.family, a.given].filter(Boolean).join(', ') || a.name || '')
        .filter(Boolean)
        .join('; ')
    : '';
  const dateParts =
    msg.published?.['date-parts']?.[0]
    || msg['published-print']?.['date-parts']?.[0]
    || msg['published-online']?.['date-parts']?.[0]
    || msg.issued?.['date-parts']?.[0]
    || [];
  const year = dateParts[0] ? String(dateParts[0]) : '';
  const type = String(msg.type || '');
  const itemType = type.includes('article')
    ? 'article'
    : type.includes('chapter')
      ? 'chapter'
      : 'book';
  const container = Array.isArray(msg['container-title']) ? msg['container-title'][0] : '';

  const bib = {
    ...createEmptyBib(title),
    itemType,
    title: clean(title),
    author: authors,
    year,
    publisher: clean(msg.publisher),
    journal: itemType === 'article' ? clean(container) : '',
    bookTitle: itemType === 'chapter' ? clean(container) : '',
    volume: clean(msg.volume),
    issue: clean(msg.issue),
    pages: clean(msg.page),
    doi: clean(msg.DOI),
    isbn: Array.isArray(msg.ISBN) ? clean(msg.ISBN[0]) : '',
  };

  return {
    source: 'Crossref',
    label: `${bib.title}${bib.author ? ` — ${bib.author}` : ''}${bib.year ? ` (${bib.year})` : ''}`,
    bib,
  };
}

function mapOpenBdItem(entry) {
  const summary = entry?.summary;
  if (!summary || !summary.title) return null;
  const yearMatch = String(summary.pubdate || '').match(/^(\d{4})/);
  const bib = {
    ...createEmptyBib(summary.title),
    itemType: 'book',
    title: clean(summary.title),
    author: clean(summary.author),
    year: yearMatch ? yearMatch[1] : '',
    publisher: clean(summary.publisher),
    isbn: clean(summary.isbn),
  };
  return {
    source: 'OpenBD',
    label: `${bib.title}${bib.author ? ` — ${bib.author}` : ''}${bib.year ? ` (${bib.year})` : ''}`,
    bib,
  };
}

function mapGoogleBooksItem(vol) {
  const info = vol?.volumeInfo;
  if (!info || !info.title) return null;
  const yearMatch = String(info.publishedDate || '').match(/^(\d{4})/);
  const isbns = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];
  const isbn13 = isbns.find((x) => x.type === 'ISBN_13')?.identifier;
  const isbn10 = isbns.find((x) => x.type === 'ISBN_10')?.identifier;

  const bib = {
    ...createEmptyBib(info.title),
    itemType: 'book',
    title: clean([info.title, info.subtitle].filter(Boolean).join(': ')),
    author: Array.isArray(info.authors) ? info.authors.join(', ') : '',
    year: yearMatch ? yearMatch[1] : '',
    publisher: clean(info.publisher),
    isbn: clean(isbn13 || isbn10 || ''),
  };
  return {
    source: 'Google Books',
    label: `${bib.title}${bib.author ? ` — ${bib.author}` : ''}${bib.year ? ` (${bib.year})` : ''}`,
    bib,
  };
}

export async function searchOnlineMetadata(rawQuery) {
  const query = clean(rawQuery);
  if (!query) throw new Error('DOI、ISBN、または書名・論文名を入力してください。');

  // 1. DOI lookup via Crossref
  const doi = extractDoi(query);
  if (doi) {
    const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
    if (!res.ok) throw new Error(`DOI検索に失敗しました (HTTP ${res.status})`);
    const data = await res.json();
    if (!data?.message) return [];
    return [mapCrossrefItem(data.message)];
  }

  // 2. ISBN lookup via OpenBD (Japanese books) -> fallback to Google Books
  const isbn = extractIsbn(query);
  if (isbn) {
    const results = [];
    try {
      const res = await fetch(`https://api.openbd.jp/v1/get?isbn=${encodeURIComponent(isbn)}`);
      if (res.ok) {
        const arr = await res.json();
        const mapped = Array.isArray(arr) && arr[0] ? mapOpenBdItem(arr[0]) : null;
        if (mapped) results.push(mapped);
      }
    } catch {}
    if (results.length === 0) {
      const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}&maxResults=5`);
      if (res.ok) {
        const data = await res.json();
        for (const item of data?.items || []) {
          const mapped = mapGoogleBooksItem(item);
          if (mapped) results.push(mapped);
        }
      }
    }
    return results;
  }

  // 3. Keyword search across Google Books + Crossref in parallel
  const [gbRes, crRes] = await Promise.allSettled([
    fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=5`).then((r) => r.json()),
    fetch(`https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=5`).then((r) => r.json()),
  ]);

  const combined = [];
  const seen = new Set();

  if (gbRes.status === 'fulfilled') {
    for (const item of gbRes.value?.items || []) {
      const mapped = mapGoogleBooksItem(item);
      if (mapped) {
        const key = `${mapped.bib.title.toLowerCase()}|${mapped.bib.year}`;
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(mapped);
        }
      }
    }
  }
  if (crRes.status === 'fulfilled') {
    for (const msg of crRes.value?.message?.items || []) {
      const mapped = mapCrossrefItem(msg);
      if (mapped) {
        const key = `${mapped.bib.title.toLowerCase()}|${mapped.bib.year}`;
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(mapped);
        }
      }
    }
  }

  return combined.slice(0, 8);
}
