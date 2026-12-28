/**
 * Authentication & calculation history store.
 *
 * Uses Supabase Auth + RLS `calculation_history` table when Supabase URL &
 * anon key are configured and a user is signed in. Otherwise persists
 * calculation history dynamically in browser localStorage.
 */

import { loadConfig } from "./api.js";

const LOCAL_HISTORY_KEY = "smartlab.history.v1";
const MAX_LOCAL_ITEMS = 100;

let supabaseClient = null;
let lastSupaSignature = "";
let currentUser = null;
let isRecoverySession = false;

const listeners = new Set();

export function onAuthChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function emit() {
  for (const cb of listeners) {
    try {
      cb({ user: currentUser, configured: isSupabaseConfigured(), isRecoverySession });
    } catch {
      // ignore listener errors
    }
  }
}

export function isSupabaseConfigured() {
  const { supabaseUrl, supabaseAnonKey } = loadConfig();
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getCurrentUser() {
  return currentUser;
}

export function getRecoveryState() {
  return isRecoverySession;
}

export function getSupabaseClient() {
  const { supabaseUrl, supabaseAnonKey } = loadConfig();
  if (!supabaseUrl || !supabaseAnonKey || !window.supabase?.createClient) {
    supabaseClient = null;
    lastSupaSignature = "";
    return null;
  }
  const sig = `${supabaseUrl}|${supabaseAnonKey}`;
  if (supabaseClient && lastSupaSignature === sig) {
    return supabaseClient;
  }
  supabaseClient = window.supabase.createClient(supabaseUrl, supabaseAnonKey);
  lastSupaSignature = sig;
  return supabaseClient;
}

export async function initAuth() {
  const client = getSupabaseClient();
  if (!client) {
    currentUser = null;
    isRecoverySession = false;
    emit();
    return;
  }

  // Handle PKCE password recovery redirects (?code=...)
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  if (code) {
    try {
      const { data } = await client.auth.exchangeCodeForSession(code);
      if (data?.user) {
        currentUser = data.user;
        isRecoverySession = true;
      }
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
    } catch {
      // keep recovery flow inactive if code expired
    }
  } else {
    try {
      const { data } = await client.auth.getSession();
      currentUser = data?.session?.user || null;
    } catch {
      currentUser = null;
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    currentUser = session?.user || null;
    if (event === "PASSWORD_RECOVERY") {
      isRecoverySession = true;
    }
    if (event === "SIGNED_OUT") {
      isRecoverySession = false;
    }
    emit();
  });

  emit();
}

export async function signIn(email, password) {
  const client = getSupabaseClient();
  if (!client) throw new Error("Supabase is not configured. Open Settings to add your project URL and anon key.");
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  currentUser = data.user;
  emit();
  return data;
}

export async function signUp(email, password, fullName) {
  const client = getSupabaseClient();
  if (!client) throw new Error("Supabase is not configured.");
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { full_name: (fullName || "").trim() } },
  });
  if (error) throw error;
  if (data.session?.user) {
    currentUser = data.session.user;
    emit();
  }
  return data;
}

export async function resetPassword(email) {
  const client = getSupabaseClient();
  if (!client) throw new Error("Supabase is not configured.");
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin + window.location.pathname,
  });
  if (error) throw error;
}

export async function updatePassword(newPassword) {
  const client = getSupabaseClient();
  if (!client) throw new Error("Supabase is not configured.");
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw error;
  isRecoverySession = false;
  await client.auth.signOut();
  currentUser = null;
  emit();
}

export async function signOut() {
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.auth.signOut();
    } catch {
      // ignore signout error
    }
  }
  currentUser = null;
  isRecoverySession = false;
  emit();
}

/* ── Calculation History (Supabase RLS when signed in, else localStorage) ── */

function readLocalHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHistory(rows) {
  localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(rows.slice(0, MAX_LOCAL_ITEMS)));
}

export async function listHistory() {
  const client = getSupabaseClient();
  if (client && currentUser) {
    try {
      const { data, error } = await client
        .from("calculation_history")
        .select("id,calculation_type,inputs,result,created_at")
        .eq("owner_id", currentUser.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (!error && Array.isArray(data)) {
        return { rows: data.map((r) => ({ ...r, source: "supabase" })), source: "supabase" };
      }
    } catch {
      // fall through to local
    }
  }
  return {
    rows: readLocalHistory().map((r) => ({ ...r, source: "local" })),
    source: "local",
  };
}

export async function saveHistoryEntry(calculationType, inputs, result) {
  const client = getSupabaseClient();
  if (client && currentUser) {
    const { data, error } = await client
      .from("calculation_history")
      .insert({
        owner_id: currentUser.id,
        calculation_type: calculationType,
        inputs,
        result,
      })
      .select("id,calculation_type,inputs,result,created_at")
      .single();
    if (error) {
      throw new Error(`Cloud save failed: ${error.message}`);
    }
    return { entry: { ...data, source: "supabase" }, source: "supabase" };
  }

  const entry = {
    id: crypto?.randomUUID ? crypto.randomUUID() : `loc-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    calculation_type: calculationType,
    inputs,
    result,
    created_at: new Date().toISOString(),
  };
  const next = [entry, ...readLocalHistory()];
  writeLocalHistory(next);
  return { entry: { ...entry, source: "local" }, source: "local" };
}

export async function deleteHistoryEntry(id, source = "local") {
  if (source === "supabase") {
    const client = getSupabaseClient();
    if (client && currentUser) {
      const { error } = await client
        .from("calculation_history")
        .delete()
        .eq("id", id)
        .eq("owner_id", currentUser.id);
      if (error) throw new Error(`Could not delete cloud record: ${error.message}`);
      return;
    }
  }
  const next = readLocalHistory().filter((r) => r.id !== id);
  writeLocalHistory(next);
}

export async function clearLocalHistory() {
  writeLocalHistory([]);
}
