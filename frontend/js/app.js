/**
 * SmartLab Pro — Main SPA controller
 * Hash routing (#overview, #buffer, #converter, #media, #growth, #history)
 * works cleanly on GitHub Pages without server-side rewrites.
 */

import {
  clearConfigOverrides,
  loadConfig,
  onApiStatusChange,
  refreshApiHealth,
  saveConfig,
  testApiUrl,
} from "./api.js";
import {
  clearLocalHistory,
  deleteHistoryEntry,
  getCurrentUser,
  getRecoveryState,
  initAuth,
  isSupabaseConfigured,
  listHistory,
  onAuthChange,
  resetPassword,
  saveHistoryEntry,
  signIn,
  signOut,
  signUp,
  updatePassword,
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
  historySource: "local",
  authMode: "signin", // "signin" | "signup" | "reset" | "update"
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
  const { rows, source } = await listHistory();
  state.history = rows;
  state.historySource = source;
  if (historyBadge) {
    historyBadge.textContent = String(rows.length);
  }
}

function updateEngineUI(status) {
  const dot = document.getElementById("engine-dot");
  const label = document.getElementById("engine-label");
  const sub = document.getElementById("engine-sub");
  const pill = document.getElementById("header-engine-pill");
  const pillText = document.getElementById("header-engine-text");

  dot.classList.remove("api", "local", "offline");
  pill.classList.remove("pill-api", "pill-local", "pill-offline");

  if (status.mode === "api") {
    dot.classList.add("api");
    pill.classList.add("pill-api");
    label.textContent = "API Connected";
    pillText.textContent = `API Live${status.latencyMs != null ? ` · ${status.latencyMs}ms` : ""}`;
    sub.textContent = status.url;
  } else if (status.mode === "offline") {
    dot.classList.add("offline");
    pill.classList.add("pill-offline");
    label.textContent = "Local Fallback";
    pillText.textContent = "Local Fallback";
    sub.textContent = status.lastError || "Backend unreachable";
  } else {
    dot.classList.add("local");
    pill.classList.add("pill-local");
    label.textContent = "Local Engine";
    pillText.textContent = "Local Engine";
    sub.textContent = "Tap to connect API";
  }
}

function updateAuthUI() {
  const user = getCurrentUser();
  const btn = document.getElementById("auth-sidebar-btn");
  const chip = document.getElementById("user-chip");
  const avatar = document.getElementById("user-avatar");
  const email = document.getElementById("user-email");

  if (user) {
    btn.classList.add("hidden");
    chip.classList.remove("hidden");
    const addr = user.email || "Signed in";
    email.textContent = addr;
    avatar.textContent = addr[0].toUpperCase();
  } else {
    chip.classList.add("hidden");
    btn.classList.remove("hidden");
    btn.textContent = isSupabaseConfigured() ? "Sign in for Cloud Sync" : "Cloud Sync (Optional)";
  }
}

function buildContext() {
  return {
    history: state.history,
    historySource: state.historySource,
    navigate,
    openSettings,
    saveToHistory: async (type, inputs, result) => {
      try {
        const { source } = await saveHistoryEntry(type, inputs, result);
        await syncHistory();
        showToast(
          source === "supabase"
            ? "Saved to your Supabase cloud history."
            : "Saved to browser history.",
        );
      } catch (err) {
        showToast(err.message || "Could not save calculation.", "error");
      }
    },
    removeHistory: async (id, source) => {
      try {
        await deleteHistoryEntry(id, source);
        await syncHistory();
        showToast("History record deleted.");
        if (state.route === "history") renderRoute("history");
      } catch (err) {
        showToast(err.message || "Could not delete record.", "error");
      }
    },
    clearAllLocalHistory: async () => {
      await clearLocalHistory();
      await syncHistory();
      showToast("Local history cleared.");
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
      showToast(`Loaded saved ${entry.calculation_type} parameters.`);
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
  // Trigger reflow so the transition replays cleanly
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

/* ── Settings Modal ─────────────────────────────────────────────────────── */

function openSettings() {
  const cfg = loadConfig();
  document.getElementById("cfg-api-url").value = cfg.apiBaseUrl;
  document.getElementById("cfg-supa-url").value = cfg.supabaseUrl;
  document.getElementById("cfg-supa-key").value = cfg.supabaseAnonKey;
  const testRes = document.getElementById("api-test-result");
  testRes.textContent = "";
  testRes.className = "test-result";
  openModal("settings-modal");
}

function wireSettingsModal() {
  document.getElementById("open-settings-btn").addEventListener("click", openSettings);
  document.getElementById("header-settings-btn").addEventListener("click", openSettings);
  document.getElementById("header-engine-pill").addEventListener("click", openSettings);

  document.getElementById("test-api-btn").addEventListener("click", async () => {
    const url = document.getElementById("cfg-api-url").value;
    const out = document.getElementById("api-test-result");
    out.className = "test-result";
    out.textContent = "Testing…";
    const res = await testApiUrl(url);
    if (res.ok) {
      out.className = "test-result ok";
      out.textContent = `Connected (${res.latencyMs} ms · v${res.data?.version || "1.0"})`;
    } else {
      out.className = "test-result err";
      out.textContent = res.error || "Failed";
    }
  });

  document.getElementById("save-cfg-btn").addEventListener("click", async () => {
    saveConfig({
      apiBaseUrl: document.getElementById("cfg-api-url").value,
      supabaseUrl: document.getElementById("cfg-supa-url").value,
      supabaseAnonKey: document.getElementById("cfg-supa-key").value,
    });
    closeModal("settings-modal");
    await refreshApiHealth();
    await initAuth();
    await syncHistory();
    renderRoute(state.route);
    showToast("Settings saved and connections refreshed.");
  });

  document.getElementById("reset-cfg-btn").addEventListener("click", async () => {
    clearConfigOverrides();
    closeModal("settings-modal");
    await refreshApiHealth();
    await initAuth();
    await syncHistory();
    renderRoute(state.route);
    showToast("Reset to default configuration.");
  });
}

/* ── Auth Modal ─────────────────────────────────────────────────────────── */

function renderAuthModalBody() {
  const title = document.getElementById("auth-title");
  const body = document.getElementById("auth-modal-body");
  const configured = isSupabaseConfigured();

  if (!configured) {
    title.textContent = "Optional Cloud Sync";
    body.innerHTML = `
      <div class="callout" style="margin-top:0;">
        SmartLab works completely without an account — your history is already saved dynamically in this browser.
      </div>
      <p style="font-size:13.5px;color:var(--muted);line-height:1.6;">
        To enable account sign-in and cross-device Supabase history sync, open <strong>Settings</strong> and enter your Supabase Project URL and Anon Key.
      </p>
      <div class="action-row" style="margin-top:16px;">
        <button type="button" class="btn btn-full" id="auth-goto-settings">Open Settings</button>
      </div>
    `;
    body.querySelector("#auth-goto-settings").addEventListener("click", () => {
      closeModal("auth-modal");
      openSettings();
    });
    return;
  }

  const mode = getRecoveryState() ? "update" : state.authMode;
  const titles = {
    signin: "Welcome back.",
    signup: "Create your account.",
    reset: "Reset your password.",
    update: "Set a new password.",
  };
  title.textContent = titles[mode] || "SmartLab Cloud Sync";

  body.innerHTML = `
    <div id="auth-msg"></div>
    <form id="auth-form">
      ${
        mode === "signup"
          ? `<div class="field"><label for="a-name">Full name</label><input id="a-name" type="text" placeholder="Your name" required /></div>`
          : ""
      }
      ${
        mode !== "update"
          ? `<div class="field"><label for="a-email">Email address</label><input id="a-email" type="email" placeholder="name@example.com" required /></div>`
          : ""
      }
      ${
        mode !== "reset"
          ? `<div class="field"><label for="a-pass">${mode === "update" ? "New password" : "Password"}</label><input id="a-pass" type="password" placeholder="At least 8 characters" minlength="8" required /></div>`
          : ""
      }
      ${
        mode === "signup" || mode === "update"
          ? `<div class="field"><label for="a-confirm">Confirm password</label><input id="a-confirm" type="password" minlength="8" required /></div>`
          : ""
      }
      <button type="submit" class="btn btn-full" id="a-submit">
        ${{ signin: "Sign in", signup: "Create account", reset: "Send reset link", update: "Update password" }[mode]}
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
      renderAuthModalBody();
    });
  });

  body.querySelector("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = body.querySelector("#auth-msg");
    const submit = body.querySelector("#a-submit");
    msg.innerHTML = "";
    submit.disabled = true;

    try {
      if (mode === "update") {
        const pass = body.querySelector("#a-pass").value;
        const confirm = body.querySelector("#a-confirm").value;
        if (pass !== confirm) throw new Error("Passwords do not match.");
        await updatePassword(pass);
        state.authMode = "signin";
        showToast("Password updated. Please sign in.");
        renderAuthModalBody();
        return;
      }

      const email = body.querySelector("#a-email").value.trim();
      if (mode === "signin") {
        const pass = body.querySelector("#a-pass").value;
        await signIn(email, pass);
        closeModal("auth-modal");
        await syncHistory();
        renderRoute(state.route);
        showToast("Signed in to Supabase Cloud Sync.");
      } else if (mode === "signup") {
        const name = body.querySelector("#a-name").value;
        const pass = body.querySelector("#a-pass").value;
        const confirm = body.querySelector("#a-confirm").value;
        if (pass !== confirm) throw new Error("Passwords do not match.");
        const res = await signUp(email, pass, name);
        if (res.session) {
          closeModal("auth-modal");
          await syncHistory();
          renderRoute(state.route);
          showToast("Account created and signed in.");
        } else {
          msg.innerHTML = `<div class="callout" style="margin-top:0;">Account created. Check your email or sign in once confirmed.</div>`;
        }
      } else if (mode === "reset") {
        await resetPassword(email);
        msg.innerHTML = `<div class="callout" style="margin-top:0;">If an account exists for ${escapeHtml(email)}, a reset link has been sent.</div>`;
      }
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin-top:0;">${escapeHtml(err.message)}</div>`;
    } finally {
      submit.disabled = false;
    }
  });
}

function wireAuthModal() {
  document.getElementById("auth-sidebar-btn").addEventListener("click", () => {
    state.authMode = "signin";
    renderAuthModalBody();
    openModal("auth-modal");
  });

  document.getElementById("signout-btn").addEventListener("click", async () => {
    await signOut();
    await syncHistory();
    renderRoute(state.route);
    showToast("Signed out.");
  });
}

/* ── Boot ───────────────────────────────────────────────────────────────── */

async function boot() {
  // Sidebar navigation
  document.querySelectorAll("#nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });
  document.getElementById("menu-btn").addEventListener("click", openSidebar);
  document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
  backdrop.addEventListener("click", closeSidebar);

  // Close modal handlers
  document.querySelectorAll("[data-close-modal]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.closeModal));
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal("settings-modal");
      closeModal("auth-modal");
      closeSidebar();
    }
  });

  wireSettingsModal();
  wireAuthModal();

  onApiStatusChange((status) => {
    updateEngineUI(status);
  });

  onAuthChange(async ({ isRecoverySession }) => {
    updateAuthUI();
    await syncHistory();
    if (isRecoverySession) {
      state.authMode = "update";
      renderAuthModalBody();
      openModal("auth-modal");
    }
  });

  window.addEventListener("hashchange", () => {
    const route = window.location.hash.replace(/^#/, "") || "overview";
    renderRoute(route);
  });

  await syncHistory();
  const initialRoute = window.location.hash.replace(/^#/, "") || "overview";
  renderRoute(initialRoute);

  // Check backend health & Supabase session in background so UI paints instantly.
  refreshApiHealth().then(() => {
    if (state.route === "overview") renderRoute("overview");
  });
  initAuth().then(async () => {
    await syncHistory();
    updateAuthUI();
    if (state.route === "overview" || state.route === "history") {
      renderRoute(state.route);
    }
  });
}

boot();
