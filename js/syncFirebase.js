// js/syncFirebase.js
// Sincronização (desktop <-> mobile) usando Firebase (Auth por Google/Email + Firestore).
// Mantém localStorage como cache offline: sempre lemos local, e depois aplicamos remoto.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  EmailAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  linkWithCredential,
  signOut,
  setPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp,
  enableIndexedDbPersistence
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js';
import { mesclarSnapshots, snapshotIgual } from './syncMerge.js?v=20261224-1';

export const firebaseConfig = {
  apiKey: 'AIzaSyDrXDix0uoEX6Cw9REZrNY3gMQgBlCLfYQ',
  authDomain: 'ottrabalho-34c3f.firebaseapp.com',
  projectId: 'ottrabalho-34c3f',
  storageBucket: 'ottrabalho-34c3f.firebasestorage.app',
  messagingSenderId: '415192260216',
  appId: '1:415192260216:web:1624289493c64f7b17d78d',
  measurementId: 'G-NJN6QXGD6X'
};

const STORAGE_KEYS = [
  'ordensTrabalho',
  'registrosLogistica',
  'premiosFestivosPorDia',
  'historicoOTPorMes',
  'controlePrints',
  'controlePrintsApagados',
  'ordensApagadas',
  'materiaisEstoque',
  'registroDiaAtual',
  'configuracaoVeiculo',
  'tabelasCustomizadas',
  'multiplicadores',
  'tiposTrabalhoCustom',
  'appMoeda',
  'appIdioma',
  'precoLitroPadrao'
];

// Chaves guardadas como texto simples (não JSON) no localStorage
const STRING_KEYS = ['appMoeda', 'appIdioma', 'precoLitroPadrao'];

// Opções que o utilizador pode alterar sem ter conta
const CONFIG_KEYS = ['tabelasCustomizadas', 'multiplicadores', 'tiposTrabalhoCustom'];

function safeParse(json, fallback) {
  try {
    const v = JSON.parse(json);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function getLocalSnapshot() {
  const snap = {};
  for (const k of STORAGE_KEYS) {
    if (STRING_KEYS.includes(k)) {
      snap[k] = localStorage.getItem(k);
      continue;
    }
    let fallback;
    if (k === 'configuracaoVeiculo' || k === 'tabelasCustomizadas' || k === 'multiplicadores' || k === 'registroDiaAtual') {
      fallback = null;
    } else if (k.endsWith('PorMes') || k.endsWith('PorDia')) {
      fallback = {};
    } else {
      fallback = [];
    }
    snap[k] = safeParse(localStorage.getItem(k), fallback);
  }
  return snap;
}

function applySnapshotToLocalStorage(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return;
  for (const k of STORAGE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(snapshot, k)) {
      if (STRING_KEYS.includes(k)) {
        if (snapshot[k] == null) localStorage.removeItem(k);
        else localStorage.setItem(k, String(snapshot[k]));
      } else {
        localStorage.setItem(k, JSON.stringify(snapshot[k]));
      }
    }
  }
  // O backup local acompanha o estado sincronizado: um backup velho nunca
  // pode ressuscitar prints apagados/antigos quando a lista principal esvazia.
  try {
    if (Array.isArray(snapshot.controlePrints)) {
      localStorage.setItem('controlePrintsBackup', JSON.stringify(snapshot.controlePrints));
    }
  } catch {}
}

// Alteração local ainda não confirmada na nuvem: nunca pode ser
// sobrescrita pelo remoto ao reabrir (era a causa de "voltar dias atrás").
function marcarLocalPorEnviar(quando) {
  try {
    localStorage.setItem('__syncLocalUpdatedAt', quando || new Date().toISOString());
    localStorage.setItem('__syncDirty', '1');
  } catch {}
}
function localPorEnviar() {
  try { return localStorage.getItem('__syncDirty') === '1'; } catch { return false; }
}

// Hash do último estado confirmado na nuvem (push ok ou remoto aplicado).
// Serve para reconhecer um "dirty" falso: marcado sem os dados terem
// mudado desde a última sincronização (ex.: guardar ao abrir a app).
function hashSnapshotAtual() {
  try { return JSON.stringify(getLocalSnapshot()); } catch { return ''; }
}
function registarHashSincronizado() {
  try { localStorage.setItem('__syncLastHash', hashSnapshotAtual()); } catch {}
}
function limparDirtySeSemMudanca() {
  if (!localPorEnviar()) return false;
  try {
    const ultimo = localStorage.getItem('__syncLastHash');
    if (ultimo && ultimo === hashSnapshotAtual()) {
      localStorage.removeItem('__syncDirty');
      // O carimbo era falso (sem mudança real): não pode continuar a
      // parecer mais novo que os dados do outro aparelho.
      localStorage.setItem('__syncLocalUpdatedAt', '1970-01-01T00:00:00.000Z');
      return true;
    }
  } catch {}
  return false;
}
// O dirty local só tem prioridade se o salvamento local for mais novo
// que o remoto. Se o outro aparelho guardou depois (remoto mais novo),
// o remoto ganha — senão um dirty preso neste aparelho bloqueava para
// sempre a restauração dos dados do outro aparelho.
function limparDirtySincronizado(remoteUpdatedAt) {
  try {
    localStorage.removeItem('__syncDirty');
    if (remoteUpdatedAt) localStorage.setItem('__syncLocalUpdatedAt', remoteUpdatedAt);
  } catch {}
  registarHashSincronizado();
}

function saveSessionCache(uid, email) {
  try {
    if (uid) {
      localStorage.setItem('__syncSessionUid', uid);
      localStorage.setItem('__syncSessionEmail', email || '');
    } else {
      localStorage.removeItem('__syncSessionUid');
      localStorage.removeItem('__syncSessionEmail');
    }
  } catch {}
}

function loadSessionCache() {
  try {
    const uid = localStorage.getItem('__syncSessionUid') || null;
    const email = localStorage.getItem('__syncSessionEmail') || '';
    return uid ? { uid, email } : null;
  } catch {
    return null;
  }
}

function hasAnyData(snapshot) {
  try {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const ots = Array.isArray(snapshot.ordensTrabalho) ? snapshot.ordensTrabalho.length : 0;
    const log = Array.isArray(snapshot.registrosLogistica) ? snapshot.registrosLogistica.length : 0;
    const hist = snapshot.historicoOTPorMes && typeof snapshot.historicoOTPorMes === 'object'
      ? Object.keys(snapshot.historicoOTPorMes).length
      : 0;
    const fest = snapshot.premiosFestivosPorDia && typeof snapshot.premiosFestivosPorDia === 'object'
      ? Object.keys(snapshot.premiosFestivosPorDia).length
      : 0;
    const veic = snapshot.configuracaoVeiculo ? 1 : 0;
    const prints = Array.isArray(snapshot.controlePrints) ? snapshot.controlePrints.length : 0;
    return (ots + log + hist + fest + veic + prints) > 0;
  } catch {
    return false;
  }
}

export class FirebaseSync {
  constructor(options = {}) {
    this.enabled = options.enabled ?? true;
    this.onRemoteApplied = options.onRemoteApplied || (() => {});
    this.onStatus = options.onStatus || (() => {});

    this._app = null;
    this._auth = null;
    this._db = null;
    this._storage = null;
    this._uid = null;
    this._isAnonymous = true;
    this._unsub = null;
    this._listenerUid = null;
    this._authUnsub = null;
    this._syncAoVoltar = null;
    this._initialized = false;

    this._lastPushedHash = '';
  }

  getUserInfo() {
    const u = this._auth?.currentUser;
    return {
      uid: this._uid,
      isAnonymous: !!u?.isAnonymous,
      email: u?.email || null,
      providerIds: (u?.providerData || []).map(p => p?.providerId).filter(Boolean)
    };
  }

  isConfigured() {
    return !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
  }

  async init() {
    if (!this.enabled) {
      this.onStatus({ state: 'disabled' });
      return;
    }

    if (!this.isConfigured()) {
      this.onStatus({ state: 'not-configured' });
      return;
    }

    if (this._initialized) return;

    this.onStatus({ state: 'initializing' });

    const cached = loadSessionCache();
    if (cached) {
      this.onStatus({ state: 'ready', uid: cached.uid, email: cached.email, fromCache: true });
    }

    this._app = initializeApp(firebaseConfig);
    this._auth = getAuth(this._app);
    this._db = getFirestore(this._app);
    // Fila de escrita persistente: um save feito ao fechar a app fica
    // guardado no aparelho e é enviado na próxima abertura/rede.
    try { await enableIndexedDbPersistence(this._db); } catch {}
    this._storage = getStorage(this._app);

    let persistenceOk = false;
    try {
      await setPersistence(this._auth, indexedDBLocalPersistence);
      persistenceOk = true;
    } catch {
      try {
        await setPersistence(this._auth, browserLocalPersistence);
        persistenceOk = true;
      } catch {}
    }
    if (!persistenceOk) {
      try { localStorage.setItem('__syncPersistFallback', '1'); } catch {}
    }

    try {
      const res = await getRedirectResult(this._auth);
      if (res && this._auth.currentUser) {
        this._uid = this._auth.currentUser.uid;
        this._isAnonymous = !!this._auth.currentUser.isAnonymous;
      }
    } catch (e) {
      this.onStatus({ state: 'redirect-error', error: this._formatError(e) });
    }

    await this._ensureAuthListener();

    this._initialized = true;
    if (!this._uid) {
      saveSessionCache(null);
      this.onStatus({ state: 'logged-out' });
      return;
    }

    this.onStatus({ state: 'ready', uid: this._uid, ...this.getUserInfo() });

    this._startRealtimeListener();
    await this._pullRemoteOnLogin();
    await this._pushLocalIfNewer('init');
  }

  async _ensureAuthListener() {
    if (this._authUnsub) return;

    await new Promise((resolve) => {
      let first = true;
      this._authUnsub = onAuthStateChanged(this._auth, (user) => {
        const prevUid = this._uid;
        this._uid = user?.uid || null;
        this._isAnonymous = !!user?.isAnonymous;

        if (this._uid) {
          saveSessionCache(this._uid, user?.email || '');
        } else {
          saveSessionCache(null);
        }

        if (first) {
          first = false;
          resolve();
        }

        if (!this._initialized) return;

        if (!this._uid) {
          this._unsub?.();
          this._unsub = null;
          this._listenerUid = null;
          this.onStatus({ state: 'logged-out', explicit: true });
          return;
        }

        if (this._uid !== prevUid) {
          try {
            this.onStatus({ state: 'ready', uid: this._uid, ...this.getUserInfo() });
          } catch {}
          this._startRealtimeListener();
          Promise.resolve()
            .then(() => this._pullRemoteOnLogin())
            .then(() => this._pushLocalIfNewer('session-restored'))
            .catch(() => {});
        }
      });
    });
  }

  _docRef() {
    return doc(this._db, 'users', this._uid, 'appData', 'main');
  }

  // ── Upload de Fotos ─────────────────────────────────────────────────────
  async uploadFoto(file, otId) {
    if (!this._initialized || !this._uid) {
      throw new Error('Usuário não está logado. Faça login com Google antes de enviar fotos.');
    }
    if (!file) throw new Error('Nenhum arquivo fornecido.');

    const safeOtId = String(otId || 'sem-ot').replace(/[^a-zA-Z0-9_-]/g, '_');
    const nomeSeguro = String(file.name || 'foto.jpg').replace(/[^a-zA-Z0-9_.-]/g, '_');
    const caminho = `users/${this._uid}/fotos/${safeOtId}/${Date.now()}_${nomeSeguro}`;

    const ref = storageRef(this._storage, caminho);
    await uploadBytes(ref, file, { contentType: file.type || 'image/jpeg' });
    const url = await getDownloadURL(ref);

    return { url, caminho, uid: this._uid, nomeArquivo: nomeSeguro, criadoEm: new Date().toISOString() };
  }

  async removerFoto(caminho) {
    if (!this._initialized || !this._uid) return false;
    if (!caminho) return false;
    try {
      const ref = storageRef(this._storage, caminho);
      await deleteObject(ref);
      return true;
    } catch (e) {
      console.warn('Falha ao remover foto:', e);
      return false;
    }
  }

  async _readDocForUid(uid) {
    try {
      const ref = doc(this._db, 'users', uid, 'appData', 'main');
      const snap = await getDoc(ref);
      return snap.exists() ? snap.data() : null;
    } catch {
      return null;
    }
  }

  async _writeDocForUid(uid, payload) {
    try {
      const ref = doc(this._db, 'users', uid, 'appData', 'main');
      await setDoc(ref, payload, { merge: true });
      return true;
    } catch {
      return false;
    }
  }

  async _migrateFromAnonymousIfNeeded(prevAnonUid, newUid) {
    if (!prevAnonUid || !newUid || prevAnonUid === newUid) return;

    const anonRemote = await this._readDocForUid(prevAnonUid);
    const newRemote = await this._readDocForUid(newUid);

    let mergedData = getLocalSnapshot();
    if (anonRemote?.data) {
      mergedData = mesclarSnapshots(mergedData, anonRemote.data, {
        localAt: localStorage.getItem('__syncLocalUpdatedAt') || '',
        remotoAt: anonRemote?.meta?.updatedAt || ''
      });
    }
    if (newRemote?.data) {
      mergedData = mesclarSnapshots(mergedData, newRemote.data, {
        localAt: localStorage.getItem('__syncLocalUpdatedAt') || '',
        remotoAt: newRemote?.meta?.updatedAt || ''
      });
      if (snapshotIgual(mergedData, newRemote.data)) {
        applySnapshotToLocalStorage(newRemote.data || {});
        limparDirtySincronizado(newRemote?.meta?.updatedAt);
        this.onRemoteApplied(newRemote.data || {});
        return;
      }
    }
    const mergedPayload = {
      meta: {
        updatedAt: new Date().toISOString(),
        updatedReason: 'migrate',
        serverUpdatedAt: serverTimestamp()
      },
      data: mergedData
    };
    await this._writeDocForUid(newUid, mergedPayload);
    applySnapshotToLocalStorage(mergedPayload.data || {});
    limparDirtySincronizado(mergedPayload.meta.updatedAt);
    this.onRemoteApplied(mergedPayload.data || {});
  }

  async entrarGoogle() {
    if (!this._initialized) await this.init();

    const prevAnonUid = this._uid;

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    provider.addScope('https://www.googleapis.com/auth/drive.file');

    try {
      try {
        const _resLogin = await signInWithPopup(this._auth, provider);
        try { const _cred = GoogleAuthProvider.credentialFromResult(_resLogin); if (_cred && _cred.accessToken) localStorage.setItem('driveToken', JSON.stringify({ token: _cred.accessToken, exp: Date.now() + 55*60*1000 })); } catch {}
      } catch (ePopup) {
        const code = String(ePopup?.code || '');
        const msg = String(ePopup?.message || ePopup);

        if (code.includes('popup') || msg.toLowerCase().includes('popup')) {
          await signInWithRedirect(this._auth, provider);
          return;
        }
        throw ePopup;
      }
    } catch (e) {
      this.onStatus({ state: 'auth-error', error: this._formatError(e) });
      throw e;
    }

    const u = this._auth.currentUser;
    if (!u) return;
    this._uid = u.uid;
    this._isAnonymous = !!u.isAnonymous;
    saveSessionCache(this._uid, u.email || '');

    await this._pullRemoteOnLogin();

    this.onStatus({ state: 'ready', uid: this._uid, ...this.getUserInfo() });
    this._startRealtimeListener();

    await this._migrateFromAnonymousIfNeeded(prevAnonUid, this._uid);

    await this._pushLocalIfNewer('login-google');
  }

  async criarContaEmailSenha(email, senha) {
    if (!this._initialized) await this.init();

    const prevAnonUid = this._uid;

    try {
      const current = this._auth.currentUser;
      if (current && current.isAnonymous) {
        const cred = EmailAuthProvider.credential(email, senha);
        await linkWithCredential(current, cred);
      } else {
        await createUserWithEmailAndPassword(this._auth, email, senha);
      }
    } catch (e) {
      this.onStatus({ state: 'auth-error', error: this._formatError(e) });
      throw e;
    }

    const u = this._auth.currentUser;
    if (!u) return;
    this._uid = u.uid;
    this._isAnonymous = !!u.isAnonymous;
    saveSessionCache(this._uid, u.email || '');

    await this._pullRemoteOnLogin();

    this.onStatus({ state: 'ready', uid: this._uid, ...this.getUserInfo() });
    this._startRealtimeListener();
    await this._migrateFromAnonymousIfNeeded(prevAnonUid, this._uid);
    await this._pushLocalIfNewer('signup-email');
  }

  async entrarEmailSenha(email, senha) {
    if (!this._initialized) await this.init();

    const prevAnonUid = this._uid;

    try {
      await signInWithEmailAndPassword(this._auth, email, senha);
    } catch (e) {
      this.onStatus({ state: 'auth-error', error: this._formatError(e) });
      throw e;
    }

    const u = this._auth.currentUser;
    if (!u) return;
    this._uid = u.uid;
    this._isAnonymous = !!u.isAnonymous;
    saveSessionCache(this._uid, u.email || '');

    await this._pullRemoteOnLogin();

    this.onStatus({ state: 'ready', uid: this._uid, ...this.getUserInfo() });
    this._startRealtimeListener();
    await this._migrateFromAnonymousIfNeeded(prevAnonUid, this._uid);
    await this._pushLocalIfNewer('login-email');
  }

  async _pullRemoteOnLogin() {
    const pendente = localStorage.getItem('__configPendente') === '1';
    const configLocal = {};
    if (pendente) {
      for (const k of CONFIG_KEYS) {
        const raw = localStorage.getItem(k);
        if (raw !== null) configLocal[k] = raw;
      }
    }

    await this._pullRemoteOnLoginBase();

    // Opções alteradas sem conta têm prioridade sobre as da nuvem e são enviadas agora
    if (pendente && this._uid) {
      try {
        for (const [k, raw] of Object.entries(configLocal)) localStorage.setItem(k, raw);
        this.onRemoteApplied(getLocalSnapshot());
        this._lastPushedHash = '';
        await this.pushLocal('config-offline');
        localStorage.removeItem('__configPendente');
      } catch (e) {
        console.warn('Falha ao enviar opções guardadas offline:', e);
      }
    }
  }

  // Reconcilia local x remoto sem nunca deixar um aparelho velho vencer:
  // mescla por registro; se o resultado é o remoto, aplica e limpa o dirty
  // preso; se há registos locais que o remoto não tem, aplica a mescla e
  // envia-a. Edição real pendente não é sobrescrita nem apaga o outro lado.
  async _reconciliarRemoto(remote, reason = 'pull') {
    if (!remote?.data) return false;
    limparDirtySeSemMudanca();
    const localData = getLocalSnapshot();
    const localAt = localStorage.getItem('__syncLocalUpdatedAt') || '';
    const remoteAt = remote?.meta?.updatedAt || '';
    if (!localPorEnviar() && remoteAt && localAt && remoteAt < localAt) return false;
    const merged = mesclarSnapshots(localData, remote.data, { localAt, remotoAt: remoteAt });
    const mudouLocal = !snapshotIgual(merged, localData);
    if (snapshotIgual(merged, remote.data)) {
      if (mudouLocal) {
        applySnapshotToLocalStorage(remote.data || {});
        this.onRemoteApplied(remote.data || {});
      }
      limparDirtySincronizado(remoteAt);
      this._lastPushedHash = this._computeHash(remote.data || {});
      this.onStatus({ state: 'remote-applied', at: remoteAt || null });
      return true;
    }
    if (mudouLocal) {
      applySnapshotToLocalStorage(merged);
      this.onRemoteApplied(merged);
    }
    marcarLocalPorEnviar(localAt && localAt > remoteAt ? localAt : new Date().toISOString());
    await this._pushNow(reason, merged);
    return true;
  }

  async _pullRemoteOnLoginBase() {
    try {
      if (!this._initialized || !this._uid) return;
      this.onStatus({ state: 'syncing', phase: 'pull' });
      const remote = await this.fetchRemoteOnce();
      if (!remote || !remote.data) {
        this.onStatus({ state: 'ready', uid: this._uid, ...this.getUserInfo() });
        return;
      }
      await this._reconciliarRemoto(remote, 'pull-login');
    } catch (e) {
      console.warn('Falha ao puxar remoto no login:', e);
      this.onStatus({ state: 'read-error', error: this._formatError(e) });
    }
  }

  async _pushLocalIfNewer(reason) {
    try {
      if (!this._initialized || !this._uid) return;
      limparDirtySeSemMudanca();
      const resultado = await this._fetchRemoteResult();
      if (!resultado.ok) return; // sem leitura fiável, não empurrar por cima
      if (!resultado.remote?.data) {
        if (localPorEnviar() || hasAnyData(getLocalSnapshot())) await this._pushNow(reason);
        return;
      }
      await this._reconciliarRemoto(resultado.remote, reason);
    } catch {
      // não bloqueia o usuário
    }
  }

  // Voltar ao app / rede de volta: puxar primeiro (e só enviar a mescla),
  // em vez de só fazer flush de um dirty possivelmente velho.
  async sincronizarAoVoltar(reason = 'voltar') {
    if (!this._initialized || !this._uid) return;
    if (this._syncAoVoltar) return this._syncAoVoltar;
    this._syncAoVoltar = (async () => {
      this._startRealtimeListener();
      await this._pullRemoteOnLogin();
      await this._pushLocalIfNewer(reason);
    })().catch(() => {}).finally(() => { this._syncAoVoltar = null; });
    return this._syncAoVoltar;
  }

  async sair() {
    if (!this._initialized) return;
    saveSessionCache(null);
    try {
      await signOut(this._auth);
    } catch {}
    this._uid = null;
    this._isAnonymous = false;
    this._unsub?.();
    this._unsub = null;
    this._listenerUid = null;
    this.onStatus({ state: 'logged-out', explicit: true });
  }

  _computeHash(obj) {
    try {
      return JSON.stringify(obj);
    } catch {
      return '';
    }
  }

  async _fetchRemoteResult() {
    if (!this._initialized || !this._uid) return { ok: false, remote: null };
    try {
      const snap = await Promise.race([getDoc(this._docRef()), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout-sync')), 8000))]);
      return { ok: true, remote: snap.exists() ? snap.data() : null };
    } catch (e) {
      console.warn('Falha ao ler remoto:', e);
      this.onStatus({ state: 'read-error', error: String(e) });
      return { ok: false, remote: null };
    }
  }

  async fetchRemoteOnce() {
    const resultado = await this._fetchRemoteResult();
    return resultado.ok ? resultado.remote : null;
  }

  _startRealtimeListener() {
    if (!this._uid || !this._db) return;
    if (this._unsub && this._listenerUid === this._uid) return;
    // UID mudou (sessão restaurada/login): o listener antigo lia outro
    // documento e este aparelho nunca recebia os dados da conta atual.
    try { this._unsub?.(); } catch {}
    this._unsub = null;
    const uidListener = this._uid;
    this._listenerUid = uidListener;
    this._unsub = onSnapshot(
      this._docRef(),
      (snap) => {
        if (this._listenerUid !== uidListener || this._uid !== uidListener) return;
        if (!snap.exists()) return;
        const remote = snap.data();
        const localAt = localStorage.getItem('__syncLocalUpdatedAt') || '';
        if (!localPorEnviar() && remote?.meta?.updatedAt && localAt && remote.meta.updatedAt <= localAt) return;
        this._reconciliarRemoto(remote, 'realtime').catch(() => {});
      },
      (err) => {
        console.warn('Listener Firestore falhou:', err);
        if (this._listenerUid === uidListener) {
          this._unsub = null;
          this._listenerUid = null;
        }
        this.onStatus({ state: 'listen-error', error: String(err) });
      }
    );
  }

  async pushLocal(reason = 'change') {
    // Guardar sem alteração real (abrir/renderizar) não marca dirty nem envia.
    if (limparDirtySeSemMudanca()) return;
    if (/^(flush|auto)/.test(String(reason)) && !localPorEnviar()) return;
    if (!/^(auto|init|login|session|force)/.test(String(reason))) {
      marcarLocalPorEnviar(new Date().toISOString());
    }
    if (!this._initialized || !this._uid) return;

    const imediato = /manual|flush|force|login|init|session|config-offline|auto/.test(String(reason));
    if (!imediato) {
      clearTimeout(this._pushTimer);
      this._pushTimer = setTimeout(() => { this._pushNow(reason).catch(() => {}); }, 800);
      return;
    }
    clearTimeout(this._pushTimer);
    await this._pushNow(reason);
  }

  async _pushNow(reason = 'change', dadosMesclados = null) {
    if (!this._initialized || !this._uid) return;
    if (this._pushing) { this._pushQueued = reason; return; }
    // Offline: manter o dirty local em vez de enfileirar no Firestore um
    // snapshot inteiro que, ao reconectar, podia cair por cima de dados
    // mais novos do outro aparelho antes da reconciliação.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (dadosMesclados) applySnapshotToLocalStorage(dadosMesclados);
      return;
    }
    this._pushing = true;
    try {
      let data = dadosMesclados || getLocalSnapshot();
      if (!dadosMesclados) {
        const resultado = await this._fetchRemoteResult();
        if (!resultado.ok) return; // mantém dirty; tenta ao voltar/reabrir
        const remote = resultado.remote;
        if (remote?.data) {
          const localAt = localStorage.getItem('__syncLocalUpdatedAt') || '';
          const remoteAt = remote?.meta?.updatedAt || '';
          data = mesclarSnapshots(data, remote.data, { localAt, remotoAt: remoteAt });
          if (snapshotIgual(data, remote.data)) {
            if (!snapshotIgual(data, getLocalSnapshot())) {
              applySnapshotToLocalStorage(remote.data || {});
              this.onRemoteApplied(remote.data || {});
            }
            limparDirtySincronizado(remoteAt);
            this._lastPushedHash = this._computeHash(remote.data || {});
            return;
          }
          if (!snapshotIgual(data, getLocalSnapshot())) {
            applySnapshotToLocalStorage(data);
            this.onRemoteApplied(data);
          }
        }
      }
      let carimbo = localStorage.getItem('__syncLocalUpdatedAt') || '';
      if (!carimbo || carimbo.startsWith('1970-')) carimbo = new Date().toISOString();
      const payload = {
        meta: { updatedAt: carimbo, updatedReason: reason, serverUpdatedAt: serverTimestamp() },
        data
      };
      const h = this._computeHash(data);
      if (h && h === this._lastPushedHash && !localPorEnviar()) return;
      await setDoc(this._docRef(), payload, { merge: true });
      this._lastPushedHash = h;
      try { localStorage.setItem('__syncLastHash', h); } catch {}
      if ((localStorage.getItem('__syncLocalUpdatedAt') || '') === carimbo &&
          snapshotIgual(getLocalSnapshot(), data)) {
        try { localStorage.removeItem('__syncDirty'); } catch {}
      }
      this.onStatus({ state: 'pushed', at: carimbo, reason });
    } catch (e) {
      console.warn('Falha ao enviar remoto:', e);
      this.onStatus({ state: 'push-error', error: this._formatError(e) });
    } finally {
      this._pushing = false;
      if (this._pushQueued) {
        const r = this._pushQueued; this._pushQueued = null;
        this._pushNow(r).catch(() => {});
      }
    }
  }

  async forceSync(reason = 'manual') {
    if (!this._initialized) await this.init();
    if (!this._uid) {
      this.onStatus({ state: 'logged-out' });
      return;
    }
    try {
      this.onStatus({ state: 'syncing', phase: 'force-pull' });
      this._startRealtimeListener();
      await this._pullRemoteOnLogin();
      this.onStatus({ state: 'syncing', phase: 'force-push' });
      await this._pushLocalIfNewer(`force-${reason}`);
      this.onStatus({ state: 'sync-ok' });
    } catch (e) {
      this.onStatus({ state: 'sync-error', error: this._formatError(e) });
    }
  }

  _formatError(e) {
    try {
      const parts = [];
      if (e?.code) parts.push(String(e.code));
      if (e?.message) parts.push(String(e.message));
      const base = parts.filter(Boolean).join(' | ');
      return base || String(e);
    } catch {
      return String(e);
    }
  }
}

// ── Auto-inicialização ────────────────────────────────────────────────────────
(async function autoInitFirebaseSync() {
  try {
    let callbacks = null;
    for (let i = 0; i < 50; i++) {
      if (window.__syncCallbacks) { callbacks = window.__syncCallbacks; break; }
      await new Promise(r => setTimeout(r, 100));
    }

    const onRemoteApplied = callbacks?.onRemoteApplied || (() => {});
    const onStatus = callbacks?.onStatus || (() => {});

    window.__firebaseSync = new FirebaseSync({
      enabled: true,
      onRemoteApplied,
      onStatus
    });

    // Salvar sempre ao fechar/sair: registar já, antes do init terminar.
    if (typeof document !== 'undefined') {
      const flush = () => {
        try { window.__firebaseSync?.pushLocal('flush-hide'); } catch {}
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush();
        else window.__firebaseSync?.sincronizarAoVoltar('visibility');
      });
      window.addEventListener('pagehide', flush);
      window.addEventListener('beforeunload', flush);
      window.addEventListener('pageshow', () => {
        window.__firebaseSync?.sincronizarAoVoltar('pageshow');
      });
      window.addEventListener('online', () => {
        window.__firebaseSync?.sincronizarAoVoltar('online');
      });
    }

    await window.__firebaseSync.init();

    window.uploadFotoParaNuvem = async function (file, otId) {
      if (!window.__firebaseSync) throw new Error('Sync não inicializado.');
      return await window.__firebaseSync.uploadFoto(file, otId);
    };
    window.removerFotoDaNuvem = async function (caminho) {
      if (!window.__firebaseSync) return false;
      return await window.__firebaseSync.removerFoto(caminho);
    };

    try { window.__syncReady = true; } catch {}
  } catch (e) {
    console.warn('[syncFirebase] auto-init falhou:', e);
    try {
      if (window.__syncCallbacks?.onStatus) {
        window.__syncCallbacks.onStatus({ state: 'init-error', error: String(e?.message || e) });
      }
    } catch {}
  }
})();
