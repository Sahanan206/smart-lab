/**
 * SmartLab Pro — Auth-gated SPA router, custom password-reset/verify flow,
 * progressive anti-spam cooldown timers, and live encrypted history sync.
 */

import { preloadConversionOptions } from "./api.js";
import {
  applyRecoveryCode,
  applyVerificationCode,
  clearHistory,
  confirmResetPassword,
  deleteHistoryEntry,
  getCurrentUser,
  initAuth,
  linkPasswordToCurrentUser,
  listHistory,
  onAuthError,
  onAuthChange,
  onHistoryChange,
  onVaultUnlockRequired,
  saveHistoryEntry,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  submitVaultCredential,
  verifyResetCode,
} from "./auth.js";
import { destroyGrowthChart } from "./charts.js";
import { renderBuffer } from "./modules/buffer.js";
import { renderConverter } from "./modules/converter.js";
import { renderGrowth } from "./modules/growth.js";
import { renderHistory } from "./modules/history.js";
import { renderMedia } from "./modules/media.js";
import { renderOverview } from "./modules/overview.js";
import {
  bindPasswordMeter,
  formatCountdown,
  getCooldownState,
  renderPasswordMeterHtml,
} from "./security.js";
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
  actionFlow: null, // { mode, oobCode }
  vaultRequest: null,
};

let cooldownTimerId = null;

const bootLoader = document.getElementById("boot-loader");
const authScreen = document.getElementById("auth-screen");
const authCardBody = document.getElementById("auth-card-body");
const appShell = document.getElementById("app-shell");
const mainEl = document.getElementById("app-main");
const topbarTitle = document.getElementById("topbar-title");
const sidebar = document.getElementById("sidebar");
const backdrop = document.getElementById("sidebar-backdrop");
const historyBadge = document.getElementById("history-count-badge");

function stopCooldownTimer() {
  if (cooldownTimerId) {
    clearInterval(cooldownTimerId);
    cooldownTimerId = null;
  }
}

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

function wireMatchIndicator(passInput, confirmInput, msgEl) {
  if (!passInput || !confirmInput || !msgEl) return;
  const update = () => {
    if (!confirmInput.value) {
      msgEl.textContent = "";
      msgEl.className = "pw-match hidden";
      return;
    }
    const ok = passInput.value === confirmInput.value;
    msgEl.className = `pw-match ${ok ? "ok" : "err"}`;
    msgEl.textContent = ok ? "✓ Passwords match" : "✕ Passwords do not match";
  };
  passInput.addEventListener("input", update);
  confirmInput.addEventListener("input", update);
}

function startCooldownUI({ action, boxEl, buttonEl, idleLabel, labelPrefix }) {
  stopCooldownTimer();
  const render = () => {
    const cd = getCooldownState(action);
    if (!cd.locked) {
      if (boxEl) {
        boxEl.classList.add("hidden");
        boxEl.innerHTML = "";
      }
      if (buttonEl) {
        buttonEl.disabled = false;
        buttonEl.textContent = idleLabel;
      }
      stopCooldownTimer();
      return false;
    }
    const pct = cd.totalMs > 0 ? Math.max(0, Math.min(100, (cd.remainingMs / cd.totalMs) * 100)) : 0;
    const text = formatCountdown(cd.remainingMs);
    if (boxEl) {
      boxEl.classList.remove("hidden");
      boxEl.innerHTML = `
        <div class="cooldown-row">
          <span>${escapeHtml(labelPrefix)}</span>
          <span class="cooldown-time">${text}</span>
        </div>
        <div class="cooldown-track">
          <div class="cooldown-fill" style="width:${pct.toFixed(1)}%"></div>
        </div>
      `;
    }
    if (buttonEl) {
      buttonEl.disabled = true;
      buttonEl.textContent = `Wait ${text}`;
    }
    return true;
  };

  if (render()) {
    cooldownTimerId = setInterval(render, 500);
  }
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

  if (user.hasPassword) {
    setPwBtn.classList.add("hidden");
  } else {
    setPwBtn.classList.remove("hidden");
  }
}

function stripActionParams() {
  try {
    const clean = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, document.title, clean);
  } catch {
    // ignore
  }
}

/* ── Custom In-App Firebase Action Screens (Reset / Verify / Recover) ───── */

async function renderActionScreen(flow) {
  stopCooldownTimer();
  bootLoader.classList.add("hidden");
  appShell.classList.add("hidden");
  authScreen.classList.remove("hidden");

  if (flow.mode === "resetPassword") {
    authCardBody.innerHTML = `
      <div class="action-hero info">🔐</div>
      <h2 class="auth-heading">Checking reset link…</h2>
      <p class="auth-sub">Please wait while we verify your one-time password reset link.</p>
    `;

    try {
      const email = await verifyResetCode(flow.oobCode);
      authCardBody.innerHTML = `
        <div class="action-hero">🔐</div>
        <h2 class="auth-heading">Set a new password</h2>
        <p class="auth-sub">Choose a strong, unique password for your account:</p>
        <div class="email-chip">✉ ${escapeHtml(email)}</div>

        <div id="reset-msg"></div>

        <form id="confirm-reset-form">
          <div class="field">
            <label for="rp-pass">New password</label>
            <div class="pw-wrap">
              <input id="rp-pass" type="password" placeholder="Create a strong password" autocomplete="new-password" required />
              <button type="button" class="pw-toggle" data-target="rp-pass" aria-label="Show password">Show</button>
            </div>
          </div>
          <div id="rp-meter-slot"></div>
          <div class="field">
            <label for="rp-confirm">Confirm new password</label>
            <div class="pw-wrap">
              <input id="rp-confirm" type="password" placeholder="Re-enter new password" autocomplete="new-password" required />
              <button type="button" class="pw-toggle" data-target="rp-confirm" aria-label="Show password">Show</button>
            </div>
          </div>
          <div id="rp-match" class="pw-match hidden"></div>
          <button type="submit" class="btn btn-full" id="rp-submit">Update password</button>
        </form>

        <div class="security-tip">
          <span aria-hidden="true">🛡️</span>
          <span>This one-time link expires automatically once used. Any active sessions will be signed out after the update.</span>
        </div>
      `;

      authCardBody.querySelector("#rp-meter-slot").innerHTML = renderPasswordMeterHtml("rp");
      const passInput = authCardBody.querySelector("#rp-pass");
      const confirmInput = authCardBody.querySelector("#rp-confirm");
      const checkStrength = bindPasswordMeter(passInput, "rp", authCardBody);
      wirePasswordToggles(authCardBody);
      wireMatchIndicator(passInput, confirmInput, authCardBody.querySelector("#rp-match"));

      authCardBody.querySelector("#confirm-reset-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const msg = authCardBody.querySelector("#reset-msg");
        const submit = authCardBody.querySelector("#rp-submit");
        msg.innerHTML = "";

        const strength = checkStrength();
        if (!strength.ok) {
          msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">Please meet all 5 password requirements below.</div>`;
          return;
        }
        if (passInput.value !== confirmInput.value) {
          msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">Passwords do not match.</div>`;
          return;
        }

        submit.disabled = true;
        submit.textContent = "Updating…";
        try {
          await confirmResetPassword(flow.oobCode, passInput.value);
          state.actionFlow = null;
          stripActionParams();
          authCardBody.innerHTML = `
            <div class="action-hero">✅</div>
            <h2 class="auth-heading">Password updated</h2>
            <p class="auth-sub">Your password for <strong>${escapeHtml(email)}</strong> has been changed securely. You can now sign in with your new password.</p>
            <button type="button" class="btn btn-full" id="rp-goto-signin">Go to Sign in</button>
          `;
      authCardBody.querySelector("#rp-goto-signin").addEventListener("click", async () => {
            state.authMode = "signin";
            state.authPrefill = { email, name: "" };
            state.authNotice = "";
            renderAuthScreen();
            await initAuth();
          });
        } catch (err) {
          msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">${escapeHtml(err.message)}</div>`;
          submit.disabled = false;
          submit.textContent = "Update password";
        }
      });
    } catch (err) {
      state.actionFlow = null;
      stripActionParams();
      authCardBody.innerHTML = `
        <div class="action-hero err">⚠️</div>
        <h2 class="auth-heading">Link expired or invalid</h2>
        <p class="auth-sub">${escapeHtml(err.message)}</p>
        <button type="button" class="btn btn-full" id="rp-request-new">Request a new reset link</button>
        <div class="action-row" style="justify-content:center;margin-top:12px;">
          <button type="button" class="btn-link" id="rp-back-signin">← Back to sign in</button>
        </div>
      `;
      authCardBody.querySelector("#rp-request-new").addEventListener("click", async () => {
        state.authMode = "reset";
        state.authNotice = "";
        renderAuthScreen();
        await initAuth();
      });
      authCardBody.querySelector("#rp-back-signin").addEventListener("click", async () => {
        state.authMode = "signin";
        state.authNotice = "";
        renderAuthScreen();
        await initAuth();
      });
    }
    return;
  }

  if (flow.mode === "verifyEmail") {
    authCardBody.innerHTML = `
      <div class="action-hero info">✉️</div>
      <h2 class="auth-heading">Verifying email…</h2>
      <p class="auth-sub">Confirming your email address.</p>
    `;
    try {
      await applyVerificationCode(flow.oobCode);
      state.actionFlow = null;
      stripActionParams();
      authCardBody.innerHTML = `
        <div class="action-hero">✅</div>
        <h2 class="auth-heading">Email verified</h2>
        <p class="auth-sub">Your email address is verified. Both Email &amp; Password and Google sign-in are now securely linked to your account.</p>
        <button type="button" class="btn btn-full" id="ve-continue">Continue to SmartLab</button>
      `;
      authCardBody.querySelector("#ve-continue").addEventListener("click", async () => {
        await initAuth();
        const user = getCurrentUser();
        if (user) {
          showWorkspace(user);
        } else {
          state.authMode = "signin";
          renderAuthScreen();
        }
      });
    } catch (err) {
      state.actionFlow = null;
      stripActionParams();
      authCardBody.innerHTML = `
        <div class="action-hero err">⚠️</div>
        <h2 class="auth-heading">Verification link expired</h2>
        <p class="auth-sub">${escapeHtml(err.message)}</p>
        <button type="button" class="btn btn-full" id="ve-signin">Back to sign in</button>
      `;
      authCardBody.querySelector("#ve-signin").addEventListener("click", async () => {
        state.authMode = "signin";
        renderAuthScreen();
        await initAuth();
      });
    }
    return;
  }

  if (flow.mode === "recoverEmail") {
    authCardBody.innerHTML = `
      <div class="action-hero info">🛡️</div>
      <h2 class="auth-heading">Restoring your email…</h2>
      <p class="auth-sub">Reverting the unauthorized email change.</p>
    `;
    try {
      const email = await applyRecoveryCode(flow.oobCode);
      state.actionFlow = null;
      stripActionParams();
      authCardBody.innerHTML = `
        <div class="action-hero">✅</div>
        <h2 class="auth-heading">Account recovered</h2>
        <p class="auth-sub">Your email${email ? ` (<strong>${escapeHtml(email)}</strong>)` : ""} has been restored and a password reset link was sent so you can secure your account.</p>
        <button type="button" class="btn btn-full" id="rec-signin">Go to Sign in</button>
      `;
      authCardBody.querySelector("#rec-signin").addEventListener("click", async () => {
        state.authMode = "signin";
        renderAuthScreen();
        await initAuth();
      });
    } catch (err) {
      state.actionFlow = null;
      stripActionParams();
      authCardBody.innerHTML = `
        <div class="action-hero err">⚠️</div>
        <h2 class="auth-heading">Recovery link expired</h2>
        <p class="auth-sub">${escapeHtml(err.message)}</p>
        <button type="button" class="btn btn-full" id="rec-signin">Go to Sign in</button>
      `;
      authCardBody.querySelector("#rec-signin").addEventListener("click", async () => {
        state.authMode = "signin";
        renderAuthScreen();
        await initAuth();
      });
    }
  }
}

/* ── Auth Gate Screen ───────────────────────────────────────────────────── */

function renderAuthScreen() {
  stopCooldownTimer();
  const mode = state.authMode;
  const titles = {
    signin: { h: "Welcome back", s: "Sign in to access your private SmartLab workspace." },
    signup: {
      h: "Create your account",
      s: "Register with a strong email & password first. You can also use Google sign-in anytime after.",
    },
    reset: {
      h: "Reset your password",
      s: "Enter your email address. If an account exists, we'll send a one-time reset link straight to your inbox.",
    },
  }[mode];

  const cooldownAction = mode === "signin" ? "signin" : mode === "signup" ? "signup" : "reset";
  const idleSubmitLabel = { signin: "Sign in", signup: "Create account", reset: "Send reset link" }[mode];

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

    <div id="cooldown-box" class="cooldown-box hidden"></div>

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
                 <input id="a-pass" type="password" placeholder="${mode === "signin" ? "Enter your password" : "Create a strong password"}" autocomplete="${mode === "signin" ? "current-password" : "new-password"}" required />
                 <button type="button" class="pw-toggle" data-target="a-pass" aria-label="Show password">Show</button>
               </div>
             </div>`
          : ""
      }
      ${
        mode === "signup"
          ? `<div id="su-meter-slot"></div>
             <div class="field">
               <label for="a-confirm">Confirm password</label>
               <div class="pw-wrap">
                 <input id="a-confirm" type="password" placeholder="Re-enter password" autocomplete="new-password" required />
                 <button type="button" class="pw-toggle" data-target="a-confirm" aria-label="Show password">Show</button>
               </div>
             </div>
             <div id="su-match" class="pw-match hidden"></div>`
          : ""
      }
      <button type="submit" class="btn btn-full" id="a-submit">${idleSubmitLabel}</button>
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
          ? `<div class="security-tip">
               <span aria-hidden="true">🛡️</span>
               <span>Only someone with access to your email inbox can open the one-time reset link. For strongest protection, keep 2-Step Verification turned on for your email account.</span>
             </div>
             <div class="action-row" style="justify-content:center;margin-top:14px;">
               <button type="button" class="btn-link" data-auth-mode="signin">← Back to sign in</button>
             </div>`
          : `<p class="auth-hint" style="margin-top:14px;">After creating your account, you can sign in with either Email &amp; Password or Google.</p>`
    }
  `;

  const submitBtn = authCardBody.querySelector("#a-submit");
  const cooldownBox = authCardBody.querySelector("#cooldown-box");
  const cooldownLabels = {
    signin: "Too many failed attempts. Please wait:",
    signup: "Please wait before creating another account:",
    reset: "Cooldown before requesting another reset link:",
  };
  startCooldownUI({
    action: cooldownAction,
    boxEl: cooldownBox,
    buttonEl: submitBtn,
    idleLabel: idleSubmitLabel,
    labelPrefix: cooldownLabels[cooldownAction],
  });

  wirePasswordToggles(authCardBody);

  let checkSignupStrength = null;
  if (mode === "signup") {
    const slot = authCardBody.querySelector("#su-meter-slot");
    if (slot) {
      slot.innerHTML = renderPasswordMeterHtml("su");
      const passInput = authCardBody.querySelector("#a-pass");
      const confirmInput = authCardBody.querySelector("#a-confirm");
      checkSignupStrength = bindPasswordMeter(passInput, "su", authCardBody);
      wireMatchIndicator(passInput, confirmInput, authCardBody.querySelector("#su-match"));
    }
  }

  authCardBody.querySelectorAll("[data-auth-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.authMode = btn.dataset.authMode;
      state.authNotice = "";
      renderAuthScreen();
    });
  });

  authCardBody.querySelector("#a-google")?.addEventListener("click", async () => {
    const gCd = getCooldownState("google");
    const msg = authCardBody.querySelector("#auth-msg");
    if (gCd.locked) {
      msg.innerHTML = `<div class="callout warn" style="margin:0 0 14px;">Please wait ${formatCountdown(gCd.remainingMs)} before trying Google sign-in again.</div>`;
      return;
    }
    const gBtn = authCardBody.querySelector("#a-google");
    msg.innerHTML = "";
    gBtn.disabled = true;
    try {
      const outcome = await signInWithGoogle();
      if (outcome?.blocked) {
        state.authMode = "signup";
        state.authPrefill = { email: outcome.email || "", name: outcome.displayName || "" };
        state.authNotice =
          "No account found for this email yet. Create your account with a strong password first — after that, you can sign in with Google anytime.";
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
    const cd = getCooldownState(cooldownAction);
    if (cd.locked) {
      startCooldownUI({
        action: cooldownAction,
        boxEl: cooldownBox,
        buttonEl: submitBtn,
        idleLabel: idleSubmitLabel,
        labelPrefix: cooldownLabels[cooldownAction],
      });
      return;
    }

    msg.innerHTML = "";
    submitBtn.disabled = true;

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
        if (checkSignupStrength && !checkSignupStrength().ok) {
          throw new Error("Please meet all 5 password requirements.");
        }
        if (pass !== confirm) throw new Error("Passwords do not match.");
        await signUpWithEmail(email, pass, name);
        state.authNotice = "";
        state.authPrefill = { email: "", name: "" };
        showToast("Account created! Please check your email to verify your address.");
      } else {
        await sendPasswordReset(email);
        msg.innerHTML = `<div class="callout" style="margin:0 0 14px;">If an account exists for <strong>${escapeHtml(email)}</strong>, we've sent a one-time reset link. Check your inbox (and spam folder).</div>`;
        startCooldownUI({
          action: "reset",
          boxEl: cooldownBox,
          buttonEl: submitBtn,
          idleLabel: idleSubmitLabel,
          labelPrefix: cooldownLabels.reset,
        });
      }
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">${escapeHtml(err.message)}</div>`;
      startCooldownUI({
        action: cooldownAction,
        boxEl: cooldownBox,
        buttonEl: submitBtn,
        idleLabel: idleSubmitLabel,
        labelPrefix: cooldownLabels[cooldownAction],
      });
    } finally {
      if (!getCooldownState(cooldownAction).locked) {
        submitBtn.disabled = false;
        submitBtn.textContent = idleSubmitLabel;
      }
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
      Add a strong password for <strong>${escapeHtml(user.email)}</strong> so you can sign in with either Email &amp; Password or Google.
    </p>
    <div id="pw-cooldown-box" class="cooldown-box hidden"></div>
    <div id="pw-msg"></div>
    <form id="pw-link-form">
      <div class="field">
        <label for="pw-new">New password</label>
        <div class="pw-wrap">
          <input id="pw-new" type="password" placeholder="Create a strong password" autocomplete="new-password" required />
          <button type="button" class="pw-toggle" data-target="pw-new" aria-label="Show password">Show</button>
        </div>
      </div>
      ${renderPasswordMeterHtml("mpw")}
      <div class="field">
        <label for="pw-confirm">Confirm password</label>
        <div class="pw-wrap">
          <input id="pw-confirm" type="password" placeholder="Re-enter password" autocomplete="new-password" required />
          <button type="button" class="pw-toggle" data-target="pw-confirm" aria-label="Show password">Show</button>
        </div>
      </div>
      <div id="mpw-match" class="pw-match hidden"></div>
      <button type="submit" class="btn btn-full" id="pw-submit">Save password</button>
    </form>
  `;

  const passInput = body.querySelector("#pw-new");
  const confirmInput = body.querySelector("#pw-confirm");
  const submitBtn = body.querySelector("#pw-submit");
  const cdBox = body.querySelector("#pw-cooldown-box");
  const checkStrength = bindPasswordMeter(passInput, "mpw", body);
  wirePasswordToggles(body);
  wireMatchIndicator(passInput, confirmInput, body.querySelector("#mpw-match"));
  startCooldownUI({
    action: "linkpw",
    boxEl: cdBox,
    buttonEl: submitBtn,
    idleLabel: "Save password",
    labelPrefix: "Please wait before trying again:",
  });

  openModal("password-modal");

  body.querySelector("#pw-link-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = body.querySelector("#pw-msg");
    if (getCooldownState("linkpw").locked) return;
    msg.innerHTML = "";
    submitBtn.disabled = true;
    try {
      if (!checkStrength().ok) throw new Error("Please meet all 5 password requirements.");
      if (passInput.value !== confirmInput.value) throw new Error("Passwords do not match.");
      const outcome = await linkPasswordToCurrentUser(passInput.value);
      closeModal("password-modal");
      if (outcome?.alreadyLinked) {
        showToast("Password is already set on this account.");
      } else {
        showToast("Password linked! You can now sign in with Email & Password or Google.");
      }
    } catch (err) {
      msg.innerHTML = `<div class="callout error" style="margin:0 0 14px;">${escapeHtml(err.message)}</div>`;
      startCooldownUI({
        action: "linkpw",
        boxEl: cdBox,
        buttonEl: submitBtn,
        idleLabel: "Save password",
        labelPrefix: "Please wait before trying again:",
      });
    } finally {
      if (!getCooldownState("linkpw").locked) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save password";
      }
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

function showVaultGate(info) {
  state.vaultRequest = info;
  state.workspaceActive = false;
  stopCooldownTimer();
  bootLoader.classList.add("hidden");
  appShell.classList.add("hidden");
  authScreen.classList.remove("hidden");
  mainEl.innerHTML = "";

  if (info.phase === "recovery") {
    authCardBody.innerHTML = `
      <h2 class="auth-heading">Save your recovery key</h2>
      <p class="auth-sub">This key can unlock your encrypted history if you forget the vault passphrase. It is shown only once and is not stored by SmartLab.</p>
      <div class="field">
        <label for="vault-recovery-key">Recovery key</label>
        <textarea id="vault-recovery-key" rows="3" readonly>${escapeHtml(info.recoveryKey)}</textarea>
      </div>
      <div class="security-tip">Store this recovery key somewhere private and separate from your password. Losing both it and your passphrase permanently locks your encrypted history.</div>
      <label class="auth-hint"><input id="vault-recovery-saved" type="checkbox" /> I saved the recovery key</label>
      <button type="button" class="btn btn-full" id="vault-recovery-continue" disabled>Continue to workspace</button>
      <button type="button" class="btn-link" id="vault-cancel">Sign out</button>
    `;
    const saved = authCardBody.querySelector("#vault-recovery-saved");
    const continueButton = authCardBody.querySelector("#vault-recovery-continue");
    saved.addEventListener("change", () => {
      continueButton.disabled = !saved.checked;
    });
    continueButton.addEventListener("click", async () => {
      try {
        await submitVaultCredential("", "confirm-recovery");
      } catch (err) {
        showVaultError(err.message);
      }
    });
  } else {
    const isSetup = info.phase === "setup";
    authCardBody.innerHTML = `
      <h2 class="auth-heading">${isSetup ? "Protect your encrypted history" : "Unlock your encrypted history"}</h2>
      <p class="auth-sub">${isSetup
        ? "Create a vault passphrase. It never leaves this browser and cannot be reset. Existing history will be migrated before the workspace opens."
        : `Enter the vault passphrase for ${escapeHtml(info.email)}. It is different from your sign-in password.`}</p>
      <div id="vault-message" aria-live="polite"></div>
      <form id="vault-form">
        <div class="field">
          <label for="vault-passphrase">${isSetup ? "New vault passphrase (12+ characters)" : "Vault passphrase"}</label>
          <input id="vault-passphrase" type="password" autocomplete="off" required />
        </div>
        ${isSetup ? `<div class="field">
          <label for="vault-passphrase-confirm">Confirm vault passphrase</label>
          <input id="vault-passphrase-confirm" type="password" autocomplete="off" required />
        </div>` : ""}
        <button type="submit" class="btn btn-full" id="vault-submit">${isSetup ? "Create encrypted vault" : "Unlock workspace"}</button>
      </form>
      ${!isSetup ? `<button type="button" class="btn-link" id="vault-use-recovery">Use recovery key instead</button>` : ""}
      <button type="button" class="btn-link" id="vault-cancel">Sign out</button>
    `;
    let credentialKind = "passphrase";
    const input = authCardBody.querySelector("#vault-passphrase");
    const form = authCardBody.querySelector("#vault-form");
    authCardBody.querySelector("#vault-use-recovery")?.addEventListener("click", () => {
      credentialKind = "recovery";
      authCardBody.querySelector("label[for='vault-passphrase']").textContent = "Recovery key";
      input.autocomplete = "off";
      input.value = "";
      input.focus();
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const passphrase = input.value;
      const confirmation = authCardBody.querySelector("#vault-passphrase-confirm")?.value;
      const submit = authCardBody.querySelector("#vault-submit");
      if (isSetup && passphrase !== confirmation) {
        showVaultError("The vault passphrases do not match.");
        return;
      }
      submit.disabled = true;
      try {
        await submitVaultCredential(passphrase, credentialKind);
      } catch (err) {
        showVaultError(err.message);
        submit.disabled = false;
      }
    });
  }

  authCardBody.querySelector("#vault-cancel").addEventListener("click", async () => {
    state.vaultRequest = null;
    await signOutUser();
    showAuthGate();
  });
}

function showVaultError(message) {
  const element = authCardBody.querySelector("#vault-message");
  if (element) {
    element.innerHTML = `<div class="callout error" style="margin:0 0 14px;">${escapeHtml(message)}</div>`;
  } else {
    showToast(message);
  }
}

function showAuthGate() {
  if (state.actionFlow) return;
  state.vaultRequest = null;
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
  if (state.actionFlow) return;
  state.vaultRequest = null;
  stopCooldownTimer();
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
    el.addEventListener("click", () => {
      stopCooldownTimer();
      closeModal(el.dataset.closeModal);
    });
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      stopCooldownTimer();
      closeModal("password-modal");
      closeSidebar();
    }
  });

  window.addEventListener("hashchange", () => {
    if (!getCurrentUser() || state.actionFlow) return;
    const route = window.location.hash.replace(/^#/, "") || "overview";
    renderRoute(route);
  });

  onHistoryChange((rows) => {
    if (!getCurrentUser() || state.actionFlow) return;
    state.history = rows;
    updateBadge();
    if (state.route === "overview" || state.route === "history") {
      renderRoute(state.route);
    }
  });

  onVaultUnlockRequired(showVaultGate);

  onAuthError((error) => {
    if (state.actionFlow) return;
    state.authNotice = error?.message || "Unable to unlock your encrypted workspace. Please try again.";
    showAuthGate();
  });

  onAuthChange((user) => {
    if (state.actionFlow) return;
    if (user) {
      showWorkspace(user);
    } else {
      showAuthGate();
    }
  });

  preloadConversionOptions();

  // Detect Firebase email action links (?mode=resetPassword|verifyEmail|recoverEmail&oobCode=...)
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode");
  const oobCode = params.get("oobCode");
  if (oobCode && (mode === "resetPassword" || mode === "verifyEmail" || mode === "recoverEmail")) {
    state.actionFlow = { mode, oobCode };
    await renderActionScreen(state.actionFlow);
    return;
  }

  try {
    await initAuth();
  } catch {
    showAuthGate();
  }
}

boot().catch(() => {
  showAuthGate();
});
