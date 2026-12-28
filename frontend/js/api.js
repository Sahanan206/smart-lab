/**
 * Calculation client with automatic fallback to local validated math,
 * 429 rate-limit backoff handling, and cold-start retry cooldown.
 */

import {
  CONVERSIONS,
  calculateBuffer,
  calculateMedia,
  convertUnits,
  simulateGrowth,
} from "./calculations.js";

const API_BASE_URL = String(window.SMARTLAB_CONFIG?.API_BASE_URL || "").trim().replace(/\/+$/, "");
const RETRY_COOLDOWN_MS = 60_000;

let conversionOptions = CONVERSIONS;
let retryAfter = 0;

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function getConversionOptions() {
  return conversionOptions;
}

export async function preloadConversionOptions() {
  if (!API_BASE_URL) return conversionOptions;
  try {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/conversions/options`, {}, 15000);
    if (res.ok) {
      conversionOptions = await res.json();
      retryAfter = 0;
    } else if (res.status === 429) {
      const waitSec = parseInt(res.headers.get("Retry-After") || "60", 10);
      retryAfter = Date.now() + Math.max(5, waitSec) * 1000;
    }
  } catch {
    conversionOptions = CONVERSIONS;
  }
  return conversionOptions;
}

function runLocal(route, payload) {
  switch (route) {
    case "calculations/buffer":
      return calculateBuffer(payload);
    case "conversions":
      return convertUnits(payload, conversionOptions || CONVERSIONS);
    case "calculations/media":
      return calculateMedia(payload);
    case "calculations/growth":
      return simulateGrowth(payload);
    default:
      throw new Error("Unsupported calculation.");
  }
}

export async function runCalculation(route, payload) {
  if (API_BASE_URL && Date.now() >= retryAfter) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/${route}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8" },
          body: JSON.stringify(payload),
        },
        10000,
      );
      if (res.ok) {
        retryAfter = 0;
        return await res.json();
      }
      if (res.status === 429) {
        const waitSec = parseInt(res.headers.get("Retry-After") || "60", 10);
        retryAfter = Date.now() + Math.max(5, waitSec) * 1000;
        return runLocal(route, payload);
      }
      if (res.status === 422) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.detail === "string" ? body.detail : "Invalid input values.");
      }
      throw new Error("Calculation request failed.");
    } catch (err) {
      if (
        err instanceof Error &&
        err.name !== "AbortError" &&
        err.name !== "TypeError" &&
        err.message !== "Calculation request failed."
      ) {
        throw err;
      }
      retryAfter = Date.now() + RETRY_COOLDOWN_MS;
      return runLocal(route, payload);
    }
  }
  return runLocal(route, payload);
}
