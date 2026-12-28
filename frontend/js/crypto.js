/**
 * Client-side AES-GCM-256 encryption using the browser's Web Crypto API.
 * Encrypts sensitive calculation inputs, results, notes, and profile fields
 * before storing them, with a unique random 96-bit IV per record.
 */

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();
const PBKDF2_ITERATIONS = 100_000;
const keyCache = new Map();

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const standardBase64 = String(b64).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(standardBase64.padEnd(Math.ceil(standardBase64.length / 4) * 4, "="));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSecret(byteLength = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function clearCryptoKeyCache() {
  keyCache.clear();
}

async function deriveKey(secret, saltText) {
  const cacheId = `${secret}|${saltText}`;
  if (keyCache.has(cacheId)) {
    return keyCache.get(cacheId);
  }

  const baseKey = await crypto.subtle.importKey(
    "raw",
    ENCODER.encode(secret),
    { name: "PBKDF2" },
    false,
    ["deriveKey"],
  );

  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: ENCODER.encode(saltText),
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );

  keyCache.set(cacheId, key);
  return key;
}

export async function encryptPayload(data, secret, saltText) {
  if (!crypto?.subtle) {
    throw new Error("Secure encryption is unavailable in this browser.");
  }
  const key = await deriveKey(secret, saltText);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = ENCODER.encode(JSON.stringify(data));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext),
  );

  return {
    v: 1,
    alg: "AES-GCM-256",
    iv: bytesToBase64(iv),
    ct: bytesToBase64(ciphertext),
  };
}

export async function decryptPayload(envelope, secret, saltText) {
  if (!envelope?.iv || !envelope?.ct) {
    return null;
  }
  const key = await deriveKey(secret, saltText);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ct);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext,
  );
  return JSON.parse(DECODER.decode(plaintext));
}
