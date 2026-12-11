// Unified Storage & Auth Service:
// - When ./js/firebaseConfig.js has real Firebase credentials: loads pinned Firebase Modular SDK
//   via guarded dynamic import(), uses Email/Password Auth ONLY (no public sign-up UI),
//   Firestore with IndexedDB offline persistence, chunked 400-op batches, and full Logout cache wipe.
// - When Firebase placeholders are untouched OR device boots offline without CDN:
//   boots cleanly into Local / Offline Practice Mode (lightweight text-only localStorage, NEVER audio).

import { FIREBASE_CONFIG, FIREBASE_SDK_VERSION, isFirebaseConfigured } from './firebaseConfig.js';
import { computeUpdatedStreakStats, getLocalDateString } from './metrics.js';

const LOCAL_STORE_KEY = 'diction_local_practice_v1';
const MAX_BATCH_OPS = 400; // Strict limit under Firestore's 500-op batch cap

export const DEFAULT_STATS = {
  schemaVersion: 1,
  currentStreak: 0,
  longestStreak: 0,
  lastPracticeDate: null,
  totalSessions: 0,
  fontSize: 24,
  acceptHomophones: true,
  preferredVoiceURI: '',
};

function createEmptyStore() {
  return {
    paragraphs: [],
    sessions: [],
    weakWords: {},
    stats: { ...DEFAULT_STATS },
  };
}

export class StorageService {
  constructor() {
    /** @type {'local-unconfigured' | 'offline-cdn-fallback' | 'firebase-auth-required' | 'firebase-ready'} */
    this.mode = 'local-unconfigured';
    this.user = null;
    this.data = createEmptyStore();
    this._fb = null;
    this._unsubAuth = null;
    this._loadedUid = null;
    this._loadPromise = null;
    this._listeners = new Set();
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      try {
        fn();
      } catch {
        // Ignore subscriber error
      }
    }
  }

  isCloudConfigured() {
    return isFirebaseConfigured();
  }

  isSignedInCloud() {
    return this.mode === 'firebase-ready' && Boolean(this.user?.uid);
  }

  /**
   * Initialize storage safely. Never white-screens if offline or unconfigured.
   */
  async init() {
    this._loadLocalStore();

    if (!isFirebaseConfigured()) {
      this.mode = 'local-unconfigured';
      this._emit();
      return;
    }

    try {
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
      const [appMod, authMod, fsMod] = await Promise.all([
        import(/* @vite-ignore */ `${base}/firebase-app.js`),
        import(/* @vite-ignore */ `${base}/firebase-auth.js`),
        import(/* @vite-ignore */ `${base}/firebase-firestore.js`),
      ]);

      const app = appMod.initializeApp(FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);

      let db;
      try {
        db = fsMod.initializeFirestore(app, {
          localCache: fsMod.persistentLocalCache({
            tabManager: fsMod.persistentSingleTabManager({ forceOwnership: true }),
          }),
        });
      } catch {
        db = fsMod.getFirestore(app);
      }

      this._fb = { appMod, authMod, fsMod, app, auth, db };

      await new Promise((resolve) => {
        let resolved = false;
        this._unsubAuth = authMod.onAuthStateChanged(auth, async (user) => {
          this.user = user || null;
          if (user) {
            this.mode = 'firebase-ready';
            await this._ensureFirestoreLoaded(user.uid).catch(() => undefined);
          } else {
            this.mode = 'firebase-auth-required';
            this._loadedUid = null;
            this.data = createEmptyStore();
          }
          this._emit();
          if (!resolved) {
            resolved = true;
            resolve();
          }
        });
      });
    } catch {
      this.mode = 'offline-cdn-fallback';
      this._emit();
    }
  }

  /**
   * Email + Password sign-in ONLY (never signInWithRedirect, no sign-up UI).
   */
  async signInEmailPassword(email, password) {
    if (!this._fb) {
      throw new Error('Firebase is not initialized. Check your internet connection or js/firebaseConfig.js.');
    }
    const { authMod, auth } = this._fb;
    const cred = await authMod.signInWithEmailAndPassword(auth, email.trim(), password);
    this.user = cred.user;
    this.mode = 'firebase-ready';
    await this._ensureFirestoreLoaded(cred.user.uid);
    this._emit();
    return cred.user;
  }

  /**
   * Complete Logout Sequence:
   * 1. Wipe all RAM audio blobs/streams
   * 2. Clear localStorage practice cache
   * 3. await signOut(auth)
   * 4. await terminate(db)
   * 5. await clearIndexedDbPersistence(db)
   * 6. Reload page cleanly
   */
  async logoutAndWipe(wipeRamAudioFn) {
    if (typeof wipeRamAudioFn === 'function') {
      wipeRamAudioFn();
    }

    try {
      window.localStorage.removeItem(LOCAL_STORE_KEY);
    } catch {
      // Continue wipe
    }

    this._loadedUid = null;
    this.data = createEmptyStore();

    if (this._fb) {
      const { authMod, fsMod, auth, db } = this._fb;
      try {
        await authMod.signOut(auth);
      } catch {
        // Continue wipe
      }
      try {
        await fsMod.terminate(db);
      } catch {
        // Continue wipe
      }
      try {
        await fsMod.clearIndexedDbPersistence(db);
      } catch {
        // Continue wipe
      }
    }

    window.location.reload();
  }

  resetLocalPracticeData() {
    this.data = createEmptyStore();
    try {
      window.localStorage.removeItem(LOCAL_STORE_KEY);
    } catch {
      // Ignore
    }
    this._emit();
  }

  _loadLocalStore() {
    try {
      const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
      if (!raw) {
        this.data = createEmptyStore();
        return;
      }
      const parsed = JSON.parse(raw);
      this.data = {
        paragraphs: Array.isArray(parsed?.paragraphs) ? parsed.paragraphs : [],
        sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
        weakWords: parsed?.weakWords && typeof parsed.weakWords === 'object' ? parsed.weakWords : {},
        stats: { ...DEFAULT_STATS, ...(parsed?.stats || {}) },
      };
    } catch {
      this.data = createEmptyStore();
    }
  }

  _saveLocalStore() {
    try {
      window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors
    }
  }

  async _ensureFirestoreLoaded(uid, force = false) {
    if (!force && this._loadedUid === uid) return;
    if (this._loadPromise) {
      await this._loadPromise;
      if (!force && this._loadedUid === uid) return;
    }

    const task = this._loadAllFromFirestore(uid)
      .then(() => {
        this._loadedUid = uid;
      })
      .finally(() => {
        if (this._loadPromise === task) {
          this._loadPromise = null;
        }
      });

    this._loadPromise = task;
    await task;
  }

  async _loadAllFromFirestore(uid) {
    const { fsMod, db } = this._fb;
    const [paraSnap, sessSnap, weakSnap, statsSnap] = await Promise.all([
      fsMod.getDocs(fsMod.collection(db, 'users', uid, 'paragraphs')),
      fsMod.getDocs(fsMod.collection(db, 'users', uid, 'sessions')),
      fsMod.getDocs(fsMod.collection(db, 'users', uid, 'weakWords')),
      fsMod.getDoc(fsMod.doc(db, 'users', uid, 'meta', 'stats')),
    ]);

    const paragraphs = paraSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const sessions = sessSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const weakWords = {};
    for (const d of weakSnap.docs) {
      weakWords[d.id] = { ...d.data() };
    }

    const stats = statsSnap.exists()
      ? { ...DEFAULT_STATS, ...statsSnap.data() }
      : { ...DEFAULT_STATS };

    this.data = { paragraphs, sessions, weakWords, stats };
  }

  async _commitChunkedBatches(opExecutors) {
    const { fsMod, db } = this._fb;
    for (let i = 0; i < opExecutors.length; i += MAX_BATCH_OPS) {
      const slice = opExecutors.slice(i, i + MAX_BATCH_OPS);
      const batch = fsMod.writeBatch(db);
      for (const exec of slice) {
        exec(batch, fsMod, db);
      }
      await batch.commit();
    }
  }

  async saveParagraphs(lessons, type) {
    const nowIso = new Date().toISOString();
    const docs = lessons.map((lesson, idx) => ({
      id: `p_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      schemaVersion: 1,
      title: String(lesson.title || 'Untitled').trim().slice(0, 120),
      text: String(lesson.text || '').trim().slice(0, 20000),
      sentences: Array.isArray(lesson.sentences) ? lesson.sentences.slice(0, 300) : [],
      type: type === 'shadowing' ? 'shadowing' : 'teleprompter',
      createdAt: nowIso,
    }));

    if (this.isSignedInCloud()) {
      const uid = this.user.uid;
      const ops = docs.map((item) => (batch, fsMod, db) => {
        const ref = fsMod.doc(db, 'users', uid, 'paragraphs', item.id);
        const { id: _id, ...payload } = item;
        batch.set(ref, payload);
      });
      await this._commitChunkedBatches(ops);
    }

    this.data.paragraphs = [...docs, ...this.data.paragraphs];
    if (!this.isSignedInCloud()) this._saveLocalStore();
    this._emit();
    return docs;
  }

  async renameParagraph(id, newTitle) {
    const safeTitle = String(newTitle || '').trim().slice(0, 120);
    if (!safeTitle) return;

    if (this.isSignedInCloud()) {
      const { fsMod, db } = this._fb;
      const ref = fsMod.doc(db, 'users', this.user.uid, 'paragraphs', id);
      await fsMod.updateDoc(ref, { title: safeTitle });
    }

    this.data.paragraphs = this.data.paragraphs.map((p) =>
      p.id === id ? { ...p, title: safeTitle } : p
    );
    if (!this.isSignedInCloud()) this._saveLocalStore();
    this._emit();
  }

  async deleteParagraph(id) {
    if (this.isSignedInCloud()) {
      const { fsMod, db } = this._fb;
      const ref = fsMod.doc(db, 'users', this.user.uid, 'paragraphs', id);
      await fsMod.deleteDoc(ref);
    }

    this.data.paragraphs = this.data.paragraphs.filter((p) => p.id !== id);
    if (!this.isSignedInCloud()) this._saveLocalStore();
    this._emit();
  }

  async saveSessionAndStats(sessionInput, weakWordUpdates = []) {
    const nowIso = new Date().toISOString();
    const localDate = getLocalDateString(new Date());
    const id = `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const sessionDoc = {
      id,
      schemaVersion: 1,
      mode: sessionInput.mode,
      sourceId: String(sessionInput.sourceId || ''),
      sourceTitle: String(sessionInput.sourceTitle || 'Practice Session').slice(0, 140),
      localDate,
      createdAt: nowIso,
      durationSec: Math.max(0, Math.round(Number(sessionInput.durationSec) || 0)),
      wordCount:
        sessionInput.wordCount === null || sessionInput.wordCount === undefined
          ? null
          : Math.max(0, Math.round(Number(sessionInput.wordCount) || 0)),
      wpm:
        sessionInput.wpm === null || sessionInput.wpm === undefined
          ? null
          : Math.max(0, Math.round(Number(sessionInput.wpm) || 0)),
      accuracyPct:
        sessionInput.accuracyPct === null || sessionInput.accuracyPct === undefined
          ? null
          : Math.max(0, Math.min(100, Math.round(Number(sessionInput.accuracyPct) || 0))),
      transcript: String(sessionInput.transcript || '').slice(0, 15000),
      missedWords: Array.isArray(sessionInput.missedWords)
        ? sessionInput.missedWords.slice(0, 300)
        : [],
      note: String(sessionInput.note || '').trim().slice(0, 500),
    };

    const nextStreakFields = computeUpdatedStreakStats(this.data.stats, localDate);
    const nextStats = {
      ...this.data.stats,
      schemaVersion: 1,
      ...nextStreakFields,
    };

    if (this.isSignedInCloud()) {
      const uid = this.user.uid;
      const ops = [];

      ops.push((batch, fsMod, db) => {
        const ref = fsMod.doc(db, 'users', uid, 'sessions', id);
        const { id: _id, ...payload } = sessionDoc;
        batch.set(ref, payload);
      });

      ops.push((batch, fsMod, db) => {
        const ref = fsMod.doc(db, 'users', uid, 'meta', 'stats');
        batch.set(ref, nextStats, { merge: true });
      });

      for (const u of weakWordUpdates) {
        if (!u.key) continue;
        ops.push((batch, fsMod, db) => {
          const ref = fsMod.doc(db, 'users', uid, 'weakWords', u.key);
          if (u.missDelta > 0) {
            batch.set(
              ref,
              {
                schemaVersion: 1,
                word: u.word,
                missCount: fsMod.increment(u.missDelta),
                greenStreak: 0,
                lastMissedAt: u.lastMissedAt || nowIso,
                mastered: false,
              },
              { merge: true }
            );
          } else {
            batch.set(
              ref,
              {
                schemaVersion: 1,
                word: u.word,
                greenStreak: u.nextGreenStreak,
                mastered: u.nextMastered,
              },
              { merge: true }
            );
          }
        });
      }

      await this._commitChunkedBatches(ops);
    }

    this.data.sessions = [sessionDoc, ...this.data.sessions];
    this.data.stats = nextStats;
    for (const u of weakWordUpdates) {
      if (!u.key) continue;
      this.data.weakWords[u.key] = {
        schemaVersion: 1,
        word: u.word,
        missCount: u.nextMissCount,
        greenStreak: u.nextGreenStreak,
        lastMissedAt: u.lastMissedAt,
        mastered: u.nextMastered,
      };
    }

    if (!this.isSignedInCloud()) this._saveLocalStore();
    this._emit();
    return sessionDoc;
  }

  async deleteSession(id) {
    if (this.isSignedInCloud()) {
      const { fsMod, db } = this._fb;
      await fsMod.deleteDoc(fsMod.doc(db, 'users', this.user.uid, 'sessions', id));
    }
    this.data.sessions = this.data.sessions.filter((s) => s.id !== id);
    if (!this.isSignedInCloud()) this._saveLocalStore();
    this._emit();
  }

  async toggleWeakWordMastered(key) {
    const existing = this.data.weakWords[key];
    if (!existing) return;
    const nextMastered = !existing.mastered;
    const nextGreenStreak = nextMastered ? Math.max(3, existing.greenStreak || 0) : 0;

    if (this.isSignedInCloud()) {
      const { fsMod, db } = this._fb;
      const ref = fsMod.doc(db, 'users', this.user.uid, 'weakWords', key);
      await fsMod.setDoc(
        ref,
        { schemaVersion: 1, mastered: nextMastered, greenStreak: nextGreenStreak },
        { merge: true }
      );
    }

    this.data.weakWords[key] = {
      ...existing,
      schemaVersion: 1,
      mastered: nextMastered,
      greenStreak: nextGreenStreak,
    };
    if (!this.isSignedInCloud()) this._saveLocalStore();
    this._emit();
  }

  async updateSettings(partialStats) {
    const nextStats = {
      ...this.data.stats,
      ...partialStats,
      schemaVersion: 1,
    };

    if (this.isSignedInCloud()) {
      const { fsMod, db } = this._fb;
      const ref = fsMod.doc(db, 'users', this.user.uid, 'meta', 'stats');
      await fsMod.setDoc(ref, nextStats, { merge: true });
    }

    this.data.stats = nextStats;
    if (!this.isSignedInCloud()) this._saveLocalStore();
    this._emit();
  }

  async importValidatedBackup(validatedData) {
    if (this.isSignedInCloud()) {
      const uid = this.user.uid;
      const ops = [];

      for (const p of validatedData.paragraphs) {
        ops.push((batch, fsMod, db) => {
          const { id, ...payload } = p;
          batch.set(fsMod.doc(db, 'users', uid, 'paragraphs', id), payload, { merge: true });
        });
      }

      for (const s of validatedData.sessions) {
        ops.push((batch, fsMod, db) => {
          const { id, ...payload } = s;
          batch.set(fsMod.doc(db, 'users', uid, 'sessions', id), payload, { merge: true });
        });
      }

      for (const [key, w] of Object.entries(validatedData.weakWords)) {
        ops.push((batch, fsMod, db) => {
          batch.set(fsMod.doc(db, 'users', uid, 'weakWords', key), { schemaVersion: 1, ...w }, { merge: true });
        });
      }

      if (validatedData.stats) {
        ops.push((batch, fsMod, db) => {
          batch.set(fsMod.doc(db, 'users', uid, 'meta', 'stats'), validatedData.stats, {
            merge: true,
          });
        });
      }

      await this._commitChunkedBatches(ops);
      await this._ensureFirestoreLoaded(uid, true);
    } else {
      const paraMap = new Map(this.data.paragraphs.map((p) => [p.id, p]));
      for (const p of validatedData.paragraphs) paraMap.set(p.id, p);

      const sessMap = new Map(this.data.sessions.map((s) => [s.id, s]));
      for (const s of validatedData.sessions) sessMap.set(s.id, s);

      this.data.paragraphs = Array.from(paraMap.values()).sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      );
      this.data.sessions = Array.from(sessMap.values()).sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      );
      this.data.weakWords = { ...this.data.weakWords, ...validatedData.weakWords };
      if (validatedData.stats) {
        this.data.stats = { ...DEFAULT_STATS, ...validatedData.stats };
      }
      this._saveLocalStore();
    }

    this._emit();
  }
}
