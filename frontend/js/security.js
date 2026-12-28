/**
 * Client-side security utilities:
 * 1. Strong password policy evaluation (for signup, reset, and password linking)
 * 2. Persistent progressive cooldown / lockout timer for auth actions
 */

const GUARD_KEY = "smartlab.auth.guard.v1";

const POLICIES = {
  signin: {
    windowMs: 10 * 60_000,
    freeAttempts: 5,
    cooldowns: [30_000, 60_000, 120_000, 300_000],
  },
  signup: {
    windowMs: 10 * 60_000,
    freeAttempts: 0,
    cooldowns: [15_000, 15_000, 60_000, 120_000],
  },
  reset: {
    windowMs: 15 * 60_000,
    freeAttempts: 0,
    cooldowns: [60_000, 120_000, 300_000, 900_000],
  },
  google: {
    windowMs: 60_000,
    freeAttempts: 0,
    cooldowns: [5_000, 10_000, 20_000, 60_000],
  },
  linkpw: {
    windowMs: 10 * 60_000,
    freeAttempts: 3,
    cooldowns: [30_000, 60_000, 120_000],
  },
};

function readStore() {
  try {
    if (typeof localStorage === "undefined") return {};
    const parsed = JSON.parse(localStorage.getItem(GUARD_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(GUARD_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

function getEntry(store, action, now) {
  const policy = POLICIES[action] || POLICIES.signin;
  const entry = store[action] || { attempts: 0, firstAt: now, lockedUntil: 0, totalMs: 0 };
  if (now - (entry.firstAt || 0) > policy.windowMs && now >= (entry.lockedUntil || 0)) {
    return { attempts: 0, firstAt: now, lockedUntil: 0, totalMs: 0 };
  }
  return entry;
}

export function getCooldownState(action, now = Date.now()) {
  const store = readStore();
  const entry = getEntry(store, action, now);
  const remainingMs = Math.max(0, (entry.lockedUntil || 0) - now);
  return {
    locked: remainingMs > 0,
    remainingMs,
    totalMs: remainingMs > 0 ? Math.max(entry.totalMs || remainingMs, remainingMs) : 0,
    attempts: entry.attempts || 0,
  };
}

export function recordAuthAttempt(action, now = Date.now()) {
  const policy = POLICIES[action] || POLICIES.signin;
  const store = readStore();
  const entry = getEntry(store, action, now);

  if (entry.attempts === 0) entry.firstAt = now;
  entry.attempts += 1;

  if (entry.attempts > policy.freeAttempts) {
    const stepIdx = Math.min(
      policy.cooldowns.length - 1,
      entry.attempts - policy.freeAttempts - 1,
    );
    const duration = policy.cooldowns[stepIdx];
    entry.lockedUntil = now + duration;
    entry.totalMs = duration;
  }

  store[action] = entry;
  writeStore(store);
  return getCooldownState(action, now);
}

export function clearAuthCooldown(action) {
  const store = readStore();
  if (store[action]) {
    delete store[action];
    writeStore(store);
  }
}

export function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function evaluatePassword(password) {
  const pw = String(password || "");
  const checks = [
    { id: "length", label: "At least 8 characters", passed: pw.length >= 8 },
    { id: "upper", label: "One uppercase letter (A–Z)", passed: /[A-Z]/.test(pw) },
    { id: "lower", label: "One lowercase letter (a–z)", passed: /[a-z]/.test(pw) },
    { id: "number", label: "One number (0–9)", passed: /[0-9]/.test(pw) },
    { id: "symbol", label: "One symbol (!@#$%…)", passed: /[^A-Za-z0-9\s]/.test(pw) },
  ];
  const score = checks.filter((c) => c.passed).length;
  const ok = score === checks.length;

  let label = "Too weak";
  let level = "weak";
  if (score === 5) {
    label = "Strong";
    level = "strong";
  } else if (score === 4) {
    label = "Almost there";
    level = "good";
  } else if (score === 3) {
    label = "Fair";
    level = "fair";
  }

  return { score, max: checks.length, label, level, ok, checks };
}

export function renderPasswordMeterHtml(prefix) {
  return `
    <div class="pw-meter" id="${prefix}-meter">
      <div class="pw-meter-bar">
        <span class="pw-seg"></span>
        <span class="pw-seg"></span>
        <span class="pw-seg"></span>
        <span class="pw-seg"></span>
        <span class="pw-seg"></span>
      </div>
      <div class="pw-meter-head">
        <span class="pw-meter-title">Password strength</span>
        <span class="pw-meter-label" id="${prefix}-meter-label">Enter a password</span>
      </div>
      <ul class="pw-checks" id="${prefix}-checks">
        <li data-check="length">At least 8 characters</li>
        <li data-check="upper">One uppercase letter (A–Z)</li>
        <li data-check="lower">One lowercase letter (a–z)</li>
        <li data-check="number">One number (0–9)</li>
        <li data-check="symbol">One symbol (!@#$%…)</li>
      </ul>
    </div>
  `;
}

export function bindPasswordMeter(inputEl, prefix, rootEl) {
  const meter = rootEl.querySelector(`#${prefix}-meter`);
  const label = rootEl.querySelector(`#${prefix}-meter-label`);
  const segs = meter ? Array.from(meter.querySelectorAll(".pw-seg")) : [];
  const checkItems = meter ? Array.from(meter.querySelectorAll("[data-check]")) : [];

  function update() {
    const val = inputEl.value;
    const res = evaluatePassword(val);
    if (!val) {
      meter?.setAttribute("data-level", "");
      if (label) label.textContent = "Enter a password";
      segs.forEach((s) => s.classList.remove("on"));
      checkItems.forEach((li) => li.classList.remove("met"));
      return res;
    }
    meter?.setAttribute("data-level", res.level);
    if (label) label.textContent = res.label;
    segs.forEach((s, idx) => s.classList.toggle("on", idx < res.score));
    for (const c of res.checks) {
      const li = checkItems.find((el) => el.dataset.check === c.id);
      if (li) li.classList.toggle("met", c.passed);
    }
    return res;
  }

  inputEl.addEventListener("input", update);
  update();
  return update;
}
