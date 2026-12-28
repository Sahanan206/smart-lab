/**
 * Authentication & encrypted automatic history storage.
 * - Strictly requires sign-in before accessing the workspace.
 * - New users must register with Email & Password first.
 * - Existing accounts can sign in with either Email & Password or Google.
 * - Persists hasPassword accurately across sessions & reloads so "Set password"
 *   never shows erroneously once a password exists.
 * - Client-side AES-GCM-256 encryption per record + strict auth.uid isolation.
 */

import { decryptPayload, encryptPayload } from "./crypto.js";
import { clearAuthCooldown, evaluatePassword, recordAuthAttempt } from "./security.js";

const FIREBASE_VERSION = "11.1.0";
const MAX_ITEMS = 100;

let fb = null; // { auth, db, authMod, dbMod }
let initPromise = null;
let authStateInitialized = false;
let currentUser = null;
let liveUnsubscribe = null;
let verifyingGoogleUser = false;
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

function toUserSummary(user, profileHasPassword = false) {
  if (!user) return null;
  const providers = Array.isArray(user.providerData)
    ? user.providerData.map((p) => p.providerId).filter(Boolean)
    : [];
  return {
    uid: user.uid,
    email: user.email || "",
    displayName: user.displayName || "",
    emailVerified: Boolean(user.emailVerified),
    hasPassword: Boolean(profileHasPassword || providers.includes("password")),
    hasGoogle: providers.includes("google.com"),
  };
}

function notifyAuth() {
  for (const cb of authListeners) {
    try {
      cb(currentUser);
    } catch {
      // ignore listener errors
    }
  }
}

function notifyHistory(rows) {
  for (const cb of historyListeners) {
    try {
      cb(rows);
    } catch {
      // ignore listener errors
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

async function readEncryptedProfile(uid) {
  if (!fb || !uid) return null;
  try {
    const snap = await fb.dbMod.get(fb.dbMod.ref(fb.db, `users/${uid}/profile`));
    if (!snap.exists()) return null;
    const raw = snap.val();
    const { secret, salt } = getUserCryptoContext(uid);
    return await decryptPayload(raw, secret, salt);
  } catch {
    return null;
  }
}

async function hasExistingProfile(uid) {
  if (!fb || !uid) return false;
  try {
    const snap = await fb.dbMod.get(fb.dbMod.ref(fb.db, `users/${uid}/profile`));
    return snap.exists();
  } catch {
    return false;
  }
}

async function saveEncryptedProfile(user, forceHasPassword = false) {
  if (!fb || !user) return;
  try {
    const providers = (user.providerData || []).map((p) => p.providerId);
    const existing = await readEncryptedProfile(user.uid);
    const hasPassword = Boolean(
      forceHasPassword || existing?.hasPassword || providers.includes("password"),
    );

    const { secret, salt } = getUserCryptoContext(user.uid);
    const now = new Date().toISOString();
    const env = await encryptPayload(
      {
        email: user.email || existing?.email || "",
        displayName: user.displayName || existing?.displayName || "",
        providers: Array.from(new Set([...(existing?.providers || []), ...providers])),
        hasPassword,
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
    return hasPassword;
  } catch {
    return Boolean(forceHasPassword);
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
      // Ignore transient permission errors
    },
  );
}

async function activateUser(user, forceHasPassword = false) {
  // Always reload user from Firebase so providerData reflects linked passwords.
  try {
    await user.reload();
  } catch {
    // Offline fallback uses cached user object
  }
  const freshUser = fb?.auth?.currentUser || user;

  // Check both live providerData AND saved encrypted profile flag.
  const existingProfile = await readEncryptedProfile(freshUser.uid);
  const providers = (freshUser.providerData || []).map((p) => p.providerId);
  const hasPassword = Boolean(
    forceHasPassword || existingProfile?.hasPassword || providers.includes("password"),
  );

  currentUser = toUserSummary(freshUser, hasPassword);
  saveEncryptedProfile(freshUser, hasPassword);
  attachLiveListener(freshUser.uid);
  notifyAuth();
}

export async function initAuth() {
  if (!isAuthConfigured()) {
    currentUser = null;
    notifyAuth();
    return null;
  }

  if (authStateInitialized) {
    return currentUser;
  }

  try {
    const ctx = await ensureFirebase();
    authStateInitialized = true;
    return await new Promise((resolve) => {
      let resolved = false;
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          currentUser = null;
          notifyHistory([]);
          notifyAuth();
          resolve(null);
        }
      }, 6000);

      ctx.authMod.onAuthStateChanged(ctx.auth, async (user) => {
        clearTimeout(timer);
        if (verifyingGoogleUser) {
          return;
        }
        detachLiveListener();
        if (user) {
          await activateUser(user, false);
        } else {
          currentUser = null;
          notifyHistory([]);
          notifyAuth();
        }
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
      return "Incorrect email or password. If you previously signed in with Google, use Google or click Forgot password to set one.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Please sign in instead.";
    case "auth/weak-password":
      return "Use at least 8 characters with uppercase, lowercase, a number, and a symbol.";
    case "auth/invalid-action-code":
    case "auth/expired-action-code":
      return "This link has expired or has already been used. Please request a new one.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in window was closed.";
    case "auth/popup-blocked":
      return "Pop-up was blocked by your browser. Please allow pop-ups or use email sign-in.";
    case "auth/disallowed-useragent":
      return "Google sign-in is blocked inside embedded apps. Please sign in with your Email & Password here.";
    case "auth/account-exists-with-different-credential":
      return "This email is registered with another sign-in method. Please sign in with your password first.";
    case "auth/provider-already-linked":
      return "A password is already linked to this account.";
    case "auth/requires-recent-login":
      return "For your security, please sign out and sign in again before setting a password.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized for sign-in.";
    case "auth/operation-not-allowed":
      return "This sign-in method is not enabled yet.";
    default:
      return err?.message || "Authentication failed. Please try again.";
  }
}

export function isEmbeddedAndroidWebView() {
  const ua = navigator.userAgent || "";
  return /SmartLabAndroid/i.test(ua) || (/Android/i.test(ua) && /;\s*wv\)/i.test(ua));
}

function getActionCodeSettings() {
  return {
    url: `${window.location.origin}${window.location.pathname}`,
    handleCodeInApp: false,
  };
}

export async function signInWithGoogle() {
  if (isEmbeddedAndroidWebView()) {
    throw new Error(
      "Google sign-in isn't supported inside the Android app window. Please sign in with your Email & Password here (use Forgot password on the web once if you haven't set one yet).",
    );
  }

  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");

  verifyingGoogleUser = true;
  try {
    const provider = new ctx.authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const cred = await ctx.authMod.signInWithPopup(ctx.auth, provider);
    const info = ctx.authMod.getAdditionalUserInfo(cred);
    const isNew = Boolean(info?.isNewUser);

    if (isNew) {
      const profileExists = await hasExistingProfile(cred.user.uid);
      if (!profileExists) {
        const prefill = {
          email: cred.user.email || "",
          displayName: cred.user.displayName || "",
        };
        try {
          await ctx.authMod.deleteUser(cred.user);
        } catch {
          // ignore
        }
        try {
          await ctx.authMod.signOut(ctx.auth);
        } catch {
          // ignore
        }
        return { blocked: true, ...prefill };
      }
    }

    clearAuthCooldown("signin");
    await activateUser(cred.user, false);
    return { blocked: false };
  } catch (err) {
    recordAuthAttempt("google");
    throw new Error(formatAuthError(err));
  } finally {
    verifyingGoogleUser = false;
  }
}

export async function signInWithEmail(email, password) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");
  try {
    const cred = await ctx.authMod.signInWithEmailAndPassword(ctx.auth, email.trim(), password);
    clearAuthCooldown("signin");
    await activateUser(cred.user, true);
  } catch (err) {
    recordAuthAttempt("signin");
    throw new Error(formatAuthError(err));
  }
}

export async function signUpWithEmail(email, password, fullName) {
  const strength = evaluatePassword(password);
  if (!strength.ok) {
    throw new Error("Please choose a stronger password that meets all requirements.");
  }
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");
  try {
    recordAuthAttempt("signup");
    const cred = await ctx.authMod.createUserWithEmailAndPassword(ctx.auth, email.trim(), password);
    if (fullName?.trim() && cred.user) {
      await ctx.authMod.updateProfile(cred.user, { displayName: fullName.trim() });
    }
    try {
      await ctx.authMod.sendEmailVerification(cred.user, getActionCodeSettings());
    } catch {
      // Non-blocking
    }
    clearAuthCooldown("signin");
    await activateUser(cred.user, true);
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function linkPasswordToCurrentUser(newPassword) {
  const strength = evaluatePassword(newPassword);
  if (!strength.ok) {
    throw new Error("Please choose a stronger password that meets all requirements.");
  }
  if (!fb || !fb.auth.currentUser) {
    throw new Error("Please sign in first.");
  }
  const user = fb.auth.currentUser;
  if (!user.email) {
    throw new Error("No email address found on this account.");
  }
  try {
    const credential = fb.authMod.EmailAuthProvider.credential(user.email, newPassword);
    await fb.authMod.linkWithCredential(user, credential);
    await user.reload();
    clearAuthCooldown("linkpw");
    currentUser = toUserSummary(fb.auth.currentUser, true);
    await saveEncryptedProfile(fb.auth.currentUser, true);
    notifyAuth();
    return { alreadyLinked: false };
  } catch (err) {
    if (err?.code === "auth/provider-already-linked" || err?.code === "auth/email-already-in-use") {
      clearAuthCooldown("linkpw");
      currentUser = toUserSummary(user, true);
      await saveEncryptedProfile(user, true);
      notifyAuth();
      return { alreadyLinked: true };
    }
    recordAuthAttempt("linkpw");
    throw new Error(formatAuthError(err));
  }
}

export async function sendPasswordReset(email) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is unavailable right now.");
  // Always record cooldown immediately to prevent reset-email flooding.
  recordAuthAttempt("reset");
  try {
    await ctx.authMod.sendPasswordResetEmail(ctx.auth, email.trim(), getActionCodeSettings());
  } catch (err) {
    // Do not leak whether the account exists; only surface formatting/rate-limit errors.
    if (
      err?.code === "auth/invalid-email" ||
      err?.code === "auth/too-many-requests" ||
      err?.code === "auth/operation-not-allowed"
    ) {
      throw new Error(formatAuthError(err));
    }
  }
}

/* ── In-App Firebase Action Link Handlers (Reset / Verify / Recover) ────── */

export async function verifyResetCode(oobCode) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Service is unavailable right now.");
  try {
    const email = await ctx.authMod.verifyPasswordResetCode(ctx.auth, oobCode);
    return email;
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function confirmResetPassword(oobCode, newPassword) {
  const strength = evaluatePassword(newPassword);
  if (!strength.ok) {
    throw new Error("Please choose a stronger password that meets all requirements.");
  }
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Service is unavailable right now.");
  try {
    await ctx.authMod.confirmPasswordReset(ctx.auth, oobCode, newPassword);
    // Clear any stale local lockout after a legitimate verified reset.
    clearAuthCooldown("signin");
    try {
      await ctx.authMod.signOut(ctx.auth);
    } catch {
      // ignore
    }
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function applyVerificationCode(oobCode) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Service is unavailable right now.");
  try {
    await ctx.authMod.applyActionCode(ctx.auth, oobCode);
    if (ctx.auth.currentUser) {
      try {
        await ctx.auth.currentUser.reload();
        currentUser = toUserSummary(ctx.auth.currentUser, currentUser?.hasPassword);
        notifyAuth();
      } catch {
        // ignore
      }
    }
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function applyRecoveryCode(oobCode) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Service is unavailable right now.");
  try {
    const info = await ctx.authMod.checkActionCode(ctx.auth, oobCode);
    await ctx.authMod.applyActionCode(ctx.auth, oobCode);
    const email = info?.data?.email || "";
    if (email) {
      try {
        await ctx.authMod.sendPasswordResetEmail(ctx.auth, email, getActionCodeSettings());
      } catch {
        // ignore
      }
    }
    return email;
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function signOutUser() {
  detachLiveListener();
  lastSaveSignature = "";
  lastSaveTime = 0;
  if (fb) {
    await fb.authMod.signOut(fb.auth);
  }
  currentUser = null;
  notifyHistory([]);
  notifyAuth();
}

export async function listHistory() {
  if (!currentUser || !fb) return [];
  try {
    const q = fb.dbMod.query(
      fb.dbMod.ref(fb.db, `users/${currentUser.uid}/calculations`),
      fb.dbMod.orderByChild("created_at"),
      fb.dbMod.limitToLast(MAX_ITEMS),
    );
    const snap = await fb.dbMod.get(q);
    return await decryptSnapshot(snap, currentUser.uid);
  } catch {
    return [];
  }
}

export async function saveHistoryEntry(calculationType, inputs, result) {
  if (!currentUser || !fb) return null;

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
    return null;
  }
}

export async function deleteHistoryEntry(id) {
  if (!currentUser || !fb) return;
  try {
    await fb.dbMod.remove(fb.dbMod.ref(fb.db, `users/${currentUser.uid}/calculations/${id}`));
  } catch {
    // ignore
  }
}

export async function clearHistory() {
  if (!currentUser || !fb) return;
  try {
    await fb.dbMod.remove(fb.dbMod.ref(fb.db, `users/${currentUser.uid}/calculations`));
  } catch {
    // ignore
  }
}
