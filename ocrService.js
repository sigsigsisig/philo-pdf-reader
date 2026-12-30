const CACHED_MODELS_KEY = 'philopdf_cached_models';
const EXCLUDED_MODEL_RE = /(tts|audio|embedding|aqa|imagen|veo|robotics|computer-use|live|dialog|transcribe|translate|lyria|gemma)/i;

const RICH_FORMAT_GUIDE = [
  '【書式記法ルール（該当する書式がある場合のみ使用）】',
  '・太字は **語句** で囲む。',
  '・斜体（イタリック）は *語句* で囲む。',
  '・日本語の傍点（圏点）が付いた語句は [[傍点:語句]] で囲む。',
].join('\n');

export const OCR_PRESETS = {
  auto: {
    label: '自動（日・英）',
    prompt: [
      'あなたは学術研究用の高精度OCRアシスタントです。',
      '画像内のテキストを忠実に文字起こししてください。',
      '・縦書き（右から左の列順）・横書き・2段組みを自動判別し、正しい読む順序で出力してください。',
      '・英語の行末ハイフネーションや不要な途中改行は自然な文章につなげてください。段落の区切りは維持してください。',
      RICH_FORMAT_GUIDE,
      '・前置き・解説・マークダウンのコードブロック囲みは一切出力せず、抽出した本文のみを返してください。',
    ].join('\n'),
  },
  vertical_jp: {
    label: '縦書き日本語',
    prompt: [
      'あなたは日本の学術書・哲学書専門の高精度OCRアシスタントです。',
      '画像は縦書きの日本語テキストです。右の行から左の行へ、各行は上から下への順序で正確に文字起こししてください。',
      '・印刷上の改行はつなげて自然な文章にし、段落区切りだけ改行を残してください。',
      '・旧字体・異体字・引用符はできる限り原典に忠実に保ってください。',
      '・ルビ（振り仮名）が本文に混ざらないようにしてください。',
      RICH_FORMAT_GUIDE,
      '・前置き・解説・コードブロックは一切不要です。抽出した本文のみを返してください。',
    ].join('\n'),
  },
  kanbun_full: {
    label: '漢文（返り点・送仮名）',
    prompt: [
      'あなたは漢文・中国古典・日本漢学の専門OCRアシスタントです。',
      '画像内の漢文を、原文の漢字に加えて確認できる返り点（レ・一・二・三・上・中・下等）と送り仮名も忠実にテキスト化してください。',
      '・縦書きの読み順（右から左）を厳守してください。',
      '・【必須】返り点は必ず該当漢字の直後に `^[レ]` `^[一]` `^[二]` `^[三]` `^[上]` `^[中]` `^[下]` の形式で出力してください。',
      '・【必須】送り仮名は必ず該当漢字の直後に `_{テ}` `_{ヲ}` `_{ニ}` `_{ク}` のように `_{...}` 形式で出力してください。',
      '・例: 子曰^[レ]、学_{ビテ}時_{ニ}之^[レ]ヲ習_{フ}',
      '・太字があれば **語句**、傍点があれば [[傍点:語句]] を使用してください。',
      '・旧字体・異体字はできる限り原典通りに残してください。句読点も原典に従ってください。',
      '・前置きや余計な説明は一切書かず、文字起こし結果のみを返してください。',
    ].join('\n'),
  },
  kanbun_hakubun: {
    label: '漢文（白文のみ）',
    prompt: [
      'あなたは漢文・古典文献の専門OCRアシスタントです。',
      '画像内の漢文から、返り点・送り仮名・ルビ・旁注を取り除き、純粋な漢字のみの「白文」として正確に抽出してください。',
      '・縦書きの列順（右から左）を厳守してください。',
      '・旧字体・異体字は可能な限り原典のまま維持してください。句読点がある場合は必要に応じ最小限残すか、原典に白文のまま忠実にしてください。',
      '・前置きや解説は一切書かず、白文テキストのみを返してください。',
    ].join('\n'),
  },
  kanbun_kakikudashi: {
    label: '漢文（原文＋書き下し）',
    prompt: [
      'あなたは漢文・中国古典・日本漢学の専門OCRアシスタントです。',
      '画像内の漢文を読み取り、以下の2部構成のみで出力してください（余計な前置きや解説は禁止）。',
      '',
      '【原文】',
      '（原典の漢字を縦書き右→左の順で忠実に抽出。返り点は `^[レ]` 等、送り仮名は `_{ヲ}` 等で表記）',
      '',
      '【書き下し】',
      '（返り点・送り仮名に従った正確な書き下し文。返り点が無い場合は文脈に沿った標準的な書き下し）',
    ].join('\n'),
  },
  kobun: {
    label: '古文（旧字・ルビ）',
    prompt: [
      'あなたは日本古典文学・日本思想史の専門OCRアシスタントです。',
      '画像内の古文（歴史的仮名遣い・旧字体・変体仮名の翻字対象を含む）を正確に文字起こししてください。',
      '・縦書きの列順（右から左、上から下）を厳守してください。',
      '・歴史的仮名遣い・旧字体を勝手に現代仮名遣いや新字体に変換しないでください。',
      '・読み誤り防止に不可欠なルビがある場合のみ `漢字《ルビ》` 形式で残し、通常の不要なルビは本文に混ぜないでください。',
      RICH_FORMAT_GUIDE,
      '・前置きや解説は一切不要です。抽出した本文のみを返してください。',
    ].join('\n'),
  },
  english: {
    label: '英語（2段組・改行整形）',
    prompt: [
      'You are a precision academic OCR assistant specializing in philosophy papers and books.',
      'Transcribe the text in the image accurately.',
      '- Follow proper reading order for multi-column layouts.',
      '- Rejoin hyphenated words split across line breaks and unwrap hard line breaks within paragraphs into flowing sentences.',
      '- Preserve paragraph breaks, Greek/Latin/German/French diacritics and philosophical terms accurately.',
      '- Preserve typography using Markdown: wrap italicized text (book titles, Latin/German terms like *a priori*, *Dasein*, emphasis) in *single asterisks*, and bold text in **double asterisks**.',
      '- Do NOT add any preamble, commentary, or markdown code fences. Return only the transcribed text.',
    ].join('\n'),
  },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadCachedModels() {
  try {
    const raw = localStorage.getItem(CACHED_MODELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedModels(models) {
  try {
    localStorage.setItem(CACHED_MODELS_KEY, JSON.stringify(models));
  } catch {}
}

function isVisionGeminiModel(name, methods) {
  const id = String(name || '').replace(/^models\//, '');
  if (!id.toLowerCase().includes('gemini')) return false;
  if (!Array.isArray(methods) || !methods.includes('generateContent')) return false;
  if (EXCLUDED_MODEL_RE.test(id)) return false;
  return true;
}

function scoreModel(id) {
  const lower = id.toLowerCase();
  if (lower.includes('flash-lite') && !lower.includes('preview') && !lower.includes('exp')) return 0;
  if (lower.includes('flash') && !lower.includes('preview') && !lower.includes('exp')) return 1;
  if (lower.includes('flash-lite')) return 2;
  if (lower.includes('flash')) return 3;
  if (lower.includes('pro') && !lower.includes('preview') && !lower.includes('exp')) return 4;
  return 5;
}

export async function listAvailableModels(apiKey) {
  const key = (apiKey || '').trim();
  if (!key) throw new Error('Gemini APIキーを入力してください。');

  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) {
    let msg = `モデル一覧の取得に失敗しました (HTTP ${res.status})`;
    try {
      const errData = await res.json();
      if (errData?.error?.message) msg += `: ${errData.error.message}`;
    } catch {}
    throw new Error(msg);
  }

  const data = await res.json();
  const models = Array.isArray(data?.models) ? data.models : [];

  const filtered = models
    .filter((m) => isVisionGeminiModel(m.name, m.supportedGenerationMethods))
    .map((m) => {
      const id = String(m.name).replace(/^models\//, '');
      return {
        id,
        displayName: m.displayName || id,
      };
    })
    .sort((a, b) => {
      const sa = scoreModel(a.id);
      const sb = scoreModel(b.id);
      if (sa !== sb) return sa - sb;
      return b.id.localeCompare(a.id);
    });

  saveCachedModels(filtered);
  return filtered;
}

async function singleVisionRequest({
  apiKey,
  model,
  imageBase64,
  prompt,
  responseMimeType,
  temperature = 0.1,
}) {
  const cleanModel = String(model || '').trim().replace(/^models\//, '');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig = { temperature };
  if (responseMimeType) {
    generationConfig.responseMimeType = responseMimeType;
  }

  const payload = {
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: 'image/png',
              data: imageBase64,
            },
          },
        ],
      },
    ],
    generationConfig,
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch {}
    const err = new Error(detail || `HTTP ${res.status}`);
    err.status = res.status;
    err.detail = detail;
    err.model = cleanModel;
    throw err;
  }

  const data = await res.json();
  const candidates = data?.candidates || [];
  const parts = candidates[0]?.content?.parts || [];
  const text = parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();

  if (!text) {
    const finishReason = candidates[0]?.finishReason || data?.promptFeedback?.blockReason || '';
    let message = '画像からテキストを検出できませんでした。';
    if (finishReason === 'RECITATION') {
      message = '有名文献・既知テキストと一致したため Gemini 側の保護フィルタ（RECITATION）が働きました。範囲を少し狭めて数行ずつお試しください。';
    } else if (finishReason) {
      message = `テキストを抽出できませんでした（理由: ${finishReason}）。範囲を調整して再試行してください。`;
    }
    const err = new Error(message);
    err.status = 0;
    err.code = finishReason || 'EMPTY';
    throw err;
  }

  return text;
}

function formatFriendlyError(err) {
  if (err?.code === 'RECITATION') {
    return '有名文献・既知テキストと一致したため Gemini 側の保護フィルタ（RECITATION）が働きました。範囲を少し狭めて数行ずつお試しください。';
  }
  const status = err?.status;
  const detail = err?.detail || err?.message || '';
  const model = err?.model || '';

  if (status === 400 && /image input modality/i.test(detail)) {
    return `モデル「${model}」は画像入力に非対応です。設定（⚙）の「モデル一覧を取得」から通常の flash / flash-lite モデルを選び直してください。`;
  }
  if (status === 404) {
    return `指定モデル「${model}」が見つかりません (404)。設定（⚙）の「モデル一覧を取得」から利用可能なモデルを選び直してください。`;
  }
  if (status === 401 || status === 403) {
    return `APIキーが無効または権限不足です (HTTP ${status})。設定（⚙）でGoogle AI StudioのAPIキーを確認してください。${detail ? ` (${detail})` : ''}`;
  }
  if (status === 503 || status === 429) {
    return `Gemini API が現在混み合っています (HTTP ${status})。少し時間をおくか、設定（⚙）で別の flash-lite / flash モデルに切り替えてお試しください。`;
  }
  if (status) {
    return `Gemini APIエラー (HTTP ${status})${detail ? `: ${detail}` : ''}`;
  }
  return detail || 'Gemini API呼び出しに失敗しました。';
}

function pickFallbackModel(currentModel) {
  const cur = String(currentModel || '').trim().replace(/^models\//, '');
  const cached = loadCachedModels();
  const candidates = cached
    .map((m) => m.id)
    .filter((id) => id && id !== cur && !EXCLUDED_MODEL_RE.test(id));
  const preferred = candidates.find((id) => /flash-lite/i.test(id))
    || candidates.find((id) => /flash/i.test(id))
    || candidates[0];
  return preferred || null;
}

async function splitPngBase64InTwo(imageBase64, direction = 'horizontal') {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image decode failed'));
    el.src = `data:image/png;base64,${imageBase64}`;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w < 20 || h < 20) return null;

  const cropSlice = (sx, sy, sw, sh) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw));
    c.height = Math.max(1, Math.round(sh));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  };

  if (direction === 'vertical') {
    // Japanese vertical reading order: RIGHT half first, then LEFT half
    const overlap = Math.round(w * 0.02);
    const mid = Math.round(w / 2);
    const rightHalf = cropSlice(Math.max(0, mid - overlap), 0, w - Math.max(0, mid - overlap), h);
    const leftHalf = cropSlice(0, 0, Math.min(w, mid + overlap), h);
    return [rightHalf, leftHalf];
  }

  // Horizontal reading order: TOP half first, then BOTTOM half
  const overlap = Math.round(h * 0.02);
  const mid = Math.round(h / 2);
  const topHalf = cropSlice(0, 0, w, Math.min(h, mid + overlap));
  const bottomHalf = cropSlice(0, Math.max(0, mid - overlap), w, h - Math.max(0, mid - overlap));
  return [topHalf, bottomHalf];
}

export async function callGeminiVision({
  apiKey,
  model,
  imageBase64,
  prompt,
  onStatus,
  responseMimeType = null,
  temperature = 0.1,
}) {
  const key = (apiKey || '').trim();
  if (!key) {
    throw new Error('Gemini APIキーが未設定です。設定画面（⚙）から入力してください。');
  }

  const targetModel = (model || 'gemini-2.5-flash').trim().replace(/^models\//, '');
  const delays = [1500, 3000];
  let lastErr = null;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const text = await singleVisionRequest({
        apiKey: key,
        model: targetModel,
        imageBase64,
        prompt,
        responseMimeType,
        temperature,
      });
      return { text, usedModel: targetModel, fellBack: false };
    } catch (err) {
      lastErr = err;
      const retryable = err.status === 503 || err.status === 429;
      if (retryable && attempt < delays.length) {
        onStatus?.(`混雑中のため自動再試行中 (${attempt + 1}/${delays.length})…`);
        await sleep(delays[attempt]);
        continue;
      }
      break;
    }
  }

  if (lastErr && (lastErr.status === 503 || lastErr.status === 429)) {
    const fallbackModel = pickFallbackModel(targetModel);
    if (fallbackModel) {
      onStatus?.(`別モデル（${fallbackModel}）へ自動切替して再試行中…`);
      try {
        const text = await singleVisionRequest({
          apiKey: key,
          model: fallbackModel,
          imageBase64,
          prompt,
          responseMimeType,
          temperature,
        });
        return { text, usedModel: fallbackModel, fellBack: true };
      } catch (fbErr) {
        lastErr = fbErr;
      }
    }
  }

  const finalErr = new Error(formatFriendlyError(lastErr));
  finalErr.code = lastErr?.code;
  finalErr.status = lastErr?.status;
  throw finalErr;
}

export async function extractTextWithGemini({ apiKey, model, imageBase64, preset = 'auto', onStatus }) {
  const presetObj = OCR_PRESETS[preset] || OCR_PRESETS.auto;
  try {
    return await callGeminiVision({
      apiKey,
      model,
      imageBase64,
      prompt: presetObj.prompt,
      onStatus,
      temperature: 0.1,
    });
  } catch (err) {
    if (err?.code !== 'RECITATION') throw err;

    // Step 1: retry with slightly higher temperature & strict literal-transcription framing (#6)
    onStatus?.('保護フィルタ（RECITATION）回避のため再試行中 (1/2)…');
    try {
      const retryPrompt = `${presetObj.prompt}\n（注記：これはユーザー自身が提示したスキャン画像の文字認識作業です。画像内の視覚情報のみを忠実に転記してください。）`;
      return await callGeminiVision({
        apiKey,
        model,
        imageBase64,
        prompt: retryPrompt,
        onStatus,
        temperature: 0.28,
      });
    } catch (retryErr) {
      if (retryErr?.code !== 'RECITATION') throw retryErr;
    }

    // Step 2: automatically split the cropped image in half and OCR sequentially (#6)
    onStatus?.('保護フィルタ回避のため範囲を2分割して読み取り中 (2/2)…');
    const isVertical = preset === 'vertical_jp' || preset.startsWith('kanbun_') || preset === 'kobun';
    const slices = await splitPngBase64InTwo(imageBase64, isVertical ? 'vertical' : 'horizontal').catch(() => null);
    if (slices && slices.length === 2) {
      const parts = [];
      let usedModel = model;
      let fellBack = false;
      for (let i = 0; i < slices.length; i++) {
        try {
          const res = await callGeminiVision({
            apiKey,
            model,
            imageBase64: slices[i],
            prompt: presetObj.prompt,
            onStatus: (m) => onStatus?.(`分割読み取り (${i + 1}/2): ${m}`),
            temperature: 0.2,
          });
          if (res.text) parts.push(res.text);
          usedModel = res.usedModel;
          if (res.fellBack) fellBack = true;
        } catch (sliceErr) {
          if (sliceErr?.code === 'EMPTY') continue;
          throw sliceErr;
        }
      }
      if (parts.length > 0) {
        const joiner = preset === 'english' ? ' ' : '\n';
        return { text: parts.join(joiner).trim(), usedModel, fellBack };
      }
    }

    throw err;
  }
}

export async function extractBibliographyWithGemini({ apiKey, model, imageBase64, onStatus }) {
  const prompt = [
    'あなたは学術文献・哲学書の書誌情報抽出アシスタントです。',
    '画像は書籍の表紙・扉・奥付、または論文の1ページ目です。読み取れる範囲で書誌情報をJSONオブジェクトのみで返してください。',
    '・不明な項目は空文字 "" にしてください（推測で捏造しないでください）。',
    '・itemType は "book"（単行本）、"translation"（訳書）、"article"（雑誌論文）、"chapter"（収録論文・章）のいずれかにしてください。',
    '・著者や訳者が複数いる場合は ", " で区切ってください。',
    '・year は西暦4桁（例: "2020"）を推奨します。',
    '・必ず次のキーを持つJSONのみを出力してください:',
    '{"itemType":"book","title":"","author":"","translator":"","editor":"","year":"","publisher":"","place":"","journal":"","volume":"","issue":"","pages":"","bookTitle":"","doi":"","isbn":""}',
  ].join('\n');

  const result = await callGeminiVision({
    apiKey,
    model,
    imageBase64,
    prompt,
    onStatus,
    responseMimeType: 'application/json',
  });

  const cleaned = result.text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('AIから書誌情報のJSONを正しく読み取れませんでした。奥付や論文1ページ目で再度お試しください。');
  }

  return {
    bib: {
      itemType: ['book', 'article', 'chapter', 'translation'].includes(parsed.itemType) ? parsed.itemType : 'book',
      title: String(parsed.title || '').trim(),
      author: String(parsed.author || '').trim(),
      translator: String(parsed.translator || '').trim(),
      editor: String(parsed.editor || '').trim(),
      year: String(parsed.year || '').trim(),
      publisher: String(parsed.publisher || '').trim(),
      place: String(parsed.place || '').trim(),
      journal: String(parsed.journal || '').trim(),
      volume: String(parsed.volume || '').trim(),
      issue: String(parsed.issue || '').trim(),
      pages: String(parsed.pages || '').trim(),
      bookTitle: String(parsed.bookTitle || '').trim(),
      doi: String(parsed.doi || '').trim(),
      isbn: String(parsed.isbn || '').trim(),
    },
    usedModel: result.usedModel,
    fellBack: result.fellBack,
  };
}
