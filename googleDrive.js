const TOKEN_CACHE_KEY = 'philopdf_drive_token';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

function escapeQueryValue(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function makeAuthError(message) {
  const err = new Error(message || 'Google Drive のログイン期限が切れました。再度ログインしてください。');
  err.code = 'AUTH_EXPIRED';
  return err;
}

export class GoogleDriveClient {
  constructor() {
    this.accessToken = '';
    this.expiresAt = 0;
    this.clientId = '';
    this.userEmail = '';
    this.#restoreSession();
  }

  #restoreSession() {
    try {
      const raw = localStorage.getItem(TOKEN_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      // Always preserve clientId & userEmail hint even if token expired (#3)
      this.clientId = parsed?.clientId || '';
      this.userEmail = parsed?.userEmail || '';
      if (parsed?.accessToken && parsed?.expiresAt > Date.now() + 30_000) {
        this.accessToken = parsed.accessToken;
        this.expiresAt = parsed.expiresAt;
      } else {
        this.accessToken = '';
        this.expiresAt = 0;
      }
    } catch {}
  }

  #persistSession() {
    try {
      localStorage.setItem(
        TOKEN_CACHE_KEY,
        JSON.stringify({
          accessToken: this.accessToken,
          expiresAt: this.expiresAt,
          clientId: this.clientId,
          userEmail: this.userEmail,
        })
      );
    } catch {}
  }

  #clearTokenOnly() {
    this.accessToken = '';
    this.expiresAt = 0;
    this.#persistSession();
  }

  #clearAllSession() {
    this.accessToken = '';
    this.expiresAt = 0;
    this.userEmail = '';
    try {
      localStorage.removeItem(TOKEN_CACHE_KEY);
    } catch {}
  }

  isSignedIn(clientId = '') {
    if (!this.accessToken || this.expiresAt <= Date.now() + 30_000) return false;
    if (clientId && this.clientId && this.clientId !== clientId.trim()) return false;
    return true;
  }

  isExpiringSoon(thresholdMs = 300_000) {
    if (!this.accessToken) return true;
    return this.expiresAt <= Date.now() + thresholdMs;
  }

  getUserEmail() {
    return this.userEmail || '';
  }

  async trySilentRefresh(clientId) {
    const cleanId = String(clientId || '').trim();
    if (!cleanId || !this.userEmail) return false;
    if (!window.google?.accounts?.oauth2?.initTokenClient) return false;
    try {
      await Promise.race([
        this.signIn(cleanId, { interactive: false }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('silent_timeout')), 5000)),
      ]);
      return true;
    } catch {
      return false;
    }
  }

  async signIn(clientId, { interactive = true } = {}) {
    const cleanId = String(clientId || '').trim();
    if (!cleanId) {
      throw new Error('Google OAuth クライアントIDが未設定です。設定（⚙）で入力してください。');
    }

    if (interactive && this.isSignedIn(cleanId)) {
      return { accessToken: this.accessToken, userEmail: this.userEmail };
    }

    if (!window.google?.accounts?.oauth2?.initTokenClient) {
      throw new Error(
        'Google ログイン機能（GIS）がまだ読み込まれていません。ネット接続を確認し、数秒待ってからもう一度お試しください。'
      );
    }

    const tokenResp = await new Promise((resolve, reject) => {
      try {
        const config = {
          client_id: cleanId,
          scope: DRIVE_SCOPE,
          callback: (resp) => {
            if (resp?.error) {
              reject(new Error(`Google ログインに失敗しました: ${resp.error_description || resp.error}`));
              return;
            }
            if (!resp?.access_token) {
              reject(new Error('Google アクセストークンを取得できませんでした。'));
              return;
            }
            resolve(resp);
          },
          error_callback: (err) => {
            reject(new Error(`Google ログイン画面エラー: ${err?.type || err?.message || 'キャンセルされました'}`));
          },
        };
        if (this.userEmail && this.clientId === cleanId) {
          config.hint = this.userEmail;
        }
        const tokenClient = window.google.accounts.oauth2.initTokenClient(config);
        tokenClient.requestAccessToken({
          prompt: interactive ? '' : 'none',
        });
      } catch (e) {
        reject(e);
      }
    });

    this.accessToken = tokenResp.access_token;
    const expiresInSec = Number(tokenResp.expires_in) || 3500;
    this.expiresAt = Date.now() + expiresInSec * 1000;
    this.clientId = cleanId;
    this.#persistSession();

    try {
      const about = await this.#fetchJson(`${DRIVE_API}/about?fields=user(displayName,emailAddress)`);
      this.userEmail = about?.user?.emailAddress || about?.user?.displayName || '';
      this.#persistSession();
    } catch {
      // Non-fatal if email lookup fails
    }

    return { accessToken: this.accessToken, userEmail: this.userEmail };
  }

  signOut() {
    const tok = this.accessToken;
    this.#clearAllSession();
    try {
      if (tok && window.google?.accounts?.oauth2?.revoke) {
        window.google.accounts.oauth2.revoke(tok, () => {});
      }
    } catch {}
  }

  async #authFetch(url, options = {}) {
    if (!this.accessToken || this.expiresAt <= Date.now() + 10_000) {
      throw makeAuthError();
    }
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${this.accessToken}`);
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      this.#clearTokenOnly();
      throw makeAuthError();
    }
    return res;
  }

  async #fetchJson(url, options = {}) {
    const res = await this.#authFetch(url, options);
    if (!res.ok) {
      let detail = '';
      try {
        const err = await res.json();
        detail = err?.error?.message || '';
      } catch {}
      const e = new Error(`Google Drive APIエラー (HTTP ${res.status})${detail ? `: ${detail}` : ''}`);
      e.status = res.status;
      throw e;
    }
    return res.json();
  }

  async listFolder(folderId = 'root') {
    const safeId = escapeQueryValue(folderId || 'root');
    const q = `'${safeId}' in parents and trashed=false and (mimeType='application/vnd.google-apps.folder' or mimeType='application/pdf')`;
    const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name,mimeType,modifiedTime,size,parents)')}&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const data = await this.#fetchJson(url);
    const files = Array.isArray(data?.files) ? data.files : [];
    const collator = new Intl.Collator('ja', { sensitivity: 'base' });
    return files.sort((a, b) => {
      const aFolder = a.mimeType === 'application/vnd.google-apps.folder' ? 0 : 1;
      const bFolder = b.mimeType === 'application/vnd.google-apps.folder' ? 0 : 1;
      if (aFolder !== bFolder) return aFolder - bFolder;
      return collator.compare(a.name || '', b.name || '');
    });
  }

  async listRecentPdfs(pageSize = 30) {
    const q = `mimeType='application/pdf' and trashed=false`;
    const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&orderBy=${encodeURIComponent('modifiedTime desc')}&fields=${encodeURIComponent('files(id,name,mimeType,modifiedTime,size,parents)')}&pageSize=${pageSize}&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const data = await this.#fetchJson(url);
    return Array.isArray(data?.files) ? data.files : [];
  }

  async searchPdfs(query) {
    const clean = escapeQueryValue(String(query || '').trim());
    if (!clean) return this.listRecentPdfs();
    const q = `mimeType='application/pdf' and trashed=false and name contains '${clean}'`;
    const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&orderBy=${encodeURIComponent('modifiedTime desc')}&fields=${encodeURIComponent('files(id,name,mimeType,modifiedTime,size,parents)')}&pageSize=40&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const data = await this.#fetchJson(url);
    return Array.isArray(data?.files) ? data.files : [];
  }

  async downloadPdfBytes(fileId) {
    const url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
    const res = await this.#authFetch(url);
    if (!res.ok) {
      throw new Error(`PDFのダウンロードに失敗しました (HTTP ${res.status})`);
    }
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  }

  async findCompanionFile(fileName, parentFolderId = null) {
    const safeName = escapeQueryValue(fileName);
    let q = `name='${safeName}' and trashed=false`;
    if (parentFolderId) {
      q += ` and '${escapeQueryValue(parentFolderId)}' in parents`;
    }
    // Always pick the most recently modified companion file if duplicates exist (#7)
    const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&orderBy=${encodeURIComponent('modifiedTime desc')}&fields=${encodeURIComponent('files(id,name,modifiedTime,parents)')}&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const data = await this.#fetchJson(url);
    const files = Array.isArray(data?.files) ? data.files : [];
    return files[0] || null;
  }

  async downloadTextFile(fileId) {
    const url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
    const res = await this.#authFetch(url);
    if (!res.ok) {
      throw new Error(`ファイルの読み込みに失敗しました (HTTP ${res.status})`);
    }
    return res.text();
  }

  async upsertTextFile({ existingFileId = null, fileName, parentFolderId = null, mimeType = 'text/plain; charset=utf-8', content }) {
    const bodyBytes = new TextEncoder().encode(content);
    let targetId = existingFileId;

    // Prevent duplicate companion files across devices (#7)
    if (!targetId) {
      const existing = await this.findCompanionFile(fileName, parentFolderId).catch(() => null);
      if (existing?.id) targetId = existing.id;
    }

    if (targetId) {
      const patchUrl = `${DRIVE_UPLOAD}/files/${encodeURIComponent(targetId)}?uploadType=media&supportsAllDrives=true`;
      const res = await this.#authFetch(patchUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': mimeType },
        body: bodyBytes,
      });
      if (res.ok) {
        const updated = await res.json();
        return { id: updated.id || targetId };
      }
      if (res.status !== 404) {
        let detail = '';
        try {
          const err = await res.json();
          detail = err?.error?.message || '';
        } catch {}
        throw new Error(`Drive保存エラー (HTTP ${res.status})${detail ? `: ${detail}` : ''}`);
      }
      // If 404 (deleted externally), fall through to recreate below
    }

    const boundary = `philopdf_${Date.now().toString(36)}`;
    const metadata = { name: fileName, mimeType: mimeType.split(';')[0] };
    if (parentFolderId) metadata.parents = [parentFolderId];

    const multipartBody = [
      `--${boundary}\r\n`,
      `Content-Type: application/json; charset=UTF-8\r\n\r\n`,
      `${JSON.stringify(metadata)}\r\n`,
      `--${boundary}\r\n`,
      `Content-Type: ${mimeType}\r\n\r\n`,
      `${content}\r\n`,
      `--${boundary}--`,
    ].join('');

    const createUrl = `${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id,name&supportsAllDrives=true`;
    const created = await this.#fetchJson(createUrl, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    });
    return { id: created.id };
  }
}
