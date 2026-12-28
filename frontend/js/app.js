/**
 * SmartLab Pro — Auth-gated SPA router, account linking, and live history sync.
 */

import { preloadConversionOptions } from "./api.js";
import {
  clearHistory,
  deleteHistoryEntry,
  getCurrentUser,
  initAuth,
  linkPasswordToCurrentUser,
  listHistory,
  onAuthChange,
  onHistoryChange,
  saveHistoryEntry,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
} from "./auth.js";
import { destroyGrowthChart } from "./charts.js";
import { renderBuffer } from "./modules/buffer.js";
import { renderConverter } from "./modules/converter.js";
import { renderGrowth } from "./modules/growth.js";
import { renderHistory } from "./modules/history.js";
import { renderMedia } from "./modules/media.js";
import { renderOverview } from "./modules/overview.js";
import { escapeHtml, showToast } from "./utils.js";

const ROUTE_META = {
  overview: { title: "Overview", render: renderOverview },
  buffer: { title: "Buffer Preparation", render: renderBuffer },
  converter: { title: "Unit Converter", render: renderConverter },
  media: { title: "Media Preparation", render: renderMedia },
  growth: { title: "Growth Simulator", render: renderGrowth },
  history: { title: "History", render: renderHistory },
};

const state = {
  route: "overview",
  history: [],
  authMode: "signin", // "signin" | "signup" | "reset"
  authNotice: "",
  authPrefill: { email: "", name: "" },
  workspaceActive: false,
};

const bootLoader = document.getElementById("boot-loader");
const authScreen = document.getElementById("auth-screen");
const authCardBody = document.getElementById("auth-card-body");
const appShell = document.getElementById("app-shell");
const mainEl = document.getElementById("app-main");
const topbarTitle = document.getElementById("topbar-title");
const sidebar = document.getElementById("sidebar");
const backdrop = document.getElementById("sidebar-backdrop");
const historyBadge = document.getElementById("history-count-badge");

function closeSidebar() {
  sidebar.classList.remove("open");
  backdrop.classList.remove("open");
}

function openSidebar() {
  sidebar.classList.add("open");
  backdrop.classList.add("open");
}

function openModal(id) {
  document.getElementById(id)?.classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id)?.classList.add("hidden");
}

function updateBadge() {
  if (historyBadge) {
    historyBadge.textContent = String(state.history.length);
  }
}

async function syncHistory() {
  state.history = await listHistory();
  updateBadge();
}

function wirePasswordToggles(root) {
  root.querySelectorAll(".pw-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = root.querySelector(`#${btn.dataset.target}`);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });
}

function updateAccountCard(user) {
  if (!user) return;
  const avatar = document.getElementById("user-avatar");
  const nameEl = document.getElementById("user-name");
  const emailEl = document.getElementById("user-email");
  const setPwBtn = document.getElementById("set-password-btn");

  const display = user.displayName || user.email?.split("@")[0] || "Account";
  nameEl.textContent = display;
  emailEl.textContent = user.email || "";
  avatar.textContent = display[0].toUpperCase();

  // Show 1-click "Set password" button only when account does not yet have a password linked.
  if (user.hasPassword) {
    setPwBtn.classList.add("hidden");
  } else {
    setPwBtn.classList.remove("hidden");
  }
}

/* ── Auth Gate Screen ───────────────────────────────────────────────────── */

function renderAuthScreen() {
  const mode = state.authMode;
  const titles = {
    signin: { h: "Welcome back", s: "Sign in to access your private SmartLab workspace." },
    signup: { h: "Create your account", s: "Register with email and password first. You can also use Google sign-in anytime after." },
    reset: { h: "Reset your password", s: "Enter your email address and we'll send you a link to set a password." },
  }[mode];

  authCardBody.innerHTML = `
    ${
      mode !== "reset"
        ? `<div class="auth-tabs" role="tablist">
             <button type="button" class="auth-tab${mode === "signin" ? " active" : ""}" data-auth-mode="signin" role="tab" aria-selected="${mode === "signin"}">Sign in</button>
             <button type="button" class="auth-tab${mode === "signup" ? " active" : ""}" data-auth-mode="signup" role="tab" aria-selected="${mode === "signup"}">Create account</button>
           </div>`
        : ""
    }

    <h2 class="auth-heading">${titles.h}</h2>
    <p class="auth-sub">${titles.s}</p>

    <div id="auth-msg">
      ${state.authNotice ? `<div class="callout warn" style="margin:0 0 14px;">${escapeHtml(state.authNotice)}</div>` : ""}
    </div>

    <form id="auth-form">
      ${
        mode === "signup"
          ? `<div class="field">
               <label for="a-name">Full name</label>
               <input id="a-name" type="text" placeholder="Your name" value="${escapeHtml(state.authPrefill.name)}" autocomplete="name" required />
             </div>`
          : ""
      }
      <div class="field">
        <label for="a-email">Email address</label>
        <input id="a-email" type="email" placeholder="name@example.com" value="${escapeHtml(state.authPrefill.email)}" autocomplete="email" required />
      </div>
      ${
        mode !== "reset"
          ? `<div class="field">
               <label for="a-pass">Password</label>
               <div class="pw-wrap">
                 <input id="a-pass" type="password" placeholder="At least 6 characters" minlength="6" autocomplete="${mode === "signin" ? "current-password" : "new-password"}" required />
                 <button type="button" class="pw-toggle" data-target="a-pass" aria-label="Show password">Show</button>
               </div>
             </div>`
          : ""
      }
      ${
        mode === "signup"
          ? `<div class="field">
               <label for="a-confirm">Confirm password</label>
               <div class="pw-wrap">
                 <input id="a-confirm" type="password" placeholder="Re-enter password" minlength="6" autocomplete="new-password" required />
                 <button type="button" class="pw-toggle" data-target="a-confirm" aria-label="Show password">Show</button>
               </div>
             </div>`
          : ""
      }
      <button type="submit" class="btn btn-full" id="a-submit">
        ${{ signin: "Sign in", signup: "Create account", reset: "Send reset link" }[mode]}
      </button>
    </form>

    ${
      mode === "signin"
        ? `<div class="action-row" style="justify-content:center;margin-top:12px;">
             <button type="button" class="btn-link" data-auth-mode="reset">Forgot password?</button>
           </div>
           <div class="auth-divider">or</div>
           <button type="button" class="btn btn-google" id="a-google">
             <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
               <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.83z"/>
               <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z"/>
               <path fill="#FBBC05" d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.27a12 12 0 0 0 0 10.8l4.01-3.1z"/>
               <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z"/>
             </svg>
             <span>Continue with Google</span>
           </button>
           <p class="auth-hint">Available for accounts already created with email &amp; password.</p>`
        : mode === "reset"
          ? `<div class="action-row" style="justify-content:center;margin-top:14px;">
               <button type="button" class="btn-link" data-auth-mode="signin">← Back to sign in</button>
             </div>`
          : `<p class="auth-hint" style="margin-top:14px;">After creating your account, you can sign in with either Email &amp; Password or Google.</p>`
    }
  `;

  wirePasswordToggles(authCardBody);

  authCardBody.querySelectorAll("[data-auth-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.authMode = btn.dataset.authMode;
      state.authNotice = "";
      renderAuthScreen();
    });
  });

  authCardBody.querySelector("#a-google")?.addEventListener("click", async () => {
    const msg = authCardBody.querySelector("#auth-msg");
    const gBtn = authCardBody.querySelector("#a-google");
    msg.innerHTML = "";
    gBtn.disabled = true;
    try {
      const outcome = await signInWithGoogle();
      if (outcome?.blocked) {
        state.authMode = "signup";
        state.authPrefill = { email: outcome.email || "", name: outcome.displayName || "" };
        state.authNotice =
          "No account found for this email yet. Create your account with a password first — after that, you can sign in with Google anytime.";
        renderAuthScreen();
      } else {
        state.authPrefill = { email: "", name: "" };
        showToast("Signed in successfully.");
      }
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">${escapeHtml(err.message)}</div>`;
    } finally {
      gBtn.disabled = false;
    }
  });

  authCardBody.querySelector("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = authCardBody.querySelector("#auth-msg");
    const submit = authCardBody.querySelector("#a-submit");
    msg.innerHTML = "";
    submit.disabled = true;

    try {
      const email = authCardBody.querySelector("#a-email").value.trim();
      state.authPrefill.email = email;

      if (mode === "signin") {
        await signInWithEmail(email, authCardBody.querySelector("#a-pass").value);
        state.authNotice = "";
        state.authPrefill = { email: "", name: "" };
        showToast("Signed in successfully.");
      } else if (mode === "signup") {
        const name = authCardBody.querySelector("#a-name").value.trim();
        const pass = authCardBody.querySelector("#a-pass").value;
        const confirm = authCardBody.querySelector("#a-confirm").value;
        if (pass !== confirm) throw new Error("Passwords do not match.");
        await signUpWithEmail(email, pass, name);
        state.authNotice = "";
        state.authPrefill = { email: "", name: "" };
        showToast("Account created! Verify your email to keep password & Google sign-in linked.");
      } else {
        await sendPasswordReset(email);
        msg.innerHTML = `<div class="callout" style="margin:0 0 14px;">Reset link sent to <strong>${escapeHtml(email)}</strong>. Check your inbox (and spam folder) to set your password.</div>`;
      }
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">${escapeHtml(err.message)}</div>`;
    } finally {
      submit.disabled = false;
    }
  });
}

/* ── Set Password Modal (for Google-only accounts) ──────────────────────── */

function openSetPasswordModal() {
  const user = getCurrentUser();
  if (!user) return;
  const body = document.getElementById("password-modal-body");

  body.innerHTML = `
    <p style="font-size:13px;color:var(--muted);margin:0 0 14px;line-height:1.55;">
      Add a password for <strong>${escapeHtml(user.email)}</strong> so you can sign in with either Email &amp; Password or Google.
    </p>
    <div id="pw-msg"></div>
    <form id="pw-link-form">
      <div class="field">
        <label for="pw-new">New password</label>
        <div class="pw-wrap">
          <input id="pw-new" type="password" minlength="6" placeholder="At least 6 characters" autocomplete="new-password" required />
          <button type="button" class="pw-toggle" data-target="pw-new" aria-label="Show password">Show</button>
        </div>
      </div>
      <div class="field">
        <label for="pw-confirm">Confirm password</label>
        <div class="pw-wrap">
          <input id="pw-confirm" type="password" minlength="6" placeholder="Re-enter password" autocomplete="new-password" required />
          <button type="button" class="pw-toggle" data-target="pw-confirm" aria-label="Show password">Show</button>
        </div>
      </div>
      <button type="submit" class="btn btn-full" id="pw-submit">Save password</button>
    </form>
  `;

  wirePasswordToggles(body);
  openModal("password-modal");

  body.querySelector("#pw-link-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = body.querySelector("#pw-msg");
    const btn = body.querySelector("#pw-submit");
    msg.innerHTML = "";
    btn.disabled = true;
    try {
      const p1 = body.querySelector("#pw-new").value;
      const p2 = body.querySelector("#pw-confirm").value;
      if (p1 !== p2) throw new Error("Passwords do not match.");
  const outcome = await linkPasswordToCurrentUser(p1);
      closeModal("password-modal");
      if (outcome?.alreadyLinked) {
        showToast("Password is already set on this account.");
      } else {
        showToast("Password linked! You can now sign in with Email & Password or Google.");
      }
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });
}

/* ── Protected Workspace ────────────────────────────────────────────────── */

function buildContext() {
  return {
    history: state.history,
    user: getCurrentUser(),
    navigate,
    autoSave: async (type, inputs, result) => {
      const saved = await saveHistoryEntry(type, inputs, result);
      if (saved) {
        await syncHistory();
      }
    },
    removeHistory: async (id) => {
      await deleteHistoryEntry(id);
      await syncHistory();
      showToast("Record deleted.");
      if (state.route === "history") renderRoute("history");
    },
    clearAllHistory: async () => {
      await clearHistory();
      await syncHistory();
      showToast("History cleared.");
      if (state.route === "history") renderRoute("history");
    },
    loadFromHistory: (entry) => {
      const map = {
        buffer: "buffer",
        conversion: "converter",
        media: "media",
        growth: "growth",
      };
      const target = map[entry.calculation_type] || "overview";
      showToast(`Loaded ${entry.calculation_type} values.`);
      navigate(target, entry.inputs);
    },
  };
}

function renderRoute(route, presetInputs = null) {
  if (!getCurrentUser()) return;
  const safeRoute = ROUTE_META[route] ? route : "overview";
  state.route = safeRoute;

  destroyGrowthChart();

  document.querySelectorAll("#nav .nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === safeRoute);
  });
  topbarTitle.textContent = ROUTE_META[safeRoute].title;

  mainEl.classList.remove("view-enter");
  void mainEl.offsetWidth;
  mainEl.classList.add("view-enter");

  ROUTE_META[safeRoute].render(mainEl, buildContext(), presetInputs);
  window.scrollTo({ top: 0, behavior: "auto" });
  closeSidebar();
}

function navigate(route, presetInputs = null) {
  if (!getCurrentUser()) return;
  const safeRoute = ROUTE_META[route] ? route : "overview";
  const targetHash = `#${safeRoute}`;
  if (window.location.hash !== targetHash) {
    window.history.pushState(null, "", targetHash);
  }
  renderRoute(safeRoute, presetInputs);
}

function showAuthGate() {
  state.workspaceActive = false;
  state.history = [];
  updateBadge();
  destroyGrowthChart();
  mainEl.innerHTML = "";
  bootLoader.classList.add("hidden");
  appShell.classList.add("hidden");
  authScreen.classList.remove("hidden");
  renderAuthScreen();
}

async function showWorkspace(user) {
  bootLoader.classList.add("hidden");
  authScreen.classList.add("hidden");
  appShell.classList.remove("hidden");
  updateAccountCard(user);

  if (!state.workspaceActive) {
    state.workspaceActive = true;
    await syncHistory();
    const initialRoute = window.location.hash.replace(/^#/, "") || "overview";
    renderRoute(initialRoute);
  }
}

/* ── Boot ───────────────────────────────────────────────────────────────── */

async function boot() {
  document.querySelectorAll("#nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });
  document.getElementById("menu-btn").addEventListener("click", openSidebar);
  document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
  backdrop.addEventListener("click", closeSidebar);

  document.getElementById("set-password-btn").addEventListener("click", () => {
    const user = getCurrentUser();
    if (user?.hasPassword) {
      updateAccountCard(user);
      showToast("Password is already set on this account.");
      return;
    }
    openSetPasswordModal();
  });
  document.getElementById("signout-btn").addEventListener("click", async () => {
    await signOutUser();
    state.authMode = "signin";
    state.authNotice = "";
    showToast("Signed out.");
  });

  document.querySelectorAll("[data-close-modal]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.closeModal));
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal("password-modal");
      closeSidebar();
    }
  });

  window.addEventListener("hashchange", () => {
    if (!getCurrentUser()) return;
    const route = window.location.hash.replace(/^#/, "") || "overview";
    renderRoute(route);
  });

  onHistoryChange((rows) => {
    if (!getCurrentUser()) return;
    state.history = rows;
    updateBadge();
    if (state.route === "overview" || state.route === "history") {
      renderRoute(state.route);
    }
  });

  onAuthChange((user) => {
    if (user) {
      showWorkspace(user);
    } else {
      showAuthGate();
    }
  });

  preloadConversionOptions();
  try {
    await initAuth();
  } catch {
    showAuthGate();
  }
}

boot().catch(() => {
  showAuthGate();
});
