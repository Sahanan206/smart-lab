/**
 * Authentication & automatic calculation storage.
 * Uses Firebase Auth (Google + Email/Password) and Cloud Firestore when
 * FIREBASE_CONFIG is set in config.js; otherwise falls back to browser storage.
 */

const FIREBASE_VERSION = "11.1.0";
const HISTORY_KEY = "smartlab.history.v1";
const MAX_ITEMS = 100;

let fb = null; // { auth, db, authMod, fsMod }
let initPromise = null;
let currentUser = null;
const authListeners = new Set();

export function isAuthConfigured() {
  const cfg = window.SMARTLAB_CONFIG?.FIREBASE_CONFIG;
  return Boolean(cfg && cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
}

export function getCurrentUser() {
  return currentUser;
}

export function onAuthChange(cb) {
  authListeners.add(cb);
  return () => authListeners.delete(cb);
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

async function ensureFirebase() {
  if (!isAuthConfigured()) return null;
  if (fb) return fb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`),
    ]);

    const app = appMod.getApps().length
      ? appMod.getApp()
      : appMod.initializeApp(window.SMARTLAB_CONFIG.FIREBASE_CONFIG);
    const auth = authMod.getAuth(app);
    const db = fsMod.getFirestore(app);

    fb = { auth, db, authMod, fsMod };
    return fb;
  })();

  return initPromise;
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
      ctx.authMod.onAuthStateChanged(ctx.auth, (user) => {
        currentUser = user
          ? {
              uid: user.uid,
              email: user.email || "",
              displayName: user.displayName || "",
            }
          : null;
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
  const code = err?.code || "";
  switch (code) {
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
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/unauthorized-domain":
      return "This domain is not yet authorized for sign-in.";
    default:
      return err?.message || "Authentication failed. Please try again.";
  }
}

export async function signInWithGoogle() {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is not enabled yet.");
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
  if (!ctx) throw new Error("Sign-in is not enabled yet.");
  try {
    await ctx.authMod.signInWithEmailAndPassword(ctx.auth, email.trim(), password);
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function signUpWithEmail(email, password, fullName) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is not enabled yet.");
  try {
    const cred = await ctx.authMod.createUserWithEmailAndPassword(ctx.auth, email.trim(), password);
    if (fullName?.trim() && cred.user) {
      await ctx.authMod.updateProfile(cred.user, { displayName: fullName.trim() });
      currentUser = {
        uid: cred.user.uid,
        email: cred.user.email || "",
        displayName: fullName.trim(),
      };
      notifyAuth();
    }
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function sendPasswordReset(email) {
  const ctx = await ensureFirebase();
  if (!ctx) throw new Error("Sign-in is not enabled yet.");
  try {
    await ctx.authMod.sendPasswordResetEmail(ctx.auth, email.trim());
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function signOutUser() {
  if (!fb) {
    currentUser = null;
    notifyAuth();
    return;
  }
  await fb.authMod.signOut(fb.auth);
}

/* ── Automatic History Storage (Firestore when signed in, else browser) ── */

function readLocal() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(rows) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(rows.slice(0, MAX_ITEMS)));
}

function userCol(ctx, uid) {
  return ctx.fsMod.collection(ctx.db, "users", uid, "calculations");
}

function sanitizeData(obj) {
  // Strip undefined values so Firestore never rejects a document.
  return JSON.parse(JSON.stringify(obj));
}

export async function listHistory() {
  if (currentUser && fb) {
    try {
      const q = fb.fsMod.query(
        userCol(fb, currentUser.uid),
        fb.fsMod.orderBy("created_at", "desc"),
        fb.fsMod.limit(MAX_ITEMS),
      );
      const snap = await fb.fsMod.getDocs(q);
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          calculation_type: data.calculation_type,
          inputs: data.inputs || {},
          result: data.result || {},
          created_at:
            typeof data.created_at === "string"
              ? data.created_at
              : data.created_at?.toDate?.().toISOString() || new Date().toISOString(),
        };
      });
    } catch {
      return readLocal();
    }
  }
  return readLocal();
}

export async function saveHistoryEntry(calculationType, inputs, result) {
  const createdAt = new Date().toISOString();
  const cleanInputs = sanitizeData(inputs);
  const cleanResult = sanitizeData(result);

  if (currentUser && fb) {
    try {
      const ref = await fb.fsMod.addDoc(userCol(fb, currentUser.uid), {
        calculation_type: calculationType,
        inputs: cleanInputs,
        result: cleanResult,
        created_at: createdAt,
      });
      return {
        id: ref.id,
        calculation_type: calculationType,
        inputs: cleanInputs,
        result: cleanResult,
        created_at: createdAt,
      };
    } catch {
      // Fall back locally if offline or rules aren't published yet.
    }
  }

  const entry = {
    id: crypto?.randomUUID
      ? crypto.randomUUID()
      : `item-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    calculation_type: calculationType,
    inputs: cleanInputs,
    result: cleanResult,
    created_at: createdAt,
  };
  writeLocal([entry, ...readLocal()]);
  return entry;
}

export async function deleteHistoryEntry(id) {
  if (currentUser && fb) {
    try {
      await fb.fsMod.deleteDoc(fb.fsMod.doc(fb.db, "users", currentUser.uid, "calculations", id));
      return;
    } catch {
      // ignore and also remove locally if present
    }
  }
  writeLocal(readLocal().filter((row) => row.id !== id));
}

export async function clearHistory() {
  if (currentUser && fb) {
    try {
      const snap = await fb.fsMod.getDocs(userCol(fb, currentUser.uid));
      const batch = fb.fsMod.writeBatch(fb.db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      return;
    } catch {
      // fall through
    }
  }
  writeLocal([]);
}
