---
name: prompt-pills
description: Render DSH-style fixed, draggable frosted-glass follow-up prompt pills right on top of the Antigravity composer input box (with Single Capsule / 3 Side-by-Side Capsules / Minimal Orb toggle, click-to-fill draft, and ↑ 1-click direct send via app.sendMessage). Use at the end of substantive replies to suggest 2-3 actionable next prompts.
---

# Prompt Follow-Up Pills (`prompt-pills`)

Use the `prompt-pills_prompt-pills` MCP server's `present_pills` tool at the end of substantive answers or completed tasks to pin 2–3 clickable next-step prompt pills directly onto the top border of Antigravity's composer input box.

## Usage

1. Call `call_mcp_tool` with:
   - `ServerName`: `"prompt-pills_prompt-pills"`
   - `ToolName`: `"present_pills"`
   - `Arguments`:
     ```json
     {
       "suggestions": [
         "先跑一遍自动化测试验证刚才的边界改动",
         "检查极端超时和断连场景下的错误回退逻辑",
         "把这次修改整理成简明的版本更新说明"
       ]
     }
     ```
   - Optional `mode`: `"capsule"` (DSH single draggable capsule), `"pills"` (3 side-by-side capsules), or `"ball"` (minimal orb). Omit `mode` unless the user explicitly asks to switch shapes so their saved preference in `.overlay-layout.json` is preserved.
2. Guidelines for crafting `suggestions`:
   - Provide **3 distinct, concrete, natural user prompts** written in the user's own tone and language (10–35 Chinese characters each).
   - Never suggest vague filler like `"继续"` or `"好的"`, and never pre-authorize destructive/paid operations on the user's behalf.
   - Call `present_pills` in the **final standalone tool turn** (not paired with `update_steps`, which collapses tool UI inside the checklist; when `present_file` is also called in that final turn, call `present_file` first and `present_pills` last).
