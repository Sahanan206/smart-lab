/**
 * Browser history persistence for SmartLab Pro.
 */

const HISTORY_KEY = "smartlab.history.v1";
const MAX_ITEMS = 100;

function readAll() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(rows) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(rows.slice(0, MAX_ITEMS)));
}

export function listHistory() {
  return readAll();
}

export function saveHistoryEntry(calculationType, inputs, result) {
  const entry = {
    id: crypto?.randomUUID
      ? crypto.randomUUID()
      : `item-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    calculation_type: calculationType,
    inputs,
    result,
    created_at: new Date().toISOString(),
  };
  writeAll([entry, ...readAll()]);
  return entry;
}

export function deleteHistoryEntry(id) {
  writeAll(readAll().filter((row) => row.id !== id));
}

export function clearHistory() {
  writeAll([]);
}
