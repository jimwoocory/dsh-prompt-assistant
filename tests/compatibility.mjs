import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

// 在外部临时目录安装 playwright-core（及可选 DSH），隔离测试不读取或修改桌面端真实 profile。
const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json')))
const external = createRequire(resolve(process.argv[2], 'package.json'))
const { chromium } = external('playwright-core')
const desktop = process.argv[3]
const captureShots = process.env.CAPTURE_SHOTS === '1'
const cli = !desktop && external.resolve('@deepseek-ai/dsh/package.json')
const host = !desktop && JSON.parse(readFileSync(cli))
const desktopRoot = desktop && resolve(desktop)
const cliEntry = desktopRoot && (
  ['resources/app/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js',
   'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js']
    .map(rel => join(desktopRoot, rel))
    .find(p => { try { return Boolean(readFileSync(p)) } catch { return false } })
)
const executable = desktopRoot ? join(desktopRoot, 'DeepSeek Harness.exe') : process.execPath
const args = desktopRoot
  ? ['--expose-internals', cliEntry]
  : [resolve(cli, '..', host.bin.dsh)]

if (host && host.version.startsWith('0.3.')) {
  const { evaluatePluginCompatibility } = external('@deepseek-ai/dsh-app-boot')
  assert.equal(evaluatePluginCompatibility(pkg, {}, host.version), undefined, '版本声明不兼容')
}

const home = mkdtempSync(join(tmpdir(), 'prompt-assistant-qa-'))
const profile = join(home, 'profiles', 'check')
const plugin = join(profile, 'node_modules', pkg.name)
const adapter = join(profile, 'node_modules', 'local-preview')
mkdirSync(join(plugin, 'locale'), { recursive: true })
mkdirSync(adapter, { recursive: true })
for (const file of ['package.json', 'cordis.patch.yml', 'index.js', 'client.js', 'icon.svg', 'locale/zh.json', 'locale/en.json']) {
  copyFileSync(join(root, file), join(plugin, file))
}
writeFileSync(join(profile, 'package.json'), JSON.stringify({
  name: 'dsh-profile-check', private: true, dependencies: { [pkg.name]: pkg.version },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', pkg.name] } }
}))
writeFileSync(join(profile, 'cordis.yml'), '[]')
writeFileSync(join(profile, 'cordis.patch.yml'), `
- id: workspace-controller
  config:
    documentsDirectory: ${JSON.stringify(home)}
- id: agent-default-model
  config: { provider: local-preview, model: demo }
- insert:
    - id: local-preview
      name: local-preview
- id: ui-settings-general
  name: "@deepseek-ai/dsh-client-ui-settings-general"
  config: { welcomeNoticeVersion: 2026-09-28.1 }
`)
writeFileSync(join(adapter, 'package.json'), JSON.stringify({
  name: 'local-preview', version: '1.0.0', type: 'module', main: './index.js'
}))
copyFileSync(join(import.meta.dirname, 'preview-model.js'), join(adapter, 'index.js'))

const child = spawn(executable, [...args, '--profile', 'check', '--no-open', '--port', '0'], {
  cwd: home, env: { ...process.env, DSH_HOME: home, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit']
})
const timeout = setTimeout(() => child.kill(), 120000)
let browser
try {
  console.log('DSH', desktopRoot ? '桌面自带版本' : host.version, '插件', pkg.version)
  let url
  for await (const line of createInterface({ input: child.stdout })) {
    url = line.match(/http:\/\/127\.0\.0\.1:\d+\/\S*/)?.[0]
    if (url) break
  }
  assert.ok(url, '宿主未启动')
  clearTimeout(timeout)
  browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror', e => console.error('PAGEERROR:', e.message))
  await page.goto(url)

  const editor = page.locator('[data-composer-input][contenteditable=true]').last()
  const hint = page.locator('[data-prompt-hint]').last()
  const key = k => page.keyboard.press(k)

  // 1. 验证默认「单颗居中悬浮药丸」模式（pill）及方向键切换
  await editor.waitFor()
  await wait(550)
  for (let i = 0; i < 4; i++) {
    if ((await page.locator('#root[inert]').count()) === 0) break
    const dialogBtn = page.locator('[role="dialog"] button').last()
    if (await dialogBtn.isVisible().catch(() => false)) await dialogBtn.click()
    await wait(300)
  }
  await page.getByText('本地测试').last().waitFor()
  await editor.click({ position: { x: 12, y: 10 } })
  await page.keyboard.insertText('用一句话说明什么是递归')
  await wait(220)
  assert.equal(await editor.textContent(), '用一句话说明什么是递归')
  await key('Enter')

  const pillDock = page.locator('[data-prompt-hint="pill"]').last()
  await pillDock.filter({ hasText: '缓存' }).waitFor()
  if (captureShots) {
    await wait(250)
    await page.screenshot({ path: join(root, 'dock.png') })
  }

  await editor.focus()
  await key('ArrowDown')
  await pillDock.filter({ hasText: '第二条' }).waitFor()
  await key('ArrowUp')
  await pillDock.filter({ hasText: '缓存' }).waitFor()

  // 2. 验证鼠标点击悬浮药丸正文只填入草稿不自动抢发，删空后药丸自动恢复
  await pillDock.locator('.pa-pill-main').click()
  await wait(150)
  assert.match(await editor.textContent(), /缓存/)
  await key('Control+a')
  await key('Backspace')
  await wait(150)
  // 采纳后同一轮不自动弹回；接着测打字时框内历史补全 + → 逐词 + Tab 整句采纳
  await page.keyboard.insertText('用一句话')
  const inlineHint = page.locator('[data-prompt-hint="inline"]').last()
  await inlineHint.filter({ hasText: '说明什么是递归' }).waitFor()
  if (captureShots) {
    const card = page.locator('[data-composer-card]').last()
    await card.screenshot({ path: join(root, 'history.png') })
  }
  await key('ArrowRight')
  await inlineHint.filter({ hasText: /^什么是递归/ }).waitFor()
  assert.equal(await editor.textContent(), '用一句话说明')
  await key('Tab')
  await inlineHint.waitFor({ state: 'hidden' })
  assert.equal(await editor.textContent(), '用一句话说明什么是递归')

  // 3. 发送一条带空格的英文前缀消息，验证末尾 \u00a0 空格后历史补全不失效，并测药丸右侧「↑ 直接发送」按钮
  await editor.click({ position: { x: 12, y: 10 } })
  await key('Control+a')
  await key('Backspace')
  await wait(120)
  await page.keyboard.insertText('Redis cache demo')
  await wait(180)
  await key('Enter')
  await pillDock.filter({ hasText: '缓存' }).waitFor()
  // 测试输入带末尾空格的 "Redis " 依然能在框内光标后出灰字补全 "cache demo"
  await editor.focus()
  await page.keyboard.insertText('Redis ')
  await inlineHint.filter({ hasText: 'cache demo' }).waitFor()
  await key('Control+a')
  await key('Backspace')
  await pillDock.filter({ hasText: '缓存' }).waitFor()
  // 点击药丸右侧 ↑ 直接发送按钮
  await pillDock.locator('.pa-pill-send').click()
  await pillDock.waitFor({ state: 'hidden' })
  // 新一轮回复完成后再次浮出药丸
  await pillDock.filter({ hasText: '缓存' }).waitFor()

  // 4. 切换到「多颗并排悬浮药丸（pills）」与开启「停顿续写（continueDraft）」
  await page.evaluate(name => localStorage.setItem(name, JSON.stringify({
    uiVersion: 2, mode: 'pills', pillCount: 3, continueDraft: true
  })), pkg.name)
  await page.reload()
  await editor.waitFor()
  await wait(550)
  await editor.click({ position: { x: 12, y: 10 } })
  // 手动快捷键 Ctrl+Shift+Space 立即拉取多颗并排药丸
  await key('Control+Shift+Space')
  const pillsDock = page.locator('[data-prompt-hint="pills"]').last()
  await pillsDock.filter({ hasText: '并发读写' }).waitFor()
  assert.equal(await pillsDock.locator('.pa-pill-item').count(), 3)
  if (captureShots && process.env.SHOTS_DIR) {
    await wait(250)
    await page.screenshot({ path: join(process.env.SHOTS_DIR, 'pills-live.png') })
  }

  // 测试停顿续写 + Esc 收起
  await editor.click({ position: { x: 12, y: 10 } })
  await page.keyboard.insertText('帮我详细')
  await wait(180)
  await inlineHint.filter({ hasText: '解释一下' }).waitFor()
  await key('Escape')
  await inlineHint.waitFor({ state: 'hidden' })

  // 5. 验证新版设置页（形态卡片 + 实时预览台）
  if (captureShots) {
    await page.evaluate(name => localStorage.setItem(name, JSON.stringify({
      uiVersion: 2, mode: 'pill', pillCount: 3, continueDraft: false
    })), pkg.name)
    await page.reload()
    await editor.waitFor()
    await wait(500)
    await key('Control+Alt+,')
    const navBtn = page.getByRole('button', { name: '提示词助手' }).first()
    await navBtn.waitFor()
    await navBtn.click()
    await page.getByText('实时外观预览').waitFor()
    await wait(300)
    await page.screenshot({ path: join(root, 'settings.png') })
  }

  console.log('通过：单颗悬浮药丸、多颗并排药丸、点击填草稿、↑ 直接发送、末尾空格历史补全、逐词、Tab、停顿续写、Esc')
} finally {
  clearTimeout(timeout)
  await browser?.close()
  child.kill()
}
