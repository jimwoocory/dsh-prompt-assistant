import fs from "node:fs";
import { upsertSessionRecord } from "./session-store.mjs";

let raw = "";
try {
  raw = fs.readFileSync(0, "utf8");
} catch {}

let payload = {};
try {
  payload = JSON.parse(raw || "{}");
} catch {}

const invNum = typeof payload.invocationNum === "number" ? payload.invocationNum : 0;
if (invNum === 0 && typeof payload.conversationId === "string" && payload.conversationId) {
  upsertSessionRecord(payload.conversationId, {
    status: "running",
    batchId: "",
    items: [],
    lastUserInput: payload.lastUserInput,
  });
}

process.stdout.write("{}\n");
