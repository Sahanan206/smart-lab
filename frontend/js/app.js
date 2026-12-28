/**
 * SmartLab Pro — Application router, authentication, and automatic history sync.
 */

import { preloadConversionOptions } from "./api.js";
import {
  clearHistory,
  deleteHistoryEntry,
  getCurrentUser,
  initAuth,
  isAuthConfigured,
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
};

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

async function syncHistory() {
  state.history = await listHistory();
  if (historyBadge) {
    historyBadge.textContent = String(state.history.length);
  }
}

function updateAuthUI() {
  const user = getCurrentUser();
  const configured = isAuthConfigured();
  const sideBtn = document.getElementById("auth-sidebar-btn");
  const headBtn = document.getElementById("header-auth-btn");
  const chip = document.getElementById("user-chip");
  const avatar = document.getElementById("user-avatar");
  const email = document.getElementById("user-email");

  if (!configured) {
    sideBtn.classList.add("hidden");
    headBtn.classList.add("hidden");
    chip.classList.add("hidden");
    return;
  }

  if (user) {
    sideBtn.classList.add("hidden");
    headBtn.classList.add("hidden");
    chip.classList.remove("hidden");
    const label = user.displayName || user.email || "Account";
    email.textContent = user.email || label;
    avatar.textContent = label[0].toUpperCase();
  } else {
    chip.classList.add("hidden");
    sideBtn.classList.remove("hidden");
    headBtn.classList.remove("hidden");
  }
}

function buildContext() {
  return {
    history: state.history,
    user: getCurrentUser(),
    authEnabled: isAuthConfigured(),
    openSignIn,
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
  const safeRoute = ROUTE_META[route] ? route : "overview";
  const targetHash = `#${safeRoute}`;
  if (window.location.hash !== targetHash) {
    window.history.pushState(null, "", targetHash);
  }
  renderRoute(safeRoute, presetInputs);
}

/* ── Sign In Modal ──────────────────────────────────────────────────────── */

function renderAuthModal() {
  const title = document.getElementById("auth-title");
  const body = document.getElementById("auth-modal-body");
  const mode = state.authMode;

  title.textContent = {
    signin: "Sign in",
    signup: "Create account",
    reset: "Reset password",
  }[mode];

  body.innerHTML = `
    <p style="font-size:12.5px;color:var(--muted);margin:0 0 14px;line-height:1.5;">
      Your calculations are encrypted and kept private to your account.
    </p>
    <div id="auth-msg"></div>
    ${
      mode !== "reset"
        ? `<button type="button" class="btn btn-google" id="a-google">
             <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
               <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.83z"/>
               <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z"/>
               <path fill="#FBBC05" d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.27a12 12 0 0 0 0 10.8l4.01-3.1z"/>
               <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z"/>
             </svg>
             <span>Continue with Google</span>
           </button>
           <div class="auth-divider">or</div>`
        : ""
    }
    <form id="auth-form">
      ${
        mode === "signup"
          ? `<div class="field"><label for="a-name">Full name</label><input id="a-name" type="text" placeholder="Your name" required /></div>`
          : ""
      }
      <div class="field"><label for="a-email">Email address</label><input id="a-email" type="email" placeholder="name@example.com" required /></div>
      ${
        mode !== "reset"
          ? `<div class="field"><label for="a-pass">Password</label><input id="a-pass" type="password" placeholder="At least 6 characters" minlength="6" required /></div>`
          : ""
      }
      ${
        mode === "signup"
          ? `<div class="field"><label for="a-confirm">Confirm password</label><input id="a-confirm" type="password" minlength="6" required /></div>`
          : ""
      }
      <button type="submit" class="btn btn-full" id="a-submit">
        ${{ signin: "Sign in", signup: "Create account", reset: "Send reset link" }[mode]}
      </button>
    </form>
    <div class="action-row" style="justify-content:space-between;margin-top:14px;">
      ${
        mode === "signin"
          ? `<button type="button" class="btn-link" data-mode="signup">Create account</button>
             <button type="button" class="btn-link" data-mode="reset">Forgot password?</button>`
          : `<button type="button" class="btn-link" data-mode="signin">← Back to sign in</button>`
      }
    </div>
  `;

  body.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.authMode = btn.dataset.mode;
      renderAuthModal();
    });
  });

  body.querySelector("#a-google")?.addEventListener("click", async () => {
    const msg = body.querySelector("#auth-msg");
    const gBtn = body.querySelector("#a-google");
    msg.innerHTML = "";
    gBtn.disabled = true;
    try {
      await signInWithGoogle();
      closeModal("auth-modal");
      showToast("Signed in successfully.");
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin-top:0;">${escapeHtml(err.message)}</div>`;
    } finally {
      gBtn.disabled = false;
    }
  });

  body.querySelector("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = body.querySelector("#auth-msg");
    const submit = body.querySelector("#a-submit");
    msg.innerHTML = "";
    submit.disabled = true;

    try {
      const email = body.querySelector("#a-email").value.trim();
      if (mode === "signin") {
        await signInWithEmail(email, body.querySelector("#a-pass").value);
        closeModal("auth-modal");
        showToast("Signed in successfully.");
      } else if (mode === "signup") {
        const pass = body.querySelector("#a-pass").value;
        const confirm = body.querySelector("#a-confirm").value;
        if (pass !== confirm) throw new Error("Passwords do not match.");
        await signUpWithEmail(email, pass, body.querySelector("#a-name").value);
        closeModal("auth-modal");
        showToast("Account created and signed in.");
      } else {
        await sendPasswordReset(email);
        msg.innerHTML = `<div class="callout" style="margin-top:0;">Password reset link sent to ${escapeHtml(email)}.</div>`;
      }
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin-top:0;">${escapeHtml(err.message)}</div>`;
    } finally {
      submit.disabled = false;
    }
  });
}

function openSignIn() {
  if (!isAuthConfigured()) return;
  state.authMode = "signin";
  renderAuthModal();
  openModal("auth-modal");
}

/* ── Boot ───────────────────────────────────────────────────────────────── */

async function boot() {
  document.querySelectorAll("#nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });
  document.getElementById("menu-btn").addEventListener("click", openSidebar);
  document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
  backdrop.addEventListener("click", closeSidebar);

  document.getElementById("auth-sidebar-btn").addEventListener("click", openSignIn);
  document.getElementById("header-auth-btn").addEventListener("click", openSignIn);
  document.getElementById("signout-btn").addEventListener("click", async () => {
    await signOutUser();
    showToast("Signed out.");
  });

  document.querySelectorAll("[data-close-modal]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.closeModal));
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal("auth-modal");
      closeSidebar();
    }
  });

  window.addEventListener("hashchange", () => {
    const route = window.location.hash.replace(/^#/, "") || "overview";
    renderRoute(route);
  });

  onHistoryChange((rows) => {
    state.history = rows;
    if (historyBadge) {
      historyBadge.textContent = String(rows.length);
    }
    if (state.route === "overview" || state.route === "history") {
      renderRoute(state.route);
    }
  });

  onAuthChange(async () => {
    updateAuthUI();
    await syncHistory();
    if (state.route === "overview" || state.route === "history") {
      renderRoute(state.route);
    }
  });

  updateAuthUI();
  await syncHistory();
  const initialRoute = window.location.hash.replace(/^#/, "") || "overview";
  renderRoute(initialRoute);

  preloadConversionOptions();
  initAuth();
}

boot();
