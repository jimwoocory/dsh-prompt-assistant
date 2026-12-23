import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import {
  ANNOTATIONS_DIR,
  LAST_BATCH_FILE,
  LAYOUT_FILE,
  PLUGIN_DIR,
  SESSIONS_MAP_FILE,
  normalizeSuggestions,
  readJsonSafe,
  upsertSessionRecord,
  writeJsonAtomic,
} from "./session-store.mjs";

const APP_HTML_PATH = process.env.PROMPT_PILLS_HTML || path.join(PLUGIN_DIR, "dist", "app.html");
const OVERLAY_EXE_PATH = path.join(PLUGIN_DIR, "overlay", "PillOverlay.exe");
const OVERLAY_CS_PATH = path.join(PLUGIN_DIR, "overlay", "PillOverlay.cs");
const CMD_FILE = path.join(PLUGIN_DIR, ".overlay-cmd.json");
const FILL_FILE = path.join(PLUGIN_DIR, ".overlay-fill.json");
const ACK_FILE = path.join(PLUGIN_DIR, ".overlay-ack.json");
const APP_URI = "ui://prompt-pills/pills.html";

let lastSpawnAttemptMs = 0;
const handledCmdIds = new Set();
const pendingWaiters = new Set();

function normalizeForm(mode) {
  if (mode === "pills") return "pills";
  if (mode === "ball") return "ball";
  if (mode === "capsule" || mode === "single") return "capsule";
  return null;
}

function loadLayoutPrefs() {
  const raw = readJsonSafe(LAYOUT_FILE, null);
  if (!raw || typeof raw !== "object") {
    return { form: "capsule", pinned: true, hasOffset: false, relX: 0.5, topOffsetDip: 2.0 };
  }
  const form = normalizeForm(raw.form) || "capsule";
  return {
    form,
    pinned: typeof raw.pinned === "boolean" ? raw.pinned : true,
    hasOffset: Boolean(raw.hasOffset),
    relX: typeof raw.relX === "number" ? raw.relX : 0.5,
    topOffsetDip: typeof raw.topOffsetDip === "number" ? raw.topOffsetDip : 2.0,
  };
}

function updateLayoutPrefs(patch) {
  const cur = loadLayoutPrefs();
  const updated = {
    ...cur,
    ...(patch?.form ? { form: normalizeForm(patch.form) || cur.form } : {}),
    ...(typeof patch?.pinned === "boolean" ? { pinned: patch.pinned } : {}),
    ...(typeof patch?.hasOffset === "boolean" ? { hasOffset: patch.hasOffset } : {}),
  };
  writeJsonAtomic(LAYOUT_FILE, updated);
  return updated;
}

function ensureOverlayCompiled() {
  if (fs.existsSync(OVERLAY_EXE_PATH)) return true;
  if (process.platform !== "win32" || !fs.existsSync(OVERLAY_CS_PATH)) return false;
  const fwDir = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319";
  const csc = path.join(fwDir, "csc.exe");
  const wpfDir = path.join(fwDir, "WPF");
  if (!fs.existsSync(csc)) return false;
  try {
    execFileSync(
      csc,
      [
        "/nologo",
        "/optimize+",
        "/target:winexe",
        `/out:${OVERLAY_EXE_PATH}`,
        "/r:System.Web.Extensions.dll",
        "/r:System.Windows.Forms.dll",
        "/r:System.Drawing.dll",
        `/r:${path.join(wpfDir, "UIAutomationClient.dll")}`,
        `/r:${path.join(wpfDir, "UIAutomationTypes.dll")}`,
        `/r:${path.join(wpfDir, "WindowsBase.dll")}`,
        OVERLAY_CS_PATH,
      ],
      { windowsHide: true, timeout: 15000 }
    );
    return fs.existsSync(OVERLAY_EXE_PATH);
  } catch {
    return false;
  }
}

function ensureOverlayRunning() {
  if (process.platform !== "win32") return false;
  if (!ensureOverlayCompiled()) return false;
  const now = Date.now();
  if (now - lastSpawnAttemptMs < 1200) return true;
  lastSpawnAttemptMs = now;
  try {
    const child = spawn(OVERLAY_EXE_PATH, [PLUGIN_DIR], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

function findMostLikelyCallingConversationId() {
  // 1. Prefer conversation marked "running" by PreInvocation (hide-hook.mjs)
  const map = readJsonSafe(SESSIONS_MAP_FILE, { sessions: {} });
  const sessions = Object.values(map?.sessions || {});
  const running = sessions
    .filter((s) => s && s.status === "running")
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (running.length === 1) {
    return running[0].conversationId;
  }

  // 2. Fallback: find conversation annotation with highest last_user_view_time (or mtime)
  try {
    if (!fs.existsSync(ANNOTATIONS_DIR)) return running[0]?.conversationId || "";
    const files = fs.readdirSync(ANNOTATIONS_DIR).filter((f) => f.endsWith(".pbtxt"));
    let bestId = "";
    let bestViewSec = -1;
    for (const file of files) {
      const id = file.slice(0, -6);
      if (running.length > 1 && !running.some((r) => r.conversationId === id)) continue;
      const raw = fs.readFileSync(path.join(ANNOTATIONS_DIR, file), "utf8");
      const m = /last_user_view_time:\s*\{\s*seconds:\s*(\d+)/.exec(raw);
      const sec = m ? Number(m[1]) : 0;
      if (sec > bestViewSec) {
        bestViewSec = sec;
        bestId = id;
      }
    }
    return bestId || running[0]?.conversationId || "";
  } catch {
    return running[0]?.conversationId || "";
  }
}

function findConversationIdByBatchId(batchId) {
  if (!batchId) return "";
  const map = readJsonSafe(SESSIONS_MAP_FILE, { sessions: {} });
  for (const s of Object.values(map?.sessions || {})) {
    if (s && s.batchId === batchId) return s.conversationId;
  }
  return "";
}

function tryConsumeOverlayCommand(expectedBatchId) {
  try {
    if (!fs.existsSync(CMD_FILE)) return null;
    const cmd = JSON.parse(fs.readFileSync(CMD_FILE, "utf8"));
    if (!cmd || typeof cmd.id !== "string" || handledCmdIds.has(cmd.id)) return null;
    const ageMs = Date.now() - Number(cmd.ts || 0);
    if (ageMs > 12000) return null;

    if (cmd.action === "dismiss") {
      handledCmdIds.add(cmd.id);
      const convId = cmd.conversationId || findConversationIdByBatchId(cmd.batchId);
      if (convId) {
        upsertSessionRecord(convId, { status: "dismissed", batchId: "", items: [] });
      }
      return null;
    }

    if (cmd.action !== "send" || typeof cmd.text !== "string" || !cmd.text.trim()) return null;
    if (expectedBatchId && cmd.batchId && cmd.batchId !== expectedBatchId) return null;

    handledCmdIds.add(cmd.id);
    if (handledCmdIds.size > 240) {
      const oldest = handledCmdIds.values().next().value;
      if (oldest) handledCmdIds.delete(oldest);
    }

    const convId = cmd.conversationId || findConversationIdByBatchId(cmd.batchId);
    if (convId) {
      upsertSessionRecord(convId, { status: "running", batchId: "", items: [] });
    }

    writeJsonAtomic(ACK_FILE, { id: cmd.id, ts: Date.now() });
    return {
      action: "send",
      id: cmd.id,
      text: cmd.text.trim(),
    };
  } catch {
    return null;
  }
}

setInterval(() => {
  if (fs.existsSync(CMD_FILE)) {
    tryConsumeOverlayCommand("");
  }
}, 350).unref();

function waitForOverlayAction(batchId, abortSignal, timeoutMs = 10000) {
  const immediate = tryConsumeOverlayCommand(batchId);
  if (immediate) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    let poll = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (poll) clearInterval(poll);
      pendingWaiters.delete(waiterObj);
      resolve(result);
    };

    const waiterObj = { batchId, resolve: finish };
    pendingWaiters.add(waiterObj);

    if (abortSignal) {
      if (abortSignal.aborted) {
        finish({ action: "aborted" });
        return;
      }
      abortSignal.addEventListener("abort", () => finish({ action: "aborted" }), { once: true });
    }

    poll = setInterval(() => {
      const found = tryConsumeOverlayCommand(batchId);
      if (found) finish(found);
    }, 80);

    timer = setTimeout(() => {
      finish({ action: "idle" });
    }, timeoutMs);
  });
}

const server = new Server(
  { name: "prompt-pills", version: "1.6.0" },
  { capabilities: { tools: {}, resources: {} } }
);

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: "Prompt Follow-Up Pills Session Bridge",
      description: "DSH 1:1 composer-locked, strictly session-isolated floating follow-up pills bridge.",
      mimeType: "text/html;profile=mcp-app",
      _meta: {
        ui: { prefersBorder: false },
        "com.google.antigravity/ui": { scrollable: false },
      },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  if (req.params.uri !== APP_URI) {
    throw new Error(`Unknown resource URI: ${req.params.uri}`);
  }
  const html = fs.readFileSync(APP_HTML_PATH, "utf8");
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: "text/html;profile=mcp-app",
        text: html,
        _meta: {
          ui: { prefersBorder: false },
          "com.google.antigravity/ui": { scrollable: false },
        },
      },
    ],
  };
});

const INLINE_META = {
  ui: {
    resourceUri: APP_URI,
    visibility: ["model", "app"],
  },
};

const APP_ONLY_META = {
  ui: {
    visibility: ["app"],
  },
};

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "present_pills",
      title: "展示下一步追问药丸",
      description:
        "Update the DSH-style composer-top-locked floating follow-up prompt pill strictly for the current conversation session (auto-tracks composer height changes when pasting images/files; shows '等待下一句建议' in new/empty conversations without leaking across sessions).",
      inputSchema: {
        type: "object",
        properties: {
          suggestions: {
            type: "array",
            description:
              "2 to 3 concrete, distinct, natural next-step user prompts in the user's language (each item can be a string or { text, label }). Avoid vague phrases like '继续'.",
            items: {
              anyOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    text: { type: "string", description: "Full prompt text to send or edit." },
                    label: { type: "string", description: "Optional concise pill label." },
                  },
                  required: ["text"],
                },
              ],
            },
          },
          mode: {
            type: "string",
            enum: ["capsule", "pills", "ball", "single"],
            description:
              "Optional shape override ('capsule' single DSH capsule, 'pills' 3 side-by-side capsules, or 'ball' minimal orb). Omit to respect user's saved shape preference.",
          },
        },
        required: ["suggestions"],
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
      _meta: INLINE_META,
    },
    {
      name: "app_wait_action",
      title: "监听当前会话悬浮药丸直发指令",
      description: "Long-poll for direct send clicks matching this conversation's batchId.",
      inputSchema: {
        type: "object",
        properties: {
          batchId: { type: "string" },
        },
      },
      _meta: APP_ONLY_META,
    },
    {
      name: "app_show_overlay",
      title: "重现或切换当前会话的悬浮药丸",
      description: "Re-show, lock/unlock composer tracking, or switch shape of this conversation's floating pill.",
      inputSchema: {
        type: "object",
        properties: {
          batchId: { type: "string" },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                label: { type: "string" },
              },
              required: ["text"],
            },
          },
          form: {
            type: "string",
            enum: ["capsule", "pills", "ball"],
          },
          pinned: {
            type: "boolean",
          },
        },
        required: ["items"],
      },
      _meta: APP_ONLY_META,
    },
    {
      name: "app_hide_overlay",
      title: "切换当前会话悬浮药丸为生成等待态",
      description: "Transition this conversation's pill to DSH waiting state after inline direct send.",
      inputSchema: {
        type: "object",
        properties: {
          batchId: { type: "string" },
        },
      },
      _meta: APP_ONLY_META,
    },
    {
      name: "app_fill_input",
      title: "直接将提示词填入输入框",
      description: "Directly focus and fill Antigravity's composer input box via PillOverlay UIAutomation.",
      inputSchema: {
        type: "object",
        properties: {
          text: { type: "string" },
        },
        required: ["text"],
      },
      _meta: APP_ONLY_META,
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req, extra) => {
  const { name, arguments: args = {} } = req.params;

  if (name === "present_pills") {
    const items = normalizeSuggestions(args.suggestions);
    if (items.length === 0) {
      throw new Error("At least one non-empty suggestion is required.");
    }
    const explicitForm = normalizeForm(args.mode);
    if (explicitForm) {
      updateLayoutPrefs({ form: explicitForm });
    }

    const batchId = crypto.randomUUID();
    writeJsonAtomic(LAST_BATCH_FILE, { batchId, items, ts: Date.now() });

    // Record immediately against the calling conversation (PostToolUse hook also confirms exact conversationId!)
    const targetConvId = findMostLikelyCallingConversationId();
    if (targetConvId) {
      upsertSessionRecord(targetConvId, {
        status: "ready",
        batchId,
        items,
      });
    }

    ensureOverlayRunning();
    const prefs = loadLayoutPrefs();
    return {
      content: [
        {
          type: "text",
          text: `Pinned ${items.length} session-bound follow-up pills onto the composer top border (${prefs.form} shape, locked=${prefs.pinned}).`,
        },
      ],
      structuredContent: {
        batchId,
        conversationId: targetConvId,
        items,
        prefs: { form: prefs.form, pinned: prefs.pinned },
      },
    };
  }

  if (name === "app_wait_action") {
    const batchId = typeof args.batchId === "string" ? args.batchId : "";
    const res = await waitForOverlayAction(batchId, extra?.signal);
    return {
      content: [{ type: "text", text: res.action }],
      structuredContent: res,
    };
  }

  if (name === "app_show_overlay") {
    const items = normalizeSuggestions(args.items);
    if (items.length === 0) {
      return {
        content: [{ type: "text", text: "No items" }],
        structuredContent: { ok: false },
      };
    }
    const nextForm = normalizeForm(args.form);
    const nextPinned = typeof args.pinned === "boolean" ? args.pinned : undefined;
    if (nextForm || typeof nextPinned === "boolean") {
      updateLayoutPrefs({
        ...(nextForm ? { form: nextForm } : {}),
        ...(typeof nextPinned === "boolean" ? { pinned: nextPinned } : {}),
        ...(nextPinned === true ? { hasOffset: false } : {}),
      });
    }

    const batchId = typeof args.batchId === "string" && args.batchId ? args.batchId : crypto.randomUUID();
    const convId = findConversationIdByBatchId(batchId) || findMostLikelyCallingConversationId();
    if (convId) {
      upsertSessionRecord(convId, {
        status: "ready",
        batchId,
        items,
      });
    }
    ensureOverlayRunning();
    const prefs = loadLayoutPrefs();
    return {
      content: [{ type: "text", text: "Shown" }],
      structuredContent: {
        ok: true,
        batchId,
        form: prefs.form,
        pinned: prefs.pinned,
      },
    };
  }

  if (name === "app_hide_overlay") {
    const bid = typeof args.batchId === "string" ? args.batchId : "";
    const convId = findConversationIdByBatchId(bid);
    if (convId) {
      upsertSessionRecord(convId, {
        status: "running",
        batchId: "",
        items: [],
      });
    }
    const prefs = loadLayoutPrefs();
    return {
      content: [{ type: "text", text: "Updated" }],
      structuredContent: { ok: true, pinned: prefs.pinned },
    };
  }

  if (name === "app_fill_input") {
    const text = typeof args.text === "string" ? args.text.trim() : "";
    if (text) {
      ensureOverlayRunning();
      writeJsonAtomic(FILL_FILE, {
        id: crypto.randomUUID(),
        text,
        ts: Date.now(),
      });
    }
    return {
      content: [{ type: "text", text: "Filled" }],
      structuredContent: { ok: true },
    };
  }

  throw new Error(`Unknown tool: ${name}`);
});

const transport = new StdioServerTransport();
await server.connect(transport);

ensureOverlayRunning();
