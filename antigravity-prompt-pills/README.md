# 提示词追问药丸（`prompt-pills` v1.6.0 · Google Antigravity 原生插件版）

将 **DeepSeek Harness (DSH) 同款的输入框上沿常驻悬浮药丸** 1:1 带入 **Google Antigravity**（Windows 桌面端）。

完全基于 Antigravity 官方插件扩展体系（Win32 32 位逐像素抗锯齿透明分层窗口 + Windows UI Automation 聊天框顶边实时追踪 + 官方 MCP App `app.sendMessage()` 直发桥接 + `PreInvocation` / `PostToolUse` / `Stop` 三生命周期钩子），**零侵入修改 Antigravity 客户端 `app.asar` 源码，客户端升级永不失效**。

---

## 核心特性

1. **实时锁死追踪聊天输入框（`surface-composer`）顶部边缘**
   - 独立后台线程通过 Windows UI Automation 实时追踪当前可见聊天输入框的屏幕矩形 `composerRect.Top`（缓存命中单次读取仅 `0.5ms`，UI 线程零阻塞）。
   - 默认点亮**蓝色实心图钉 `📌`**：药丸跨骑在输入框上边框正中央——**粘贴多张截图、拖入文档或输入多行文字导致输入框向上长高时，药丸自动同步上移**，绝不压住框内文字与缩略图。
   - 点击 `📌` 切换为空心解锁后，可按住左侧 `⋮⋮` 六点握把微调相对偏移（微调后依然随输入框高度变化自动同步移动），**双击 `⋮⋮`** 一键复位居中。
2. **按真实 `conversationId` + 窗口会话标题严格隔离（绝不跨对话串词）**
   - 通过 `PreInvocation` / `PostToolUse` / `Stop` 钩子结合 `~/.gemini/antigravity/annotations/<conversationId>.pbtxt`，将每组建议精确绑定到所属 `conversationId`。
   - **新建空白对话**或尚未生成过药丸的历史会话，1:1 对齐 DSH 默认显示 **`[ ⋮⋮ | ✦ 等待下一句建议 | ⊶ | 📌 ]`**；当前会话生成回答期间平滑显示 **`✦ 回答结束后给出下一句建议`**，全时段常驻不闪烁、中文输入法打字不消失。
3. **三种形态一键循环切换 + 点选填草稿 / `↑` 一键直发**
   - 点击 `⊶` 形态按钮可在 **单颗胶囊（DSH 同款） → 三颗并排胶囊（自适应窗口宽度，超长悬停弹气泡） → 极简圆球** 三种外形之间即时切换并持久化。
   - **点药丸正文 / `Tab`**：无焦点穿透（`WS_EX_NOACTIVATE`）直接将文本填入当前输入框草稿供补充编辑或加 `@文件`。
   - **点右侧柔蓝 `↑` 圆钮**：通过内联微型桥接锚点调用官方 `app.sendMessage()` 一键直接发出。

---

## 一键安装与更新（Windows 10 / 11）

环境要求：已安装 **Node.js 20+**（Windows 10/11 系统自带 `.NET Framework 4.x` `csc.exe`，无需额外安装 C# SDK 或 Visual Studio）。

在 PowerShell 中进入本目录执行：

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

脚本会自动完成：
1. 将插件干净部署至 `%USERPROFILE%\.gemini\config\plugins\prompt-pills`（自动适配本机 `node.exe` 绝对路径写入 `mcp_config.json`）；
2. 安装依赖并打包单文件内联桥接视图 `dist/app.html`；
3. 调用系统内置 `csc.exe` 编译 `overlay/PillOverlay.cs` 生成原生分层悬浮窗 `PillOverlay.exe` 并立即启动（`server.mjs` 也内置了首次启动自动编译兜底）；
4. 若 Antigravity 正在运行，自动识别发现并就地生效，无需重启客户端。

### 卸载

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

---

## 目录结构

```text
antigravity-prompt-pills/
├── install.ps1            # Windows 一键编译、部署与热启动脚本
├── uninstall.ps1          # 一键停止悬浮窗并卸载脚本
├── plugin.json            # Antigravity 插件清单 (v1.6.0)
├── mcp_config.json        # MCP 服务声明
├── hooks.json             # PreInvocation / PostToolUse / Stop 生命周期钩子
├── server.mjs             # MCP 服务端（直发桥接与自动编译兜底）
├── session-store.mjs      # 按 conversationId + annotations/<id>.pbtxt 会话隔离存储
├── hide-hook.mjs          # 新轮次发言钩子（切换当前会话为生成等待态）
├── post-tool-hook.mjs     # 工具完成钩子（将药丸精确绑定到所属 conversationId）
├── stop-hook.mjs          # 轮次结束钩子（同步会话标题与异常中止清理）
├── overlay/
│   └── PillOverlay.cs     # Win32 UpdateLayeredWindow + UIAutomation 实时顶边追踪源码
├── src/
│   └── app.ts             # 内联微型控制条与 app.sendMessage() 前端桥接源码
├── build.mjs              # esbuild 单文件 HTML 打包脚本
├── dist/
│   └── app.html           # 预构建单文件 MCP App HTML
├── rules/
│   └── AGENTS.md          # 追问药丸自动触发规则
└── skills/
    └── prompt-pills/
        └── SKILL.md       # 追问药丸调用技能说明
```

## 许可

遵循 [MIT 许可证](../LICENSE)。
