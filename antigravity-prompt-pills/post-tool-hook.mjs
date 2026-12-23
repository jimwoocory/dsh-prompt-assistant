import fs from "node:fs";
import {
  LAST_BATCH_FILE,
  normalizeSuggestions,
  readJsonSafe,
  upsertSessionRecord,
} from "./session-store.mjs";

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
  const tc = payload.toolCall || {};
  const toolName = String(tc.name || "");
  const tcArgs = tc.args || {};

  const isDirectPills = toolName.includes("present_pills");
  const isLazyPills =
    toolName === "call_mcp_tool" &&
    String(tcArgs.ToolName || "") === "present_pills";

  if (convId && (isDirectPills || isLazyPills) && !payload.error) {
    const rawSuggestions = isLazyPills ? tcArgs.Arguments?.suggestions : tcArgs.suggestions;
    const lastBatch = readJsonSafe(LAST_BATCH_FILE, null);
    const recentEnough = lastBatch && Date.now() - Number(lastBatch.ts || 0) < 15000;
    const items =
      recentEnough && Array.isArray(lastBatch.items) && lastBatch.items.length > 0
        ? lastBatch.items
        : normalizeSuggestions(rawSuggestions);
    const batchId = recentEnough && lastBatch.batchId ? lastBatch.batchId : `conv_${convId}_${Date.now()}`;

    if (items.length > 0) {
      upsertSessionRecord(convId, {
        status: "ready",
        batchId,
        items,
        lastUserInput: payload.lastUserInput,
      });
    }
  }
} catch {}

process.stdout.write("{}\n");
