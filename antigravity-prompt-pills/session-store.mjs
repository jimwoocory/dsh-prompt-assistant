import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN_DIR = __dirname;
export const SESSIONS_MAP_FILE = path.join(__dirname, ".sessions-map.json");
export const LAST_BATCH_FILE = path.join(__dirname, ".last-present-batch.json");
export const LAYOUT_FILE = path.join(__dirname, ".overlay-layout.json");
export const ANNOTATIONS_DIR = path.join(os.homedir(), ".gemini", "antigravity", "annotations");

export function readJsonSafe(targetPath, fallback) {
  try {
    if (!fs.existsSync(targetPath)) return fallback;
    return JSON.parse(fs.readFileSync(targetPath, "utf8")) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeJsonAtomic(targetPath, data) {
  const raw = JSON.stringify(data, null, 2);
  const tmp = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  try {
    fs.writeFileSync(tmp, raw, "utf8");
    for (let i = 0; i < 4; i++) {
      try {
        fs.renameSync(tmp, targetPath);
        return;
      } catch {}
    }
    fs.writeFileSync(targetPath, raw, "utf8");
  } catch {
    try {
      fs.writeFileSync(targetPath, raw, "utf8");
    } catch {}
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {}
  }
}

function unescapePbtxtString(escaped) {
  // Decode C/protobuf string escapes (both octal \xxx UTF-8 byte sequences and \" \\ \n)
  const bytes = [];
  for (let i = 0; i < escaped.length; i++) {
    const ch = escaped[i];
    if (ch !== "\\") {
      const buf = Buffer.from(ch, "utf8");
      for (const b of buf) bytes.push(b);
      continue;
    }
    if (i + 1 >= escaped.length) break;
    const next = escaped[i + 1];
    if (next >= "0" && next <= "7") {
      let oct = next;
      i++;
      if (i + 1 < escaped.length && escaped[i + 1] >= "0" && escaped[i + 1] <= "7") {
        oct += escaped[++i];
      }
      if (i + 1 < escaped.length && escaped[i + 1] >= "0" && escaped[i + 1] <= "7") {
        oct += escaped[++i];
      }
      bytes.push(parseInt(oct, 8) & 0xff);
    } else if (next === "n") {
      bytes.push(10);
      i++;
    } else if (next === "t") {
      bytes.push(9);
      i++;
    } else {
      const buf = Buffer.from(next, "utf8");
      for (const b of buf) bytes.push(b);
      i++;
    }
  }
  return Buffer.from(bytes).toString("utf8").trim();
}

export function readConversationTitle(conversationId) {
  if (!conversationId) return "";
  try {
    const pbPath = path.join(ANNOTATIONS_DIR, `${conversationId}.pbtxt`);
    if (!fs.existsSync(pbPath)) return "";
    const raw = fs.readFileSync(pbPath, "utf8");
    const m = /title:\s*"((?:[^"\\]|\\.)*)"/.exec(raw);
    if (!m) return "";
    return unescapePbtxtString(m[1]);
  } catch {
    return "";
  }
}

export function normalizeSuggestions(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const items = [];
  for (const entry of rawList) {
    const rawText =
      typeof entry === "string"
        ? entry
        : entry && typeof entry.text === "string"
          ? entry.text
          : entry && typeof entry.prompt === "string"
            ? entry.prompt
            : "";
    const text = rawText.replace(/[\r\n\t]+/g, " ").trim();
    if (!text || text.length < 2) continue;
    const key = text.normalize("NFKC").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const label =
      entry && typeof entry === "object" && typeof entry.label === "string" && entry.label.trim()
        ? entry.label.trim()
        : text;
    items.push({ text: text.slice(0, 240), label: label.slice(0, 90) });
    if (items.length >= 4) break;
  }
  return items;
}

export function upsertSessionRecord(conversationId, patch) {
  if (!conversationId) return null;
  const map = readJsonSafe(SESSIONS_MAP_FILE, { sessions: {} });
  if (!map.sessions || typeof map.sessions !== "object") map.sessions = {};

  const prev = map.sessions[conversationId] || {
    conversationId,
    title: "",
    fallbackTitle: "",
    status: "idle",
    batchId: "",
    items: [],
    updatedAt: 0,
  };

  const liveTitle = readConversationTitle(conversationId) || patch.title || prev.title || "";
  const cleanFallback =
    typeof patch.lastUserInput === "string" && patch.lastUserInput.trim()
      ? patch.lastUserInput.replace(/[\r\n\t]+/g, " ").trim().slice(0, 60)
      : prev.fallbackTitle || "";

  const next = {
    ...prev,
    ...patch,
    conversationId,
    title: liveTitle,
    fallbackTitle: cleanFallback,
    updatedAt: Date.now(),
  };
  delete next.lastUserInput;
  map.sessions[conversationId] = next;

  // Keep most recent 60 conversations
  const entries = Object.values(map.sessions).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const trimmed = {};
  for (const item of entries.slice(0, 60)) {
    trimmed[item.conversationId] = item;
  }
  writeJsonAtomic(SESSIONS_MAP_FILE, { version: 160, sessions: trimmed, ts: Date.now() });
  return next;
}
