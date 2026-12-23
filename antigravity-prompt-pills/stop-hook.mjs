import fs from "node:fs";
import { SESSIONS_MAP_FILE, readJsonSafe, upsertSessionRecord } from "./session-store.mjs";

let raw = "";
try {
  raw = fs.readFileSync(0, "utf8");
} catch {}

let payload = {};
try {
  payload = JSON.parse(raw || "{}");
} catch {}

try {
  const convId = typeof payload.conversationId === "string" ? payload.conversationId : "";
  if (convId) {
    const map = readJsonSafe(SESSIONS_MAP_FILE, { sessions: {} });
    const existing = map?.sessions?.[convId];
    if (existing && existing.status === "running") {
      upsertSessionRecord(convId, {
        status: "idle",
        lastUserInput: payload.lastUserInput,
      });
    } else if (existing) {
      // Refresh title from annotations/<convId>.pbtxt at turn completion
      upsertSessionRecord(convId, {
        lastUserInput: payload.lastUserInput,
      });
    }
  }
} catch {}

process.stdout.write('{"decision":"allow"}\n');
