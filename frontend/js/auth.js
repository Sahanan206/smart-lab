/**
 * Authentication & encrypted automatic history storage.
 * Uses Firebase Auth (Google + Email/Password) and Firebase Realtime Database
 * with client-side AES-GCM-256 encryption per record and strict owner isolation.
 */

import { decryptPayload, encryptPayload } from "./crypto.js";

const FIREBASE_VERSION = "11.1.0";
const LOCAL_HISTORY_KEY = "smartlab.vault.v2";
const LEGACY_HISTORY_KEY = "smartlab.history.v1";
const DEVICE_SALT_KEY = "smartlab.device.salt.v1";
const MAX_ITEMS = 100;

let fb = null; // { auth, db, authMod, dbMod }
let initPromise = null;
let currentUser = null;
let liveUnsubscribe = null;
let lastSaveSignature = "";
let lastSaveTime = 0;

const authListeners = new Set();
const historyListeners = new Set();

export function isAuthConfigured() {
  const cfg = window.SMARTLAB_CONFIG?.FIREBASE_CONFIG;
  return Boolean(cfg && cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.databaseURL && cfg.appId);
}

export function getCurrentUser() {
  return currentUser;
}

export function onAuthChange(cb) {
  authListeners.add(cb);
  return () => authListeners.delete(cb);
}

export function onHistoryChange(cb) {
  historyListeners.add(cb);
  return () => historyListeners.delete(cb);
}

function notifyAuth() {
  for (const cb of authListeners) {
    try {
      cb(currentUser);
    } catch {
      // ignore listener error
    }
  }
}

function notifyHistory(rows) {
  for (const cb of historyListeners) {
    try {
      cb(rows);
    } catch {
      // ignore listener error
    }
  }
}

function getUserCryptoContext(uid) {
  const domain = window.SMARTLAB_CONFIG?.FIREBASE_CONFIG?.projectId || "smartlab";
  return {
    secret: `smartlab:${uid}:${domain}`,
    salt: `smartlab-e2e-salt:${uid}`,
  };
}

function getDeviceCryptoContext() {
  let salt = localStorage.getItem(DEVICE_SALT_KEY);
  if (!salt) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    salt = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(DEVICE_SALT_KEY, salt);
  }
  return {
    secret: `smartlab-local:${window.location.origin}`,
    salt,
  };
}

async function ensureFirebase() {
  if (!isAuthConfigured()) return null;
  if (fb) return fb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
    const [appMod, authMod, dbMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-database.js`),
    ]);

    const app = appMod.getApps().length
      ? appMod.getApp()
      : appMod.initializeApp(window.SMARTLAB_CONFIG.FIREBASE_CONFIG);
    const auth = authMod.getAuth(app);
    const db = dbMod.getDatabase(app);

    fb = { auth, db, authMod, dbMod };
    return fb;
  })();

  return initPromise;
}

function detachLiveListener() {
  if (typeof liveUnsubscribe === "function") {
    liveUnsubscribe();
    liveUnsubscribe = null;
  }
}

async function saveEncryptedProfile(user) {
  if (!fb || !user) return;
  try {
    const { secret, salt } = getUserCryptoContext(user.uid);
    const now = new Date().toISOString();
    const env = await encryptPayload(
      {
        email: user.email || "",
        displayName: user.displayName || "",
        provider: user.providerData?.[0]?.providerId || "password",
        lastSeenAt: now,
      },
      secret,
      salt,
    );
    await fb.dbMod.set(fb.dbMod.ref(fb.db, `users/${user.uid}/profile`), {
      iv: env.iv,
      ct: env.ct,
      updated_at: now,
    });
  } catch {
    // Non-blocking profile sync
  }
}

async function readLocalRecords() {
  const results = [];
  // Read encrypted v2 local vault
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (raw) {
      const env = JSON.parse(raw);
      const { secret, salt } = getDeviceCryptoContext();
      const decoded = await decryptPayload(env, secret, salt);
      if (Array.isArray(decoded)) {
        results.push(...decoded);
      }
    }
  } catch {
    // ignore corrupted vault
  }

  // Migrate any legacy unencrypted v1 entries seamlessly
  try {
    const legacyRaw = localStorage.getItem(LEGACY_HISTORY_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed) && parsed.length) {
        results.push(...parsed);
      }
      localStorage.removeItem(LEGACY_HISTORY_KEY);
      await writeLocalRecords(results);
    }
  } catch {
    // ignore legacy error
  }

  return results
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
    .slice(0, MAX_ITEMS);
}

async function writeLocalRecords(rows) {
  try {
    const trimmed = rows.slice(0, MAX_ITEMS);
    const { secret, salt } = getDeviceCryptoContext();
    const env = await encryptPayload(trimmed, secret, salt);
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(env));
  } catch {
    // ignore storage quota errors
  }
}

async function migrateLocalToAccount(user) {
  if (!fb || !user) return;
  try {
    const localRows = await readLocalRecords();
    if (!localRows.length) return;
    const { secret, salt } = getUserCryptoContext(user.uid);
    const colRef = fb.dbMod.ref(fb.db, `users/${user.uid}/calculations`);

    for (const item of localRows.reverse()) {
      const env = await encryptPayload(
        { inputs: item.inputs || {}, result: item.result || {} },
        secret,
        salt,
      );
      await fb.dbMod.push(colRef, {
        ...env,
        calculation_type: item.calculation_type,
        created_at: item.created_at || new Date().toISOString(),
      });
    }
    localStorage.removeItem(LOCAL_HISTORY_KEY);
  } catch {
    // Keep local vault intact if migration fails (e.g., offline or rules not published yet)
  }
}

async function decryptSnapshot(snap, uid) {
  const raw = snap.val();
  if (!raw || typeof raw !== "object") return [];
  const { secret, salt } = getUserCryptoContext(uid);

  const items = await Promise.all(
    Object.entries(raw).map(async ([id, record]) => {
      try {
        const body = await decryptPayload(record, secret, salt);
        if (!body) return null;
        return {
          id,
          calculation_type: record.calculation_type,
          inputs: body.inputs || {},
          result: body.result || {},
          created_at: record.created_at || "",
        };
      } catch {
        return null;
      }
    }),
  );

  return items
    .filter(Boolean)
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
    .slice(0, MAX_ITEMS);
}

function attachLiveListener(uid) {
  detachLiveListener();
  if (!fb || !uid) return;

  const q = fb.dbMod.query(
    fb.dbMod.ref(fb.db, `users/${uid}/calculations`),
    fb.dbMod.orderByChild("created_at"),
    fb.dbMod.limitToLast(MAX_ITEMS),
  );

  liveUnsubscribe = fb.dbMod.onValue(
    q,
    async (snap) => {
      const rows = await decryptSnapshot(snap, uid);
      notifyHistory(rows);
    },
    () => {
      // Silently ignore listener permission errors until rules are published
    },
  );
}

export async function initAuth() {
  if (!isAuthConfigured()) {
    currentUser = null;
    notifyAuth();
    return null;
  }

  try {
    const ctx = await ensureFirebase();
    return await new Promise((resolve) => {
      let resolved = false;
      ctx.authMod.onAuthStateChanged(ctx.auth, async (user) => {
        detachLiveListener();
        if (user) {
          currentUser = {
            uid: user.uid,
            email: user.email || "",
            displayName: user.displayName || "",
          };
          saveEncryptedProfile(user);
          await migrateLocalToAccount(user);
          attachLiveListener(user.uid);
        } else {
          currentUser = null;
        }
        notifyAuth();
        if (!resolved) {
          resolved = true;
          resolve(currentUser);
        }
      });
    });
  } catch {
    currentUser = null;
    notifyAuth();
    return null;
  }
}

function formatAuthError(err) {
  switch (err?.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed.";
    case "auth/popup-blocked":
      return "Pop-up was blocked by your browser. Please allow pop-ups or use email sign-in.";
    case "auth/account-exists-with-different-credential":
      return "This email is already registered with another sign-in method.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/unauthorized-domain":
      return "This domain is not yet authorized for sign-in.";
    case "auth/operation-not-allowed":
      return "This sign-in method is not enabled yet.";
    default:
      return err?.message || "Authentication failed. Please try again.";
  }
}

export async function signInWithGoogle() {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");
  try {
    const provider = new ctx.authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await ctx.authMod.signInWithPopup(ctx.auth, provider);
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function signInWithEmail(email, password) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");
  try {
    await ctx.authMod.signInWithEmailAndPassword(ctx.auth, email.trim(), password);
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function signUpWithEmail(email, password, fullName) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");
  try {
    const cred = await ctx.authMod.createUserWithEmailAndPassword(ctx.auth, email.trim(), password);
    if (fullName?.trim() && cred.user) {
      await ctx.authMod.updateProfile(cred.user, { displayName: fullName.trim() });
      currentUser = {
        uid: cred.user.uid,
        email: cred.user.email || "",
        displayName: fullName.trim(),
      };
      await saveEncryptedProfile(cred.user);
      notifyAuth();
    }
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function sendPasswordReset(email) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");
  try {
    await ctx.authMod.sendPasswordResetEmail(ctx.auth, email.trim());
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function signOutUser() {
  detachLiveListener();
  if (fb) {
    await fb.authMod.signOut(fb.auth);
  }
  currentUser = null;
  notifyAuth();
}

export async function listHistory() {
  if (currentUser && fb) {
    try {
      const q = fb.dbMod.query(
        fb.dbMod.ref(fb.db, `users/${currentUser.uid}/calculations`),
        fb.dbMod.orderByChild("created_at"),
        fb.dbMod.limitToLast(MAX_ITEMS),
      );
      const snap = await fb.dbMod.get(q);
      return await decryptSnapshot(snap, currentUser.uid);
    } catch {
      return await readLocalRecords();
    }
  }
  return await readLocalRecords();
}

export async function saveHistoryEntry(calculationType, inputs, result) {
  const cleanInputs = JSON.parse(JSON.stringify(inputs));
  const cleanResult = JSON.parse(JSON.stringify(result));
  const sig = `${calculationType}|${JSON.stringify(cleanInputs)}`;
  const nowMs = Date.now();
  if (sig === lastSaveSignature && nowMs - lastSaveTime < 2000) {
    return null;
  }
  lastSaveSignature = sig;
  lastSaveTime = nowMs;

  const createdAt = new Date().toISOString();

  if (currentUser && fb) {
    try {
      const { secret, salt } = getUserCryptoContext(currentUser.uid);
      const env = await encryptPayload({ inputs: cleanInputs, result: cleanResult }, secret, salt);
      const newRef = await fb.dbMod.push(fb.dbMod.ref(fb.db, `users/${currentUser.uid}/calculations`), {
        ...env,
        calculation_type: calculationType,
        created_at: createdAt,
      });
      return {
        id: newRef.key,
        calculation_type: calculationType,
        inputs: cleanInputs,
        result: cleanResult,
        created_at: createdAt,
      };
    } catch {
      // Fall back to encrypted browser vault if temporarily offline
    }
  }

  const entry = {
    id: crypto?.randomUUID
      ? crypto.randomUUID()
      : `item-${nowMs}-${Math.random().toString(16).slice(2, 8)}`,
    calculation_type: calculationType,
    inputs: cleanInputs,
    result: cleanResult,
    created_at: createdAt,
  };
  const next = [entry, ...(await readLocalRecords())];
  await writeLocalRecords(next);
  return entry;
}

export async function deleteHistoryEntry(id) {
  if (currentUser && fb) {
    try {
      await fb.dbMod.remove(fb.dbMod.ref(fb.db, `users/${currentUser.uid}/calculations/${id}`));
      return;
    } catch {
      // fall through
    }
  }
  const next = (await readLocalRecords()).filter((row) => row.id !== id);
  await writeLocalRecords(next);
}

export async function clearHistory() {
  if (currentUser && fb) {
    try {
      await fb.dbMod.remove(fb.dbMod.ref(fb.db, `users/${currentUser.uid}/calculations`));
      return;
    } catch {
      // fall through
    }
  }
  await writeLocalRecords([]);
}
