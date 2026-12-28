/**
 * Dynamic SmartLab API client.
 *
 * When a FastAPI backend URL is configured and healthy, calculations execute
 * against the live REST API (/api/v1/...). If not configured or temporarily
 * unreachable, SmartLab falls back cleanly to its validated local JS engine.
 */

import {
  CONVERSIONS,
  calculateBuffer,
  calculateMedia,
  convertUnits,
  simulateGrowth,
} from "./calculations.js";

const CONFIG_STORAGE_KEY = "smartlab.config.v1";

export function loadConfig() {
  const defaults = window.SMARTLAB_CONFIG || {};
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY) || "{}") || {};
  } catch {
    saved = {};
  }
  return {
    apiBaseUrl: ((saved.apiBaseUrl || "").trim() || defaults.API_BASE_URL || "").trim().replace(/\/+$/, ""),
    supabaseUrl: ((saved.supabaseUrl || "").trim() || defaults.SUPABASE_URL || "").trim().replace(/\/+$/, ""),
    supabaseAnonKey: ((saved.supabaseAnonKey || "").trim() || defaults.SUPABASE_ANON_KEY || "").trim(),
  };
}

export function saveConfig(next) {
  const cleaned = {
    apiBaseUrl: (next.apiBaseUrl || "").trim().replace(/\/+$/, ""),
    supabaseUrl: (next.supabaseUrl || "").trim().replace(/\/+$/, ""),
    supabaseAnonKey: (next.supabaseAnonKey || "").trim(),
  };
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cleaned));
  return cleaned;
}

export function clearConfigOverrides() {
  localStorage.removeItem(CONFIG_STORAGE_KEY);
  return loadConfig();
}

const listeners = new Set();

export const apiState = {
  mode: "local", // "api" | "local" | "offline"
  url: "",
  latencyMs: null,
  version: null,
  lastError: "",
  conversionOptions: CONVERSIONS,
};

export function onApiStatusChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function emitStatus() {
  for (const cb of listeners) {
    try {
      cb({ ...apiState });
    } catch {
      // ignore listener errors
    }
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function testApiUrl(baseUrl) {
  const clean = (baseUrl || "").trim().replace(/\/+$/, "");
  if (!clean) {
    return { ok: false, error: "Enter a backend URL first." };
  }
  const start = performance.now();
  try {
    const res = await fetchWithTimeout(`${clean}/health`, { method: "GET" }, 15000);
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    const latencyMs = Math.round(performance.now() - start);
    return { ok: data?.status === "ok", data, latencyMs };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === "AbortError" ? "Connection timed out (server may be waking up)" : "Unreachable (check URL or CORS)",
    };
  }
}

export async function refreshApiHealth() {
  const { apiBaseUrl } = loadConfig();
  apiState.url = apiBaseUrl;

  if (!apiBaseUrl) {
    apiState.mode = "local";
    apiState.latencyMs = null;
    apiState.version = null;
    apiState.lastError = "";
    apiState.conversionOptions = CONVERSIONS;
    emitStatus();
    return { ...apiState };
  }

  const check = await testApiUrl(apiBaseUrl);
  if (check.ok) {
    apiState.mode = "api";
    apiState.latencyMs = check.latencyMs;
    apiState.version = check.data?.version || "1.0.0";
    apiState.lastError = "";
    try {
      const optRes = await fetchWithTimeout(`${apiBaseUrl}/api/v1/conversions/options`, {}, 8000);
      if (optRes.ok) {
        apiState.conversionOptions = await optRes.json();
      }
    } catch {
      apiState.conversionOptions = CONVERSIONS;
    }
  } else {
    apiState.mode = "offline";
    apiState.latencyMs = null;
    apiState.version = null;
    apiState.lastError = check.error || "API unavailable";
    apiState.conversionOptions = CONVERSIONS;
  }
  emitStatus();
  return { ...apiState };
}

function runLocal(route, payload) {
  switch (route) {
    case "calculations/buffer":
      return calculateBuffer(payload);
    case "conversions":
      return convertUnits(payload, apiState.conversionOptions || CONVERSIONS);
    case "calculations/media":
      return calculateMedia(payload);
    case "calculations/growth":
      return simulateGrowth(payload);
    default:
      throw new Error(`Unsupported calculation route: ${route}`);
  }
}

/**
 * Executes a calculation via FastAPI when configured and reachable,
 * otherwise runs the validated local JS engine transparently.
 * Returns { data, engine: "api" | "local", fallbackReason?: string }.
 */
export async function runCalculation(route, payload) {
  const { apiBaseUrl } = loadConfig();

  if (apiBaseUrl && apiState.mode !== "offline") {
    try {
      const res = await fetchWithTimeout(
        `${apiBaseUrl}/api/v1/${route}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        8000,
      );
      if (res.ok) {
        const data = await res.json();
        if (apiState.mode !== "api") {
          apiState.mode = "api";
          apiState.lastError = "";
          emitStatus();
        }
        return { data, engine: "api" };
      }
      if (res.status === 422) {
        const body = await res.json().catch(() => ({}));
        const detail = typeof body.detail === "string" ? body.detail : "Invalid input values.";
        throw new Error(detail);
      }
      throw new Error(`API returned HTTP ${res.status}`);
    } catch (err) {
      // Surface validation errors directly; otherwise fall back locally.
      if (err instanceof Error && err.name !== "AbortError" && err.name !== "TypeError" && !err.message.startsWith("API returned")) {
        throw err;
      }
      apiState.mode = "offline";
      apiState.lastError = err?.message || "Connection lost";
      emitStatus();
      return {
        data: runLocal(route, payload),
        engine: "local",
        fallbackReason: "Backend unreachable — calculated locally.",
      };
    }
  }

  return { data: runLocal(route, payload), engine: "local" };
}
