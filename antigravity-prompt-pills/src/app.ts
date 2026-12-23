import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

type SuggestionItem = {
  text: string;
  label: string;
};

type PillForm = "capsule" | "pills" | "ball";

const app = new App({ name: "PromptFollowUpPills", version: "1.6.0" }, {});

let items: SuggestionItem[] = [];
let batchId = "";
let form: PillForm = "capsule";
let pinned = true;
let inlineExpanded = false;
let editingText: string | null = null;
let editingSourceIndex: number | null = null;
let sendingState = false;
let sentText: string | null = null;
let bridgeGeneration = 0;
let toastTimer: number | null = null;

const rootEl = document.getElementById("root")!;
const toastEl = document.getElementById("toast")!;

const SPARKLE_SVG = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.2C8.45 4.85 11.15 7.55 14.8 8C11.15 8.45 8.45 11.15 8 14.8C7.55 11.15 4.85 8.45 1.2 8C4.85 7.55 7.55 4.85 8 1.2Z" fill="currentColor"/></svg>`;
const SEND_UP_SVG = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12.8V3.4"/><path d="M4.1 7.2L8 3.3l3.9 3.9"/></svg>`;
const CHECK_SVG = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4l3.1 3.1 6.5-6.6"/></svg>`;
const SHAPE_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.6" y="4.2" width="12.8" height="7.6" rx="3.8"/><circle cx="5.4" cy="8" r="1.35" fill="currentColor" stroke="none"/></svg>`;
const PIN_SVG = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 2.5h5.6M5.8 2.5l-.4 3.4-1.8 2.2h8.8l-1.8-2.2-.4-3.4M8 8.1v5.4"/></svg>`;
const CLOSE_SVG = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>`;
const COPY_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M3.5 10.5H3A1.2 1.2 0 0 1 1.8 9.3V3A1.2 1.2 0 0 1 3 1.8h6.3A1.2 1.2 0 0 1 10.5 3v.5"/></svg>`;

function escapeHtml(value: string) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function formLabel(f: PillForm): string {
  if (f === "pills") return "三颗并排";
  if (f === "ball") return "极简圆球";
  return "单颗胶囊";
}

function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add("visible");
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove("visible");
  }, 2000);
}

async function copyToClipboard(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function sendPromptNow(promptText: string, fromOverlayBridge = false) {
  const trimmed = promptText.trim();
  if (!trimmed || sendingState) return;
  const caps = app.getHostCapabilities();
  if (!caps?.message) {
    await copyToClipboard(trimmed);
    showToast("当前视图不支持直发，已复制到剪贴板");
    return;
  }
  sendingState = true;
  render();
  try {
    if (!fromOverlayBridge) {
      app.callServerTool({ name: "app_hide_overlay", arguments: { batchId } }).catch(() => {});
    }
    await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: trimmed }],
    });
    sentText = trimmed;
    editingText = null;
    editingSourceIndex = null;
    inlineExpanded = false;
    bridgeGeneration++;
  } catch {
    await copyToClipboard(trimmed);
    showToast("发送未完成，已复制到剪贴板");
  } finally {
    sendingState = false;
    render();
  }
}

async function startOverlayBridge(activeBatch: string) {
  if (!activeBatch) return;
  const myGen = ++bridgeGeneration;
  while (myGen === bridgeGeneration && sentText === null) {
    try {
      const res = (await app.callServerTool({
        name: "app_wait_action",
        arguments: { batchId: activeBatch },
      })) as { structuredContent?: { action?: string; text?: string } };
      if (myGen !== bridgeGeneration) break;
      const sc = res?.structuredContent;
      if (sc?.action === "aborted") {
        break;
      }
      if (sc?.action === "send" && typeof sc.text === "string" && sc.text.trim()) {
        await sendPromptNow(sc.text, true);
        break;
      }
    } catch {
      await new Promise((r) => setTimeout(r, 900));
    }
  }
}

async function reshowFloatingOverlay(opts?: { form?: PillForm; pinned?: boolean }) {
  if (!items.length) return;
  try {
    const res = (await app.callServerTool({
      name: "app_show_overlay",
      arguments: {
        batchId,
        items,
        ...(opts?.form ? { form: opts.form } : {}),
        ...(typeof opts?.pinned === "boolean" ? { pinned: opts.pinned } : {}),
      },
    })) as { structuredContent?: { batchId?: string; form?: PillForm; pinned?: boolean } };
    const sc = res?.structuredContent;
    if (sc?.form) form = sc.form;
    if (typeof sc?.pinned === "boolean") pinned = sc.pinned;
    if (sc?.batchId) batchId = sc.batchId;
    sentText = null;
    render();
    startOverlayBridge(batchId);
    if (typeof opts?.pinned === "boolean") {
      showToast(pinned ? "已锁死追踪输入框上边框" : "已解锁：可按住 ⋮⋮ 自由移动");
    } else if (opts?.form) {
      showToast(`悬浮药丸已切换为：${formLabel(form)}`);
    } else {
      showToast("已恢复本轮追问药丸");
    }
  } catch {
    showToast("唤起悬浮药丸失败，可展开下方内联药丸使用");
  }
}

function renderEditorDrawer(): string {
  if (editingText === null) return "";
  const canSend = Boolean(app.getHostCapabilities()?.message);
  return `
    <div class="pa-editor-drawer">
      <div class="pa-editor-bar">
        <span class="pa-badge">${SPARKLE_SVG}</span>
        <input
          id="pa-draft-input"
          type="text"
          class="pa-editor-input"
          value="${escapeHtml(editingText)}"
          placeholder="微调追问提示词，按 Enter 直接发送…"
        />
        <button type="button" class="pa-iconbtn" data-action="copy-draft" title="复制草稿">${COPY_SVG}</button>
        ${
          canSend
            ? `<button type="button" class="pa-editor-send" data-action="send-draft" ${sendingState ? "disabled" : ""}>
                ${SEND_UP_SVG}<span>发送</span>
              </button>`
            : ""
        }
        <button type="button" class="pa-iconbtn" data-action="close-editor" title="关闭">${CLOSE_SVG}</button>
      </div>
    </div>
  `;
}

function render() {
  if (!items.length) {
    rootEl.innerHTML = "";
    return;
  }

  if (sentText !== null) {
    rootEl.innerHTML = `
      <div class="pa-stage">
        <div class="pa-anchor is-sent">
          <span class="pa-badge is-sent">${CHECK_SVG}</span>
          <span class="pa-anchor-text">已发送追问：${escapeHtml(sentText)}</span>
          <button type="button" class="pa-linkbtn" data-action="reshow" title="重新在当前会话输入框上沿显示这组候选">重现悬浮</button>
        </div>
      </div>
    `;
    return;
  }

  const anchorBar = `
    <div class="pa-anchor">
      <span class="pa-badge">${SPARKLE_SVG}</span>
      <span class="pa-anchor-text">已绑定当前会话 ${items.length} 条追问药丸（锁死追踪输入框上沿）</span>
      <span class="pa-dot">·</span>
      <button type="button" class="pa-linkbtn" data-action="reshow" title="恢复显示本轮候选">重现悬浮</button>
      <button type="button" class="pa-linkbtn ${pinned ? "is-pinned" : ""}" data-action="toggle-pin" title="锁死追踪聊天框上边框或切换自由位置">${PIN_SVG}<span>${pinned ? "已锁输入框" : "锁回输入框"}</span></button>
      <button type="button" class="pa-linkbtn" data-action="cycle-shape" title="切换单颗胶囊 / 三颗并排 / 极简圆球">${SHAPE_SVG}<span>${formLabel(form)}</span></button>
      <button type="button" class="pa-linkbtn" data-action="toggle-inline">${inlineExpanded ? "收起列表 ▴" : "展开列表 ▾"}</button>
    </div>
  `;

  if (!inlineExpanded) {
    rootEl.innerHTML = `<div class="pa-stage">${anchorBar}</div>`;
    return;
  }

  const canSend = Boolean(app.getHostCapabilities()?.message);
  const pillsHtml = items
    .map((item, idx) => {
      const isEditing = editingSourceIndex === idx && editingText !== null;
      return `
        <div class="pa-pill ${isEditing ? "is-active" : ""}" title="${escapeHtml(item.text)}">
          <button type="button" class="pa-pill-main" data-action="pick-draft" data-idx="${idx}">
            <span class="pa-badge">${idx === 0 ? SPARKLE_SVG : String(idx + 1)}</span>
            <span class="pa-pill-text">${escapeHtml(item.label || item.text)}</span>
          </button>
          ${
            canSend
              ? `<button type="button" class="pa-pill-send" data-action="send-item" data-idx="${idx}" ${sendingState ? "disabled" : ""} title="一键直接发送">${SEND_UP_SVG}</button>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  rootEl.innerHTML = `
    <div class="pa-stage">
      ${anchorBar}
      <div class="pa-pills-row">${pillsHtml}</div>
      ${renderEditorDrawer()}
    </div>
  `;
  focusDraftInputIfNeeded();
}

let shouldFocusEditor = false;
function focusDraftInputIfNeeded() {
  if (!shouldFocusEditor) return;
  shouldFocusEditor = false;
  const input = document.getElementById("pa-draft-input") as HTMLInputElement | null;
  if (input) {
    input.focus();
    const len = input.value.length;
    input.setSelectionRange(len, len);
  }
}

rootEl.addEventListener("input", (ev) => {
  const target = ev.target as HTMLInputElement | null;
  if (target && target.id === "pa-draft-input") {
    editingText = target.value;
  }
});

rootEl.addEventListener("keydown", async (ev) => {
  const target = ev.target as HTMLInputElement | null;
  if (target && target.id === "pa-draft-input") {
    if (ev.key === "Enter" && !ev.isComposing) {
      ev.preventDefault();
      await sendPromptNow(target.value, false);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      editingText = null;
      editingSourceIndex = null;
      render();
    }
  }
});

rootEl.addEventListener("click", async (ev) => {
  const btn = (ev.target as HTMLElement).closest("[data-action]") as HTMLElement | null;
  if (!btn) return;
  const action = btn.dataset.action!;
  const idx = Number(btn.dataset.idx ?? 0);

  if (action === "reshow") {
    await reshowFloatingOverlay();
  } else if (action === "toggle-pin") {
    await reshowFloatingOverlay({ pinned: !pinned });
  } else if (action === "cycle-shape") {
    const next: PillForm = form === "capsule" ? "pills" : form === "pills" ? "ball" : "capsule";
    await reshowFloatingOverlay({ form: next });
  } else if (action === "toggle-inline") {
    inlineExpanded = !inlineExpanded;
    if (!inlineExpanded) {
      editingText = null;
      editingSourceIndex = null;
    }
    render();
  } else if (action === "pick-draft") {
    const picked = items[idx];
    if (!picked) return;
    editingSourceIndex = idx;
    editingText = picked.text;
    shouldFocusEditor = true;
    await copyToClipboard(picked.text);
    render();
    showToast("已复制草稿，可微调后按 Enter 发送");
  } else if (action === "send-item") {
    const picked = items[idx];
    if (picked) await sendPromptNow(picked.text, false);
  } else if (action === "copy-draft") {
    if (editingText) {
      await copyToClipboard(editingText);
      showToast("已复制到剪贴板");
    }
  } else if (action === "send-draft") {
    if (editingText) await sendPromptNow(editingText, false);
  } else if (action === "close-editor") {
    editingText = null;
    editingSourceIndex = null;
    render();
  }
});

app.ontoolinput = ({ arguments: args }) => {
  const raw = (args as { suggestions?: Array<string | { text?: string; label?: string }> })?.suggestions;
  if (Array.isArray(raw) && raw.length > 0) {
    items = raw
      .map((entry) => {
        const text = typeof entry === "string" ? entry.trim() : (entry?.text || "").trim();
        const label = typeof entry === "object" && entry?.label ? entry.label.trim() : text;
        return { text, label };
      })
      .filter((x) => x.text.length > 0);
    render();
  }
};

app.ontoolresult = (result) => {
  const sc = (
    result as {
      structuredContent?: {
        batchId?: string;
        items?: SuggestionItem[];
        prefs?: { form?: PillForm; pinned?: boolean };
      };
    }
  )?.structuredContent;
  if (Array.isArray(sc?.items) && sc.items.length > 0) {
    items = sc.items;
    if (sc.batchId) batchId = sc.batchId;
    sentText = null;
    if (sc.prefs?.form) form = sc.prefs.form;
    if (typeof sc.prefs?.pinned === "boolean") pinned = sc.prefs.pinned;
    render();
    if (batchId) startOverlayBridge(batchId);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

(async () => {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
})();
