window.__ModuleLoader__.load({
  id: 'dsh-prompt-assistant',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const { createElement: h, useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } = React
    const key = 'dsh-prompt-assistant'
    const defaults = {
      uiVersion: 2,
      enabled: true,
      mode: 'pill', // 'pill': 单颗居中悬浮药丸 | 'pills': 多颗并排悬浮药丸 | 'inline': 仅输入框内灰字
      pillCount: 3, // 多颗药丸数量: 2 | 3
      directSendBtn: true, // 药丸右侧独立「↑ 直接发送」按钮
      pinPill: true, // 常驻悬浮：回答前/打字中/等待预测时也保留药丸，不随草稿出现而消失
      provider: '',
      model: '',
      depth: 4,
      history: true,
      continueDraft: false,
      delay: 650,
      followUp: true,
      historyMin: 1,
      draftMin: 3,
      swaps: 3,
      word: true,
      showKeys: true,
      timeout: 25,
      length: 50,
      guidance: '',
      accept: 'Tab'
    }

    function normalizePreferences(raw) {
      if (!raw || typeof raw !== 'object') return { ...defaults }
      const merged = { ...defaults, ...raw }
      // 兼容旧版：原 dock（裸文字）与旧版未升级默认统一平滑迁移为悬浮药丸模式；用户在 v2 中手动选 inline 则保留。
      if (raw.mode === 'dock' || (!raw.uiVersion && (!raw.mode || raw.mode === 'inline'))) {
        merged.mode = 'pill'
      }
      if (!['pill', 'pills', 'inline'].includes(merged.mode)) merged.mode = 'pill'
      if (![2, 3].includes(merged.pillCount)) merged.pillCount = 3
      if (typeof merged.pinPill !== 'boolean') merged.pinPill = true
      merged.uiVersion = 2
      return merged
    }

    function apply(ctx) {
      const listeners = new Set()
      const statusListeners = new Set()
      const dismissed = new Map()
      let preferences = { ...defaults }
      let status = '尚未发起预测'
      try {
        const stored = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem('dsh-prompt-hint'))
        if (stored) preferences = normalizePreferences(stored)
      } catch { /* 损坏的本地偏好不影响主输入框。 */ }

      function usePreferences() {
        return React.useSyncExternalStore(fn => {
          listeners.add(fn)
          return () => listeners.delete(fn)
        }, () => preferences)
      }
      function save(patch) {
        preferences = { ...preferences, ...patch, uiVersion: 2 }
        try { localStorage.setItem(key, JSON.stringify(preferences)) } catch {}
        for (const notify of listeners) notify()
      }

      function useStatus() {
        return React.useSyncExternalStore(fn => {
          statusListeners.add(fn)
          return () => statusListeners.delete(fn)
        }, () => status)
      }
      function setStatus(text) {
        status = text
        for (const notify of statusListeners) notify()
      }

      // 使用基于当前源根路径或 baseURI 的稳定 API 地址，避免子路由下相对路径 404。
      function apiUrl() {
        try {
          const base = document.querySelector('base')?.href
          if (base) return new URL('api/' + key, base).toString()
        } catch {}
        return '/api/' + key
      }

      async function request(method, payload, signal) {
        const response = await fetch(apiUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ method, payload }),
          signal
        })
        const reply = await response.json()
        if (!response.ok) throw new Error(reply.error || '请求失败')
        return reply.value
      }

      // 按 sessionId 共享悬浮药丸视图状态：由输入框内的控制器统一驱动请求与键盘，dock 插槽纯展示与点击交互，避免重复请求。
      const dockStates = new Map()
      const dockListeners = new Map()
      function setDockState(sessionId, value) {
        if (!sessionId) return
        if (value === null) dockStates.delete(sessionId)
        else dockStates.set(sessionId, value)
        const subs = dockListeners.get(sessionId)
        if (subs) for (const fn of subs) fn()
      }
      function useDockState(sessionId) {
        return React.useSyncExternalStore(
          useCallback(fn => {
            if (!sessionId) return () => {}
            let subs = dockListeners.get(sessionId)
            if (!subs) { subs = new Set(); dockListeners.set(sessionId, subs) }
            subs.add(fn)
            return () => {
              subs.delete(fn)
              if (!subs.size) dockListeners.delete(sessionId)
            }
          }, [sessionId]),
          () => (sessionId ? dockStates.get(sessionId) ?? null : null)
        )
      }

      // 跨模式切换或切会话再切回时保留本轮已生成的候选，不重复消耗额度。
      const sessionMemory = new Map()
      function rememberSession(sessionId, snapshot) {
        if (!sessionId) return
        if (sessionMemory.size > 64 && !sessionMemory.has(sessionId)) {
          const oldest = sessionMemory.keys().next().value
          if (oldest) sessionMemory.delete(oldest)
        }
        sessionMemory.set(sessionId, snapshot)
      }

      const catalogListeners = new Set()
      function notifyCatalog() {
        for (const notify of catalogListeners) notify()
      }
      ctx.inject(['remote'], child => {
        try {
          for (const event of ['llm/adapters-updated', 'llm/models-updated', 'settings/document-updated', 'credentials/record-updated', 'credentials/reference-updated']) {
            child.remote.$on(event, notifyCatalog)
          }
        } catch { /* 宿主未提供事件转发时，退回到打开设置或窗口聚焦时刷新。 */ }
      })

      const normalizeSpaces = value => String(value || '').replace(/\u00a0/gu, ' ')
      const foldText = text => normalizeSpaces(text).normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ')

      // 按原文位置切后缀，避免全角符号、大小写和空白差异导致多插或漏插。
      function suffix(full, draft) {
        if (!full || !draft) return ''
        const prefix = foldText(draft)
        if (!prefix || !foldText(full).startsWith(prefix)) return ''
        let end = 0
        for (const char of full) {
          end += char.length
          if (foldText(full.slice(0, end)) === prefix) {
            const rest = full.slice(end)
            return /\s$/u.test(normalizeSpaces(draft)) ? rest.trimStart() : rest
          }
        }
        return ''
      }

      // 仅在光标位于可编辑纯文本末尾时接管按键；兼容 Lexical 末尾空格渲染为 \u00a0，避开引用芯片与输入法组合。
      function atEnd(editor, draft, input) {
        if (!editor || editor.getAttribute('contenteditable') !== 'true' || editor.getAttribute('aria-disabled') === 'true') return false
        if (editor.hasAttribute('data-composer-composing')) return false
        if (input?.occurrences?.length || input?.quotes?.length) return false
        const domText = normalizeSpaces(editor.textContent)
        const cleanDraft = normalizeSpaces(draft)
        if (!cleanDraft) return !domText.trim()
        const sel = window.getSelection()
        if (!sel?.isCollapsed || !sel.rangeCount || !editor.contains(sel.anchorNode) || domText !== cleanDraft) return false
        const range = sel.getRangeAt(0).cloneRange()
        range.selectNodeContents(editor)
        range.setStart(sel.anchorNode, sel.anchorOffset)
        return !normalizeSpaces(range.toString())
      }

      const words = new Intl.Segmenter('zh', { granularity: 'word' })

      // 精致的 SVG 图标组件集
      function AssistantIcon({ size = 16, active }) {
        return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': true, 'data-assistant-icon': true },
          h('path', { d: 'M12 4H6a3.5 3.5 0 0 0-3.5 3.5V15A3.5 3.5 0 0 0 6 18.5H7V22l5-3.5h5a3.5 3.5 0 0 0 3.5-3.5v-2.5 M7 10h4 M7 14h8' }),
          h('path', { d: 'M18 1.5Q18.7 5.8 23 6.5Q18.7 7.2 18 11.5Q17.3 7.2 13 6.5Q17.3 5.8 18 1.5Z',
            strokeWidth: 1.5, fill: active ? 'currentColor' : 'none' }))
      }

      function SparkleGlyph({ size = 13, spin = false }) {
        return h('svg', {
          width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
          className: spin ? 'pa-spin' : undefined
        },
          h('path', {
            d: 'M8 1.2C8.45 4.85 11.15 7.55 14.8 8C11.15 8.45 8.45 11.15 8 14.8C7.55 11.15 4.85 8.45 1.2 8C4.85 7.55 7.55 4.85 8 1.2Z',
            fill: 'currentColor'
          }))
      }

      function RefreshGlyph({ size = 12, spin = false }) {
        return h('svg', {
          width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
          className: spin ? 'pa-spin' : undefined
        },
          h('path', { d: 'M13.5 8a5.5 5.5 0 1 1-1.35-3.6' }),
          h('path', { d: 'M13.5 2.4v2.6h-2.6' }))
      }

      function SendUpGlyph({ size = 12 }) {
        return h('svg', {
          width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.85, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
        },
          h('path', { d: 'M8 12.8V3.5' }),
          h('path', { d: 'M4.1 7.2L8 3.3l3.9 3.9' }))
      }

      function CloseGlyph({ size = 11 }) {
        return h('svg', {
          width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.75, strokeLinecap: 'round', 'aria-hidden': true
        },
          h('path', { d: 'M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6' }))
      }

      function ChevronGlyph({ dir = 'left', size = 11 }) {
        const d = dir === 'left' ? 'M9.6 3.8L5.4 8l4.2 4.2' : 'M6.4 3.8L10.6 8l-4.2 4.2'
        return h('svg', {
          width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
        }, h('path', { d }))
      }

      // ───────────────────────── 可拖动 / 可切换形态的悬浮药丸 ─────────────────────────
      const floatLayoutKey = key + ':float-layout'
      const floatLayoutVersion = 2
      const pillFormNames = { capsule: '胶囊', ball: '圆球', card: '卡片' }
      const pillForms = ['capsule', 'ball', 'card']

      function readFloatLayout() {
        try {
          const raw = JSON.parse(localStorage.getItem(floatLayoutKey) || 'null')
          if (raw && typeof raw === 'object') {
            // v1 没有版本号：旧的“解锁自由坐标”全部迁移到新版默认（自动吸附输入框上沿并锁定）。
            const current = raw.version === floatLayoutVersion
            const locked = current ? raw.locked !== false : true
            const layout = { form: pillForms.includes(raw.form) ? raw.form : 'capsule', locked }
            // 只有解锁后的自由拖动位置才持久化；锁定态始终自动识别输入框，不能沿用旧坐标。
            if (current && !locked && Number.isFinite(raw.x) && Number.isFinite(raw.y)) { layout.x = raw.x; layout.y = raw.y }
            return layout
          }
        } catch { /* 损坏的悬浮布局不影响主输入框。 */ }
        return { form: 'capsule', locked: true }
      }
      function writeFloatLayout(layout) {
        try { localStorage.setItem(floatLayoutKey, JSON.stringify({ ...layout, version: floatLayoutVersion })) } catch {}
      }
      function findActiveComposerCard() {
        try {
          const cards = Array.from(document.querySelectorAll('[data-composer-card]')).filter(el => {
            if (!el.getClientRects().length) return false
            const r = el.getBoundingClientRect()
            return r.width > 80 && r.height > 20 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
          })
          return cards[cards.length - 1] || null
        } catch { return null }
      }
      function clampFloatPos(x, y, width, height) {
        const margin = 6
        const maxX = Math.max(margin, window.innerWidth - width - margin)
        const maxY = Math.max(margin, window.innerHeight - height - margin)
        return { x: Math.min(Math.max(x, margin), maxX), y: Math.min(Math.max(y, margin), maxY) }
      }
      // 默认锚点：水平居中于输入卡片，垂直以“药丸中心”跨在输入卡片上边框略偏上 2px 处。
      // 视觉上像一颗扣在输入卡片顶边的胶囊：上半露出、下半压住上边框，不遮挡输入区与 placeholder。
      function anchorFloatPos(width, height) {
        const card = findActiveComposerCard()
        if (!card) return clampFloatPos((window.innerWidth - width) / 2, window.innerHeight - height - 150, width, height)
        const cr = card.getBoundingClientRect()
        const y = cr.top - height / 2 - 2
        return clampFloatPos(cr.left + cr.width / 2 - width / 2, y, width, height)
      }
      function GripGlyph() {
        const dots = [[5, 4], [11, 4], [5, 8], [11, 8], [5, 12], [11, 12]]
        return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'currentColor', 'aria-hidden': true },
          dots.map(([cx, cy], i) => h('circle', { key: i, cx, cy, r: 1.3 })))
      }
      function ShapeGlyph({ size = 12 }) {
        return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
          h('rect', { x: 2.2, y: 4.2, width: 11.6, height: 7.6, rx: 3.8 }),
          h('circle', { cx: 5.2, cy: 8, r: 1.15, fill: 'currentColor', stroke: 'none' }))
      }
      function PinGlyph({ size = 12, active = false }) {
        return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: active ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          h('path', { d: 'M5.1 2.5h5.8l-.8 3 2.2 2.2v1.1H3.7V7.7l2.2-2.2-.8-3Z' }),
          h('path', { d: 'M8 9.1v4.6', fill: 'none' }))
      }
      // 设置弹窗、确认框、灯箱等模态层打开时，悬浮药丸必须让位。
      // 药丸 Portal 在 body 的最上层；若只看输入框是否可见，它会错误地浮在遮罩和弹窗之上。
      function hasBlockingModal() {
        try {
          const nodes = document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], [data-shortcut-modal]')
          for (const el of nodes) {
            if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') continue
            const style = window.getComputedStyle(el)
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue
            if (!el.getClientRects().length) continue
            const rect = el.getBoundingClientRect()
            if (rect.width > 0 && rect.height > 0) return true
          }
        } catch { /* 检测失败时保持原行为，不影响药丸自身交互。 */ }
        return false
      }

      // 悬浮药丸 Portal 到 body：不再受 dock 行位置/溢出裁切限制，可在整个视口内任意拖动。
      function FloatingPillDock({ sessionId }) {
        const state = useDockState(sessionId)
        const [modalOpen, setModalOpen] = useState(() => hasBlockingModal())
        const visible = Boolean(state && state.visible) && !modalOpen
        const initialLayoutRef = useRef(null)
        if (initialLayoutRef.current === null) initialLayoutRef.current = readFloatLayout()
        const [form, setForm] = useState(initialLayoutRef.current.form || 'capsule')
        const [freePos, setFreePos] = useState(() => {
          const l = initialLayoutRef.current
          return Number.isFinite(l.x) && Number.isFinite(l.y) ? { x: l.x, y: l.y } : null
        })
        const [anchorPos, setAnchorPos] = useState(null)
        const [dragging, setDragging] = useState(false)
        const [locked, setLocked] = useState(initialLayoutRef.current.locked !== false)
        const layerRef = useRef(null)
        const dragRef = useRef(null)
        const suppressClickRef = useRef(false)
        const pendingCenterRef = useRef(null)
        const freePosRef = useRef(freePos)
        const formRef = useRef(form)
        const lockedRef = useRef(locked)
        const positionRef = useRef(null)
        const freeMode = freePos !== null
        const position = freePos ?? anchorPos
        freePosRef.current = freePos
        formRef.current = form
        lockedRef.current = locked
        positionRef.current = position

        // 监听宿主弹窗的挂载/卸载与可见性变化：模态层一出现就隐藏药丸，关闭后原地恢复。
        useEffect(() => {
          let raf = 0
          const check = () => {
            const next = hasBlockingModal()
            setModalOpen(prev => prev === next ? prev : next)
          }
          const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; check() }) }
          check()
          const observer = typeof MutationObserver !== 'undefined'
            ? new MutationObserver(schedule)
            : null
          if (observer) observer.observe(document.body, {
            childList: true, subtree: true, attributes: true,
            attributeFilter: ['role', 'aria-modal', 'aria-hidden', 'hidden', 'style', 'class']
          })
          window.addEventListener('resize', schedule)
          return () => {
            if (raf) cancelAnimationFrame(raf)
            if (observer) observer.disconnect()
            window.removeEventListener('resize', schedule)
          }
        }, [])

        const cycleForm = useCallback(() => {
          const current = formRef.current
          const next = pillForms[(pillForms.indexOf(current) + 1) % pillForms.length]
          const rect = layerRef.current ? layerRef.current.getBoundingClientRect() : null
          const free = freePosRef.current
          if (free && rect) pendingCenterRef.current = { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 }
          setForm(next)
        }, [])
        const resetPosition = useCallback(() => {
          if (lockedRef.current) return
          pendingCenterRef.current = null
          freePosRef.current = null
          setFreePos(null)
          writeFloatLayout({ form: formRef.current, locked: false })
        }, [])

        // 保持形态改动与位置同步写入本地；布局只影响显示，不请求模型、不改草稿。
        useEffect(() => {
          const free = freePosRef.current
          const layout = { form, locked: lockedRef.current }
          if (free) { layout.x = free.x; layout.y = free.y }
          writeFloatLayout(layout)
        }, [form])

        // 药丸上的图钉是「位置固定键」：固定态自动识别并吸附当前输入框（默认锁定在输入框处）；
        // 解锁后才允许自由拖动，重新固定会再次吸附输入框并禁用拖动。
        const toggleLock = useCallback(() => {
          const next = !lockedRef.current
          dragRef.current = null
          setDragging(false)
          pendingCenterRef.current = null
          const rect = layerRef.current ? layerRef.current.getBoundingClientRect() : null
          const layout = { form: formRef.current, locked: next }
          if (next) {
            lockedRef.current = true
            setLocked(true)
            freePosRef.current = null
            setFreePos(null)
            if (rect) setAnchorPos(anchorFloatPos(rect.width, rect.height))
          } else {
            lockedRef.current = false
            setLocked(false)
            if (rect) {
              const p = clampFloatPos(rect.left, rect.top, rect.width, rect.height)
              freePosRef.current = p
              setFreePos(p)
              layout.x = p.x
              layout.y = p.y
            }
          }
          writeFloatLayout(layout)
        }, [])

        useLayoutEffect(() => {
          if (!visible) return
          const layer = layerRef.current
          if (!layer) return
          let observedCard = findActiveComposerCard()
          let raf = 0
          let retryTimer = 0
          const apply = () => {
            const rect = layer.getBoundingClientRect()
            const w = rect.width || layer.offsetWidth
            const h = rect.height || layer.offsetHeight
            if (!w || !h) return
            const free = freePosRef.current
            if (free) {
              const pc = pendingCenterRef.current
              let target
              if (pc) {
                pendingCenterRef.current = null
                target = clampFloatPos(pc.cx - w / 2, pc.cy - h / 2, w, h)
              } else {
                target = clampFloatPos(free.x, free.y, w, h)
              }
              if (pc || Math.abs(target.x - free.x) > 0.5 || Math.abs(target.y - free.y) > 0.5) {
                freePosRef.current = target
                setFreePos(target)
              }
            } else {
              const target = anchorFloatPos(w, h)
              setAnchorPos(prev => prev && Math.abs(prev.x - target.x) < 0.5 && Math.abs(prev.y - target.y) < 0.5 ? prev : target)
            }
          }
          const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; apply() }) }
          apply()
          const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
          if (ro) {
            ro.observe(layer)
            if (observedCard) ro.observe(observedCard)
            else {
              // 输入框尚未挂载/切换会话时短暂重试，一旦识别到就持续跟随它的位置与尺寸变化。
              retryTimer = window.setInterval(() => {
                const found = findActiveComposerCard()
                if (!found) return
                observedCard = found
                ro.observe(found)
                window.clearInterval(retryTimer)
                retryTimer = 0
                schedule()
              }, 250)
            }
          }
          window.addEventListener('resize', schedule)
          window.addEventListener('scroll', schedule, true)
          return () => {
            if (raf) cancelAnimationFrame(raf)
            if (retryTimer) window.clearInterval(retryTimer)
            if (ro) ro.disconnect()
            window.removeEventListener('resize', schedule)
            window.removeEventListener('scroll', schedule, true)
          }
        }, [visible, form, freeMode, state?.mode, state?.text, state?.items?.length, state?.failed])

        const onPointerDown = e => {
          if (lockedRef.current) return
          if (e.pointerType === 'mouse' && e.button !== 0) return
          const p = positionRef.current
          if (!p) return
          dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, originX: p.x, originY: p.y, moved: false }
        }
        const onPointerMove = e => {
          if (lockedRef.current) return
          const d = dragRef.current
          if (!d || d.pointerId !== e.pointerId) return
          const dx = e.clientX - d.startX
          const dy = e.clientY - d.startY
          if (!d.moved) {
            if (Math.hypot(dx, dy) < 4) return
            d.moved = true
            suppressClickRef.current = true
            setDragging(true)
            try { layerRef.current?.setPointerCapture(e.pointerId) } catch {}
          }
          const rect = layerRef.current ? layerRef.current.getBoundingClientRect() : null
          const target = clampFloatPos(d.originX + dx, d.originY + dy, rect?.width || 0, rect?.height || 0)
          freePosRef.current = target
          setFreePos(target)
          e.preventDefault()
        }
        const endDrag = e => {
          const d = dragRef.current
          if (!d || (e && e.pointerId !== d.pointerId)) return
          dragRef.current = null
          if (!d.moved) return
          setDragging(false)
          try { layerRef.current?.releasePointerCapture(d.pointerId) } catch {}
          const p = freePosRef.current
          if (p) writeFloatLayout({ form: formRef.current, x: p.x, y: p.y, locked: false })
          window.setTimeout(() => { suppressClickRef.current = false }, 120)
        }
        const onClickCapture = e => {
          if (!suppressClickRef.current) return
          e.preventDefault()
          e.stopPropagation()
          suppressClickRef.current = false
        }

        if (!state || !state.visible) return null
        const stopFocusLoss = e => { e.preventDefault() }
        const formClass = 'pa-form-' + form
        const nextForm = pillForms[(pillForms.indexOf(form) + 1) % pillForms.length]
        const grip = h('span', {
          className: 'pa-drag-grip',
          title: locked ? '位置已固定；点击图钉解锁后可拖动' : '按住拖动到任意位置；双击复位到输入框上方',
          'aria-hidden': true,
          onDoubleClick: e => {
            if (lockedRef.current) return
            e.preventDefault(); e.stopPropagation(); resetPosition()
          }
        }, h(GripGlyph))
        const shapeButton = h('button', {
          type: 'button', className: 'pa-pill-iconbtn pa-pill-shape',
          onMouseDown: stopFocusLoss, onClick: cycleForm,
          title: '改变形态：' + pillFormNames[form] + ' → ' + pillFormNames[nextForm],
          'aria-label': '改变悬浮药丸形态，当前' + pillFormNames[form]
        }, h(ShapeGlyph))
        const pinButton = h('button', {
          type: 'button',
          className: 'pa-pill-iconbtn pa-pill-pin' + (locked ? ' is-active' : ''),
          'aria-pressed': Boolean(locked),
          onMouseDown: stopFocusLoss,
          onClick: toggleLock,
          title: locked ? '位置已固定，不能拖动（点击图钉解锁）' : '固定当前位置（点击后胶囊不再移动）',
          'aria-label': locked ? '解锁药丸位置，允许拖动' : '固定药丸位置，禁止拖动'
        }, h(PinGlyph, { active: locked }))
        const isPills = state.mode === 'pills'
        const failedNoText = Boolean(state.failed && !state.items?.length && !state.text)
        let body = null

        if (failedNoText) {
          if (form === 'ball') {
            body = h('div', { className: 'pa-pill pa-pill-orb pa-pill-failed', role: 'group', 'aria-label': '下一句提示词建议' },
              h('div', { className: 'pa-pill-popover', 'aria-hidden': true }, state.busy ? '正在重新预测…' : '预测未完成，点此重试'),
              h('button', {
                type: 'button', className: 'pa-pill-main pa-orb-main', onMouseDown: stopFocusLoss, onClick: state.onRetry,
                title: '点击或按 ↓ 重新请求预测', 'aria-label': state.busy ? '正在重新预测' : '重新预测'
              }, h('span', { className: 'pa-pill-badge pa-pill-badge-warn' }, state.busy ? h(SparkleGlyph, { size: 13, spin: true }) : '!')),
              h('div', { className: 'pa-pills-tools pa-orb-tools' },
                h('button', {
                  type: 'button', className: 'pa-pill-iconbtn', disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.onRetry, title: '重试 (↓)', 'aria-label': '重试预测'
                }, h(RefreshGlyph, { spin: state.busy })),
                shapeButton,
                pinButton,
                h('button', {
                  type: 'button', className: 'pa-pill-iconbtn pa-pill-close',
                  onMouseDown: stopFocusLoss, onClick: state.onDismiss, title: '收起 (Esc)', 'aria-label': '收起提示'
                }, h(CloseGlyph))))
          } else {
            body = h('div', { className: 'pa-pill pa-pill-failed' },
              grip,
              h('span', { className: 'pa-pill-badge pa-pill-badge-warn' }, '!'),
              h('button', {
                type: 'button', className: 'pa-pill-main', onMouseDown: stopFocusLoss, onClick: state.onRetry,
                title: '点击或按 ↓ 重新请求预测'
              }, h('span', { className: 'pa-pill-text' }, state.busy ? '正在重新预测…' : '预测未完成，点此重试')),
              h('span', { className: 'pa-pill-sep' }),
              h('div', { className: 'pa-pill-actions' },
                h('button', {
                  type: 'button', className: 'pa-pill-iconbtn', disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.onRetry, title: '重试 (↓)', 'aria-label': '重试预测'
                }, h(RefreshGlyph, { spin: state.busy })),
                shapeButton,
                pinButton,
                h('button', {
                  type: 'button', className: 'pa-pill-iconbtn pa-pill-close',
                  onMouseDown: stopFocusLoss, onClick: state.onDismiss, title: '收起 (Esc)', 'aria-label': '收起提示'
                }, h(CloseGlyph))))
          }
        } else if (state.idle) {
          // 常驻模式：当前没有可采纳的建议（回答中、等待预测或正在打字但尚无续写）时，
          // 仍保留轻量悬浮手柄；可继续拖动、切换形态，不拦截键盘，也不显示可采纳文案。
          const idleLabel = state.label || '等待下一句建议'
          if (form === 'ball') {
            body = h('div', { className: 'pa-pill pa-pill-orb pa-pill-idle', role: 'status', 'aria-label': idleLabel },
              h('div', { className: 'pa-pill-popover', 'aria-hidden': true }, idleLabel),
              h('div', { className: 'pa-pill-main pa-orb-main' },
                h('span', { className: 'pa-pill-badge' }, h(SparkleGlyph, { size: 15, spin: state.busy }))),
              h('div', { className: 'pa-pills-tools pa-orb-tools' }, shapeButton, pinButton))
          } else {
            body = h('div', {
              className: 'pa-pill pa-pill-idle' + (form === 'card' ? ' pa-pill-single' : ''),
              role: 'status', 'aria-live': 'polite'
            },
              grip,
              h('span', { className: 'pa-pill-badge' }, h(SparkleGlyph, { size: 12, spin: state.busy })),
              h('span', { className: 'pa-pill-text' }, idleLabel),
              h('span', { className: 'pa-pill-sep' }),
              h('div', { className: 'pa-pill-actions' }, shapeButton, pinButton))
          }
        } else if (isPills) {
          const items = state.items || []
          if (items.length) {
            body = h('div', { className: 'pa-pills-row', role: 'group', 'aria-label': '下一句提示词建议' },
              items.map((itemText, idx) => {
                const isPrimary = idx === state.activePill
                const longText = itemText.length > 32
                return h('div', {
                  key: idx + ':' + itemText,
                  className: 'pa-pill pa-pill-item' + (isPrimary ? ' is-active' : ''),
                  onMouseEnter: () => state.onSelectPill?.(idx)
                },
                  longText && h('div', { className: 'pa-pill-popover', 'aria-hidden': true }, itemText),
                  h('button', {
                    type: 'button',
                    className: 'pa-pill-main',
                    onMouseDown: stopFocusLoss,
                    onClick: () => state.onAcceptItem(itemText, false),
                    'aria-label': '填入草稿：' + itemText
                  },
                    h('span', { className: 'pa-pill-idx' }, idx === 0 ? h(SparkleGlyph, { size: 11, spin: state.busy && idx === 0 }) : String(idx + 1)),
                    h('span', { className: 'pa-pill-text' }, itemText),
                    isPrimary && state.showKeys && h('kbd', { className: 'pa-pill-kbd' }, state.acceptKey)),
                  state.directSendBtn && h('button', {
                    type: 'button',
                    className: 'pa-pill-send',
                    onMouseDown: stopFocusLoss,
                    onClick: () => state.onAcceptItem(itemText, true),
                    title: '直接发送这条建议',
                    'aria-label': '直接发送：' + itemText
                  }, h(SendUpGlyph, { size: 11 })))
              }),
              h('div', { className: 'pa-pills-tools' },
                state.totalBatches > 1 && h('button', {
                  type: 'button', className: 'pa-pill-mini', disabled: state.busy || state.batchIndex <= 0,
                  onMouseDown: stopFocusLoss, onClick: state.onPrev, title: '上一组 (↑)', 'aria-label': '上一组建议'
                }, h(ChevronGlyph, { dir: 'left' })),
                state.totalBatches > 1 && h('span', { className: 'pa-pill-counter' }, (state.batchIndex + 1) + '/' + state.totalBatches),
                state.totalBatches > 1 && state.batchIndex + 1 < state.totalBatches && h('button', {
                  type: 'button', className: 'pa-pill-mini', disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.onNext, title: '下一组 (↓)', 'aria-label': '下一组建议'
                }, h(ChevronGlyph, { dir: 'right' })),
                (state.canReroll || state.failed) && h('button', {
                  type: 'button', className: 'pa-pill-mini' + (state.failed ? ' is-warn' : ''), disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.failed ? state.onRetry : state.onNext,
                  title: state.failed ? '换一批失败，点此重试' : '换一批建议', 'aria-label': '换一批建议'
                }, h(RefreshGlyph, { size: 11, spin: state.busy })),
                pinButton,
                h('button', {
                  type: 'button', className: 'pa-pill-mini pa-pill-close',
                  onMouseDown: stopFocusLoss, onClick: state.onDismiss, title: '忽略本轮建议 (Esc)', 'aria-label': '忽略建议'
                }, h(CloseGlyph, { size: 10 }))))
          }
        } else if (state.text) {
          if (form === 'ball') {
            body = h('div', { className: 'pa-pill pa-pill-single pa-pill-orb', role: 'group', 'aria-label': '下一句提示词建议' },
              h('div', { className: 'pa-pill-popover', 'aria-hidden': true }, state.text),
              h('button', {
                type: 'button', className: 'pa-pill-main pa-orb-main', onMouseDown: stopFocusLoss,
                onClick: () => state.onAcceptItem(state.text, false),
                title: '点击采纳建议；悬停显示操作；按住可拖动',
                'aria-label': '填入输入框草稿：' + state.text
              }, h('span', { className: 'pa-pill-badge' }, h(SparkleGlyph, { size: 15, spin: state.busy }))),
              h('div', { className: 'pa-pills-tools pa-orb-tools' },
                state.total > 1 && h('button', {
                  type: 'button', className: 'pa-pill-iconbtn', disabled: state.busy || state.index <= 0,
                  onMouseDown: stopFocusLoss, onClick: state.onPrev, title: '上一条 (↑)', 'aria-label': '上一条建议'
                }, h(ChevronGlyph, { dir: 'left' })),
                state.total > 1 && h('span', { className: 'pa-pill-counter' }, (state.index + 1) + '/' + state.total),
                state.total > 1 && state.index + 1 < state.total && h('button', {
                  type: 'button', className: 'pa-pill-iconbtn', disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.onNext, title: '下一条 (↓)', 'aria-label': '下一条建议'
                }, h(ChevronGlyph, { dir: 'right' })),
                (state.canReroll || state.failed) && h('button', {
                  type: 'button', className: 'pa-pill-iconbtn' + (state.failed ? ' is-warn' : ''), disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.failed ? state.onRetry : state.onNext,
                  title: state.failed ? '重试生成 (↓)' : '换一条建议 (↓)', 'aria-label': state.failed ? '重试生成' : '换一条建议'
                }, h(RefreshGlyph, { size: 12, spin: state.busy })),
                state.directSendBtn && h('button', {
                  type: 'button', className: 'pa-pill-send', disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: () => state.onAcceptItem(state.text, true),
                  title: '直接发送', 'aria-label': '直接发送当前建议'
                }, h(SendUpGlyph, { size: 11 })),
                shapeButton,
                pinButton,
                h('button', {
                  type: 'button', className: 'pa-pill-iconbtn pa-pill-close',
                  onMouseDown: stopFocusLoss, onClick: state.onDismiss,
                  title: '忽略建议 (Esc)', 'aria-label': '忽略本轮建议'
                }, h(CloseGlyph, { size: 11 }))))
          } else {
            const longText = state.text.length > 36
            body = h('div', { className: 'pa-pill pa-pill-single', role: 'group', 'aria-label': '下一句提示词建议' },
              grip,
              longText && h('div', { className: 'pa-pill-popover', 'aria-hidden': true }, state.text),
              h('button', {
                type: 'button',
                className: 'pa-pill-main',
                onMouseDown: stopFocusLoss,
                onClick: () => state.onAcceptItem(state.text, false),
                'aria-label': '填入输入框草稿：' + state.text
              },
                h('span', { className: 'pa-pill-badge' }, h(SparkleGlyph, { size: 12, spin: state.busy })),
                h('span', { className: 'pa-pill-text' }, state.busy ? '正在换一条…' : state.text),
                !state.busy && state.showKeys && h('kbd', { className: 'pa-pill-kbd' }, state.acceptKey)),
              h('span', { className: 'pa-pill-sep' }),
              h('div', { className: 'pa-pill-actions' },
                state.total > 1 && h('button', {
                  type: 'button', className: 'pa-pill-iconbtn', disabled: state.busy || state.index <= 0,
                  onMouseDown: stopFocusLoss, onClick: state.onPrev, title: '上一条 (↑)', 'aria-label': '上一条建议'
                }, h(ChevronGlyph, { dir: 'left' })),
                state.total > 1 && h('span', { className: 'pa-pill-counter' }, (state.index + 1) + '/' + state.total),
                state.total > 1 && state.index + 1 < state.total && h('button', {
                  type: 'button', className: 'pa-pill-iconbtn', disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.onNext, title: '下一条 (↓)', 'aria-label': '下一条建议'
                }, h(ChevronGlyph, { dir: 'right' })),
                (state.canReroll || state.failed) && h('button', {
                  type: 'button', className: 'pa-pill-iconbtn' + (state.failed ? ' is-warn' : ''), disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: state.failed ? state.onRetry : state.onNext,
                  title: state.failed ? '重试生成 (↓)' : '换一条建议 (↓)', 'aria-label': state.failed ? '重试生成' : '换一条建议'
                }, h(RefreshGlyph, { size: 12, spin: state.busy })),
                state.directSendBtn && h('button', {
                  type: 'button', className: 'pa-pill-send', disabled: state.busy,
                  onMouseDown: stopFocusLoss, onClick: () => state.onAcceptItem(state.text, true),
                  title: '直接发送', 'aria-label': '直接发送当前建议'
                }, h(SendUpGlyph, { size: 11 })),
                shapeButton,
                pinButton,
                h('button', {
                  type: 'button', className: 'pa-pill-iconbtn pa-pill-close',
                  onMouseDown: stopFocusLoss, onClick: state.onDismiss,
                  title: '忽略建议 (Esc)', 'aria-label': '忽略本轮建议'
                }, h(CloseGlyph, { size: 11 }))))
          }
        }
        if (!body) return null
        const toolsUp = Boolean(position && position.y + 96 > window.innerHeight)
        const style = position
          ? { left: Math.round(position.x) + 'px', top: Math.round(position.y) + 'px' }
          : { left: '0px', top: '0px', visibility: 'hidden' }
        return ReactDOM.createPortal(
          h('div', {
            ref: layerRef,
            className: 'pa-float-layer ' + formClass + (dragging ? ' is-dragging' : '') + (locked ? ' is-locked' : '') + (toolsUp ? ' pa-tools-up' : ''),
            'data-prompt-hint': state.mode,
            'data-pa-form': form,
            style,
            onPointerDown,
            onPointerMove,
            onPointerUp: endDrag,
            onPointerCancel: endDrag,
            onClickCapture
          }, body),
          document.body)
      }

      // 核心控制器 + 框内光标后灰字补全层（挂载在 conversation.input.overlay，紧邻当前卡片编辑器）
      function OverlayController({ sessionId, useInput, useSession, inputActions, prefs }) {
        const input = useInput(state => state)
        const running = useSession(state => state.running)
        const removed = useSession(state => state.removed)
        const marker = useRef(null)
        const composingUntil = useRef(0)
        const manualRequest = useRef(false)
        const remembered = sessionMemory.get(sessionId)

        const [history, setHistory] = useState([])
        // 单颗药丸 / 框内灰字候选状态机（hostSlot 与 settledSlot 分离，彻底消除 null 返回死循环与重复追加）
        const [options, setOptions] = useState(() => remembered?.options ?? [])
        const [index, setIndex] = useState(() => remembered?.index ?? 0)
        const [hostSlot, setHostSlot] = useState(() => remembered?.hostSlot ?? 0)
        const [settledSlot, setSettledSlot] = useState(() => remembered?.settledSlot ?? -1)
        const [busySingle, setBusySingle] = useState(false)
        const [failedSingle, setFailedSingle] = useState(false)
        const [retrySingle, setRetrySingle] = useState(0)

        // 多颗并排药丸候选状态机
        const [batches, setBatches] = useState(() => remembered?.batches ?? [])
        const [batchIndex, setBatchIndex] = useState(() => remembered?.batchIndex ?? 0)
        const [batchSlot, setBatchSlot] = useState(() => remembered?.batchSlot ?? 0)
        const [settledBatchSlot, setSettledBatchSlot] = useState(() => remembered?.settledBatchSlot ?? -1)
        const [activePill, setActivePill] = useState(0)
        const [busyBatch, setBusyBatch] = useState(false)
        const [failedBatch, setFailedBatch] = useState(false)
        const [retryBatch, setRetryBatch] = useState(0)

        // 打字补全与编辑器状态
        const [tail, setTail] = useState('')
        const [blocked, setBlocked] = useState(null)
        const [caret, setCaret] = useState(false)
        const [editorEditable, setEditorEditable] = useState(true)
        const [typed, setTyped] = useState(false)
        const [composing, setComposing] = useState(false)

        useEffect(() => {
          rememberSession(sessionId, {
            options, index, hostSlot, settledSlot,
            batches, batchIndex, batchSlot, settledBatchSlot
          })
        }, [sessionId, options, index, hostSlot, settledSlot, batches, batchIndex, batchSlot, settledBatchSlot])

        const draft = input?.draft || ''
        const cardOf = () => marker.current?.closest('[data-composer-card]')
        const editorOf = () => (cardOf() ?? marker.current?.closest('[data-conversation-session]'))?.querySelector('[data-composer-input]')
        const triggerMenuOpen = () => Boolean(cardOf()?.querySelector('[data-trigger-menu]'))

        const idle = !running && !removed && input?.phase === 'plain' && !input?.attachmentIds?.length && !input?.queue?.length
        const available = idle && editorEditable && !composing && blocked !== draft &&
          (!draft || (caret && !input?.occurrences?.length && !input?.quotes?.length && draft.length <= 240 && !/[\r\n]|^\s*[\/@]/u.test(draft)))

        const basePayload = {
          sessionId,
          provider: prefs.provider,
          model: prefs.model,
          depth: prefs.depth,
          timeout: prefs.timeout,
          length: prefs.length,
          guidance: prefs.guidance
        }

        // 同步编辑器可编辑性、光标位置与输入法状态（保留 20ms 闭合保护窗口，防止 IME 回车/Esc 误触）
        useLayoutEffect(() => {
          const editor = editorOf()
          if (!editor) return
          const check = () => {
            const canEdit = editor.getAttribute('contenteditable') === 'true' && editor.getAttribute('aria-disabled') !== 'true'
            setEditorEditable(canEdit)
            setCaret(canEdit && atEnd(editor, draft, input))
          }
          const edit = () => setTyped(true)
          const start = () => { composingUntil.current = Infinity; setComposing(true) }
          const end = () => {
            composingUntil.current = Date.now() + 20
            setComposing(false)
            check()
          }
          check()
          const attrObserver = new MutationObserver(check)
          attrObserver.observe(editor, { attributes: true, attributeFilter: ['contenteditable', 'aria-disabled', 'data-composer-composing'] })
          document.addEventListener('selectionchange', check)
          editor.addEventListener('beforeinput', edit, true)
          editor.addEventListener('compositionstart', start)
          editor.addEventListener('compositionend', end)
          return () => {
            attrObserver.disconnect()
            document.removeEventListener('selectionchange', check)
            editor.removeEventListener('beforeinput', edit, true)
            editor.removeEventListener('compositionstart', start)
            editor.removeEventListener('compositionend', end)
          }
        }, [draft, idle, input?.occurrences?.length, input?.quotes?.length])

        // 读取本会话用户单行历史，供本地零延迟前缀补全
        useEffect(() => {
          if (!prefs.history || running) return
          const abort = new AbortController()
          request('history', { sessionId }, abort.signal).then(rows => {
            if (Array.isArray(rows)) setHistory(rows)
          }).catch(() => {})
          return () => abort.abort()
        }, [sessionId, running, prefs.history])

        // 新一轮运行开始时重置本轮候选状态
        useLayoutEffect(() => {
          if (!running) return
          manualRequest.current = false
          setTyped(false)
          dismissed.delete(sessionId)
          setTail('')
          setBlocked(null)
          setOptions([])
          setIndex(0)
          setHostSlot(0)
          setSettledSlot(-1)
          setFailedSingle(false)
          setBatches([])
          setBatchIndex(0)
          setBatchSlot(0)
          setSettledBatchSlot(-1)
          setActivePill(0)
          setFailedBatch(false)
        }, [running, sessionId])

        // 单条预测请求（用于「单颗悬浮药丸」和「仅框内灰字」模式）
        useEffect(() => {
          if (running || prefs.mode === 'pills') return
          if (!prefs.followUp || !available || draft) return
          const maxSlot = hostSlot === 0 ? 0 : prefs.swaps
          if (hostSlot <= settledSlot || failedSingle || hostSlot > maxSlot) return
          const targetSlot = hostSlot
          const isManual = manualRequest.current
          manualRequest.current = false
          const abort = new AbortController()
          setBusySingle(true)
          request('predict', { ...basePayload, index: targetSlot, manual: isManual }, abort.signal).then(result => {
            if (abort.signal.aborted) return
            setFailedSingle(false)
            setSettledSlot(prev => Math.max(prev, targetSlot))
            if (!result || dismissed.get(sessionId) === result.turn) {
              if (targetSlot > 0) setStatus('新候选与已有建议重复，可继续换一条')
              return
            }
            setOptions(old => {
              if (old.some(item => item.text === result.text && item.turn === result.turn)) return old
              const next = [...old, result]
              setIndex(next.length - 1)
              return next
            })
            setStatus('最近一次预测已完成')
          }).catch(() => {
            if (abort.signal.aborted) return
            setFailedSingle(true)
            setStatus('未取得建议，请检查模型配置和响应时间')
          }).finally(() => {
            if (!abort.signal.aborted) setBusySingle(false)
          })
          return () => { abort.abort(); setBusySingle(false) }
        }, [running, prefs.mode, prefs.followUp, prefs.swaps, available, draft, hostSlot, settledSlot, failedSingle, retrySingle])

        // 批量多颗药丸预测请求（用于「多颗并排药丸」模式，单次调用返回 2~3 条）
        useEffect(() => {
          if (running || prefs.mode !== 'pills') return
          if (!prefs.followUp || !available || draft) return
          const maxSlot = batchSlot === 0 ? 0 : prefs.swaps
          if (batchSlot <= settledBatchSlot || failedBatch || batchSlot > maxSlot) return
          const targetSlot = batchSlot
          const isManual = manualRequest.current
          manualRequest.current = false
          const abort = new AbortController()
          setBusyBatch(true)
          request('predictBatch', { ...basePayload, index: targetSlot, count: prefs.pillCount, manual: isManual }, abort.signal).then(result => {
            if (abort.signal.aborted) return
            setFailedBatch(false)
            setSettledBatchSlot(prev => Math.max(prev, targetSlot))
            if (!result?.items?.length || dismissed.get(sessionId) === result.turn) return
            setBatches(old => {
              const next = [...old, result]
              setBatchIndex(next.length - 1)
              setActivePill(0)
              return next
            })
            setStatus('最近一次多候选预测已完成（共 ' + result.items.length + ' 条）')
          }).catch(() => {
            if (abort.signal.aborted) return
            setFailedBatch(true)
            setStatus('未取得建议，请检查模型配置和响应时间')
          }).finally(() => {
            if (!abort.signal.aborted) setBusyBatch(false)
          })
          return () => { abort.abort(); setBusyBatch(false) }
        }, [running, prefs.mode, prefs.followUp, prefs.swaps, prefs.pillCount, available, draft, batchSlot, settledBatchSlot, failedBatch, retryBatch])

        const currentSingle = prefs.followUp ? options[index] : undefined
        const currentBatch = prefs.followUp ? batches[batchIndex] : undefined
        const currentBatchItems = currentBatch?.items ?? []
        const activePromptText = prefs.mode === 'pills'
          ? (currentBatchItems[activePill] ?? currentBatchItems[0] ?? '')
          : (currentSingle?.text ?? '')
        const activeTurn = prefs.mode === 'pills' ? currentBatch?.turn : currentSingle?.turn

        // 打字过程中的框内后缀匹配：优先延续已接收的续写/当前预测建议，再查本会话历史
        const localSuffix = useMemo(() => {
          if (!draft || !available) return ''
          const predictionPool = prefs.mode === 'pills'
            ? currentBatchItems
            : [currentSingle?.text]
          const sources = [
            tail,
            ...predictionPool,
            ...(prefs.history && draft.trim().length >= prefs.historyMin ? history : [])
          ]
          for (const full of sources) {
            if (!full) continue
            const rest = suffix(full, draft)
            if (rest) return rest
          }
          return ''
        }, [draft, available, tail, prefs.mode, currentBatchItems, currentSingle, prefs.history, prefs.historyMin, history])

        // 停顿续写：使用与 suffix 一致的折叠匹配校验 tail，大小写或全半角不同不会误清空重发请求
        useEffect(() => {
          if (!draft || (tail && !suffix(tail, draft))) setTail('')
          if (!typed || !available || !prefs.continueDraft || localSuffix || draft.trim().length < prefs.draftMin) return
          const abort = new AbortController()
          const timer = setTimeout(async () => {
            try {
              const result = await request('continue', { ...basePayload, draft }, abort.signal)
              if (!abort.signal.aborted && result?.text) {
                setTail(draft + result.text)
                setStatus('最近一次停顿续写已完成')
              }
            } catch {
              if (!abort.signal.aborted) setStatus('续写未完成，请检查模型配置和响应时间')
            }
          }, prefs.delay)
          return () => { clearTimeout(timer); abort.abort() }
        }, [typed, available, draft, localSuffix, prefs.continueDraft, prefs.draftMin, prefs.delay, prefs.provider, prefs.model, prefs.depth, prefs.timeout, prefs.guidance, tail])

        useEffect(() => {
          if (!draft) setTyped(false)
          if (blocked !== null && blocked !== draft) setBlocked(null)
        }, [draft])

        // 统一采纳 / 直发动作（供鼠标点击药丸和键盘快捷键共用）
        const focusComposerEnd = useCallback(() => {
          const editor = editorOf()
          if (!editor) return
          editor.focus({ preventScroll: true })
        }, [])

        const clearCurrentTurnSuggestions = useCallback(turnToDismiss => {
          if (turnToDismiss !== undefined) dismissed.set(sessionId, turnToDismiss)
          setOptions([])
          setIndex(0)
          setHostSlot(0)
          setSettledSlot(0)
          setFailedSingle(false)
          setBatches([])
          setBatchIndex(0)
          setBatchSlot(0)
          setSettledBatchSlot(0)
          setActivePill(0)
          setFailedBatch(false)
          setTail('')
        }, [sessionId])

        const acceptFullPrompt = useCallback((promptText, sendNow = false) => {
          if (!promptText || !inputActions) return false
          let applied = false
          if (!draft) {
            applied = inputActions.insertText(promptText, inputActions.captureInsertion())
            if (!applied) {
              inputActions.setDraft(promptText)
              applied = true
            }
          } else {
            inputActions.setDraft(promptText)
            applied = true
          }
          if (!applied) return false
          setTyped(false)
          setBlocked(promptText)
          clearCurrentTurnSuggestions(activeTurn)
          if (sendNow) {
            inputActions.setDraft(promptText)
            setTimeout(() => inputActions.submit(), 0)
          } else {
            focusComposerEnd()
          }
          return true
        }, [inputActions, draft, activeTurn, clearCurrentTurnSuggestions, focusComposerEnd])

        // 常驻药丸在打字时展示“当前草稿 + 框内续写”的合成预览：
        // 点击只补入续写后缀，不覆盖用户已输入的草稿；“直发”发送完整草稿。
        const acceptTypingPreview = useCallback((fullText, sendNow = false) => {
          if (!draft || !fullText || !inputActions || !fullText.startsWith(draft)) return false
          const suffix = fullText.slice(draft.length)
          if (!suffix) return false
          if (sendNow) {
            inputActions.setDraft(fullText)
            setTyped(false)
            setBlocked(fullText)
            setTail('')
            clearCurrentTurnSuggestions(activeTurn)
            setTimeout(() => inputActions.submit(), 0)
            return true
          }
          let applied = false
          try {
            applied = Boolean(inputActions.insertText(suffix, inputActions.captureInsertion()))
          } catch { applied = false }
          if (!applied) {
            inputActions.setDraft(fullText)
            applied = true
          }
          setTyped(false)
          setBlocked(fullText)
          setTail('')
          focusComposerEnd()
          return applied
        }, [inputActions, draft, activeTurn, clearCurrentTurnSuggestions, focusComposerEnd])

        const handleDismissTurn = useCallback(() => {
          setTyped(false)
          setBlocked(draft)
          if (!draft) {
            const hasContent = prefs.mode === 'pills' ? currentBatchItems.length > 0 : Boolean(currentSingle)
            if (hasContent) clearCurrentTurnSuggestions(activeTurn)
            else {
              setFailedSingle(false)
              setFailedBatch(false)
            }
          }
        }, [draft, prefs.mode, currentBatchItems.length, currentSingle, activeTurn, clearCurrentTurnSuggestions])

        const handleNext = useCallback(() => {
          if (prefs.mode === 'pills') {
            if (busyBatch) return
            if (batchIndex + 1 < batches.length) {
              setBatchIndex(batchIndex + 1)
              setActivePill(0)
            } else if (failedBatch) {
              manualRequest.current = true
              setFailedBatch(false)
              setRetryBatch(n => n + 1)
            } else if (prefs.swaps && batchSlot < prefs.swaps) {
              manualRequest.current = true
              setBatchSlot(batchSlot + 1)
            }
            return
          }
          if (busySingle) return
          if (index + 1 < options.length) {
            setIndex(index + 1)
          } else if (failedSingle) {
            manualRequest.current = true
            setFailedSingle(false)
            setRetrySingle(n => n + 1)
          } else if (prefs.swaps && hostSlot < prefs.swaps) {
            manualRequest.current = true
            setHostSlot(hostSlot + 1)
          }
        }, [prefs.mode, prefs.swaps, busyBatch, batchIndex, batches.length, failedBatch, batchSlot, busySingle, index, options.length, failedSingle, hostSlot])

        const handlePrev = useCallback(() => {
          if (prefs.mode === 'pills') {
            if (batchIndex > 0) {
              setBatchIndex(batchIndex - 1)
              setActivePill(0)
            }
            return
          }
          if (index > 0) setIndex(index - 1)
        }, [prefs.mode, batchIndex, index])

        const handleRetry = useCallback(() => {
          manualRequest.current = true
          if (prefs.mode === 'pills') {
            setFailedBatch(false)
            setRetryBatch(n => n + 1)
          } else {
            setFailedSingle(false)
            setRetrySingle(n => n + 1)
          }
        }, [prefs.mode])

        // 框内灰字内容（先计算：常驻悬浮药丸在打字时复用同一份续写预览）：
        // - 草稿非空时，所有模式都在光标后显示 localSuffix 灰字补全
        // - 输入框为空时，仅在「仅框内灰字（inline）」模式下显示整句灰字与失败提示
        const inlineText = available
          ? (draft ? localSuffix : (prefs.mode === 'inline' ? (currentSingle?.text ?? '') : ''))
          : ''
        const inlineNotice = (prefs.mode === 'inline' && prefs.followUp && failedSingle && !currentSingle && !draft && available)
          ? (busySingle ? '正在重新预测…' : '预测未完成，按 ↓ 重试')
          : ''
        const inlineShown = Boolean(inlineText || inlineNotice)

        // 决定当前是否在上方悬浮药丸展示 vs 在框内灰字展示
        const pillModeActive = prefs.mode === 'pill' || prefs.mode === 'pills'
        const isBusy = prefs.mode === 'pills' ? busyBatch : busySingle
        const isFailed = prefs.mode === 'pills' ? failedBatch : failedSingle
        const canReroll = prefs.mode === 'pills'
          ? Boolean(prefs.swaps && batchSlot < prefs.swaps)
          : Boolean(prefs.swaps && hostSlot < prefs.swaps)
        const hasPillSuggestion = prefs.mode === 'pills'
          ? (currentBatchItems.length > 0 || isFailed)
          : (Boolean(currentSingle?.text) || isFailed)

        // 常驻悬浮（pinPill）：即使正在回答、等待预测或已开始打字，药丸也不消失。
        // 打字时显示「当前草稿 + 框内续写」合成预览；点击只补后缀，不会覆盖已输入内容。
        const pinPillActive = Boolean(prefs.pinPill && pillModeActive && prefs.enabled && prefs.followUp)
        const typingPreview = pinPillActive && draft && available && inlineText ? draft + inlineText : ''
        const pillIdleLabel = draft
          ? (prefs.continueDraft ? '继续输入，停顿时给出续写…' : '悬浮药丸已固定 · 继续输入')
          : running ? '回答结束后给出下一句建议'
            : isBusy ? (prefs.mode === 'pills' ? '正在预测多条建议…' : '正在预测下一句…')
              : '等待下一句建议'

        const pillVisible = Boolean(
          pillModeActive &&
          prefs.followUp &&
          (pinPillActive || (available && !draft && hasPillSuggestion))
        )
        const anyInteractiveShown = Boolean(inlineShown || pillVisible)

        // 把悬浮药丸视图模型实时发布给 conversation.input.dock 插槽
        useLayoutEffect(() => {
          if (!pillVisible) {
            setDockState(sessionId, null)
            return
          }
          if (pinPillActive && draft) {
            if (typingPreview) {
              setDockState(sessionId, {
                visible: true, kind: 'typing', mode: prefs.mode,
                text: typingPreview, items: [typingPreview],
                activePill: 0, index: 0, total: 1, batchIndex: 0, totalBatches: 0,
                busy: isBusy, failed: false, canReroll: false,
                showKeys: prefs.showKeys, acceptKey: prefs.accept, directSendBtn: prefs.directSendBtn,
                onSelectPill: () => {},
                onAcceptItem: acceptTypingPreview,
                onDismiss: handleDismissTurn,
                onNext: () => {}, onPrev: () => {}, onRetry: () => {}
              })
            } else {
              setDockState(sessionId, {
                visible: true, kind: 'idle', idle: true, label: pillIdleLabel,
                mode: prefs.mode, busy: isBusy
              })
            }
            return
          }
          if (pinPillActive && !hasPillSuggestion) {
            setDockState(sessionId, {
              visible: true, kind: 'idle', idle: true, label: pillIdleLabel,
              mode: prefs.mode, busy: isBusy
            })
            return
          }
          setDockState(sessionId, {
            visible: true,
            kind: 'suggestion',
            mode: prefs.mode,
            text: currentSingle?.text ?? '',
            items: currentBatchItems,
            activePill,
            index,
            total: options.length,
            batchIndex,
            totalBatches: batches.length,
            busy: isBusy,
            failed: isFailed,
            canReroll,
            showKeys: prefs.showKeys,
            acceptKey: prefs.accept,
            directSendBtn: prefs.directSendBtn,
            onSelectPill: setActivePill,
            onAcceptItem: acceptFullPrompt,
            onDismiss: handleDismissTurn,
            onNext: handleNext,
            onPrev: handlePrev,
            onRetry: handleRetry
          })
        }, [
          sessionId, pillVisible, pinPillActive, draft, typingPreview, pillIdleLabel, hasPillSuggestion,
          prefs.mode, prefs.showKeys, prefs.accept, prefs.directSendBtn,
          currentSingle, currentBatchItems, activePill, index, options.length, batchIndex, batches.length,
          isBusy, isFailed, canReroll, running, acceptFullPrompt, acceptTypingPreview,
          handleDismissTurn, handleNext, handlePrev, handleRetry
        ])

        useEffect(() => () => setDockState(sessionId, null), [sessionId])

        // 键盘快捷键统一处理（兼容悬浮药丸与框内灰字，避让输入法组合及宿主 @ / 菜单）
        useLayoutEffect(() => {
          const editor = editorOf()
          if (!editor) return
          function onKey(event) {
            const key = event.key
            const isManualTrigger = (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && (key === ' ' || event.code === 'Space')
            if (event.isComposing || event.keyCode === 229 || Date.now() < composingUntil.current ||
                editor.hasAttribute('data-composer-composing') || event.defaultPrevented ||
                !editor.contains(event.target) || triggerMenuOpen()) return

            // 支持 Ctrl/Cmd + Shift + Space 在空输入框随时手动拉取/换一条建议（即使超过 2 分钟或旧会话）
            if (isManualTrigger && !draft && idle && editorEditable) {
              manualRequest.current = true
              dismissed.delete(sessionId)
              setBlocked(null)
              if (prefs.mode === 'pills') {
                if (failedBatch || settledBatchSlot < 0) {
                  setFailedBatch(false)
                  setSettledBatchSlot(-1)
                  setRetryBatch(n => n + 1)
                } else if (batchSlot < Math.max(1, prefs.swaps)) {
                  setBatchSlot(s => s + 1)
                }
              } else {
                if (failedSingle || settledSlot < 0) {
                  setFailedSingle(false)
                  setSettledSlot(-1)
                  setRetrySingle(n => n + 1)
                } else if (hostSlot < Math.max(1, prefs.swaps)) {
                  setHostSlot(s => s + 1)
                }
              }
              event.preventDefault()
              event.stopImmediatePropagation()
              return
            }

            if (!anyInteractiveShown || !atEnd(editor, draft, input)) return

            // 多颗药丸模式支持 Alt + 1 / 2 / 3 快捷填入对应序号的药丸
            if (!draft && prefs.mode === 'pills' && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
              const idx = Number(key) - 1
              if (Number.isInteger(idx) && idx >= 0 && idx < currentBatchItems.length) {
                if (acceptFullPrompt(currentBatchItems[idx], false)) {
                  event.preventDefault()
                  event.stopImmediatePropagation()
                }
                return
              }
            }

            const isAccept = prefs.accept === 'Tab'
              ? key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey
              : key === 'ArrowRight' && event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey

            if (event.shiftKey || (event.ctrlKey && !isAccept) || event.metaKey || event.altKey) return

            // 空框状态下：上下键切换药丸/候选、Tab 采纳、→ 逐词采纳首词、Esc 收起
            if (!draft) {
              if (key === 'ArrowDown' && !isBusy) {
                if (prefs.mode === 'pills' && currentBatchItems.length > 0 && activePill + 1 < currentBatchItems.length) {
                  setActivePill(activePill + 1)
                  event.preventDefault()
                  event.stopImmediatePropagation()
                  return
                }
                const canAdvanceSingle = index + 1 < options.length || (prefs.swaps && hostSlot < prefs.swaps) || failedSingle
                const canAdvanceBatch = batchIndex + 1 < batches.length || (prefs.swaps && batchSlot < prefs.swaps) || failedBatch
                if (prefs.mode === 'pills' ? canAdvanceBatch : canAdvanceSingle) {
                  handleNext()
                  event.preventDefault()
                  event.stopImmediatePropagation()
                  return
                }
              } else if (key === 'ArrowUp') {
                if (prefs.mode === 'pills' && currentBatchItems.length > 0 && activePill > 0) {
                  setActivePill(activePill - 1)
                  event.preventDefault()
                  event.stopImmediatePropagation()
                  return
                }
                if (prefs.swaps && (prefs.mode === 'pills' ? batchIndex > 0 : index > 0)) {
                  handlePrev()
                  event.preventDefault()
                  event.stopImmediatePropagation()
                  return
                }
              } else if (key === 'Escape') {
                handleDismissTurn()
                event.preventDefault()
                event.stopImmediatePropagation()
                return
              } else if (activePromptText && isAccept) {
                if (acceptFullPrompt(activePromptText, false)) {
                  event.preventDefault()
                  event.stopImmediatePropagation()
                }
                return
              } else if (activePromptText && prefs.word && key === 'ArrowRight') {
                let part = activePromptText
                for (const token of words.segment(activePromptText)) {
                  if (token.isWordLike) { part = activePromptText.slice(0, token.index + token.segment.length); break }
                }
                if (!inputActions.insertText(part, inputActions.captureInsertion())) return
                if (part === activePromptText) {
                  setTyped(false)
                  setBlocked(activePromptText)
                  clearCurrentTurnSuggestions(activeTurn)
                } else {
                  setTail(activePromptText)
                }
                event.preventDefault()
                event.stopImmediatePropagation()
                return
              }
              return
            }

            // 非空草稿状态下：框内灰字的 Tab 整句采纳、→ 逐词补入、Esc 忽略当前前缀
            if (!inlineText) return
            if (key === 'Escape') {
              setTyped(false)
              setBlocked(draft)
              setTail('')
              event.preventDefault()
              event.stopImmediatePropagation()
            } else if (isAccept || (prefs.word && key === 'ArrowRight')) {
              let part = inlineText
              if (!isAccept && key === 'ArrowRight') {
                for (const token of words.segment(inlineText)) {
                  if (token.isWordLike) { part = inlineText.slice(0, token.index + token.segment.length); break }
                }
              }
              if (!inputActions.insertText(part, inputActions.captureInsertion())) return
              if (part === inlineText) {
                setTyped(false)
                setBlocked(draft + inlineText)
                setTail('')
              } else {
                setTail(draft + inlineText)
              }
              event.preventDefault()
              event.stopImmediatePropagation()
            }
          }
          window.addEventListener('keydown', onKey, true)
          return () => window.removeEventListener('keydown', onKey, true)
        }, [
          anyInteractiveShown, inlineText, activePromptText, activeTurn, draft, idle, editorEditable, input,
          inputActions, prefs, isBusy, index, options.length, hostSlot, failedSingle, settledSlot,
          batchIndex, batches.length, batchSlot, failedBatch, settledBatchSlot, activePill, currentBatchItems,
          acceptFullPrompt, clearCurrentTurnSuggestions, handleDismissTurn, handleNext, handlePrev
        ])

        // 框内灰字精准几何定位：参照真实滚动视口 [data-input-scroll] 裁剪，扣除右侧内边距，支持末尾 \u00a0 光标定位
        useLayoutEffect(() => {
          if (!inlineShown) return
          const editor = editorOf()
          const box = marker.current
          if (!editor || !box?.offsetParent) return
          function position() {
            const parent = box.offsetParent
            if (!parent) return
            const scrollBox = editor.closest('[data-input-scroll]') || editor
            const base = parent.getBoundingClientRect()
            const clipBounds = scrollBox.getBoundingClientRect()
            const bounds = editor.getBoundingClientRect()
            const style = getComputedStyle(editor)
            const line = parseFloat(style.lineHeight) || 24
            const padLeft = parseFloat(style.paddingLeft) || 14
            const padRight = parseFloat(style.paddingRight) || 8
            const padTop = parseFloat(style.paddingTop) || 4
            let x = bounds.left + padLeft
            let y = bounds.top + padTop
            if (draft) {
              let rect = null
              const sel = window.getSelection()
              if (sel?.rangeCount && sel.isCollapsed && editor.contains(sel.anchorNode)) {
                const r = sel.getRangeAt(0).getBoundingClientRect()
                if (r && (r.height > 0 || r.width > 0)) rect = r
              }
              if (!rect) {
                const range = document.createRange()
                range.selectNodeContents(editor)
                rect = Array.from(range.getClientRects()).at(-1)
              }
              if (!rect) return
              x = rect.right
              y = rect.top + (rect.height - line) / 2
            }
            const availWidth = Math.max(0, bounds.right - padRight - x)
            const hidden = y + line * 0.75 < clipBounds.top || y + line * 0.25 > clipBounds.bottom || availWidth < 12
            Object.assign(box.style, {
              left: x - base.left + 'px',
              top: y - base.top + 'px',
              width: availWidth + 'px',
              font: style.font,
              lineHeight: line + 'px',
              visibility: hidden ? 'hidden' : 'visible'
            })
          }
          position()
          const resize = new ResizeObserver(position)
          resize.observe(editor)
          const scrollBox = editor.closest('[data-input-scroll]')
          if (scrollBox && scrollBox !== editor) resize.observe(scrollBox)
          document.addEventListener('selectionchange', position)
          document.addEventListener('scroll', position, true)
          return () => {
            resize.disconnect()
            document.removeEventListener('selectionchange', position)
            document.removeEventListener('scroll', position, true)
          }
        }, [inlineShown, draft, inlineText, inlineNotice])

        const canDownInline = prefs.swaps && (index + 1 < options.length || hostSlot < prefs.swaps)
        const retryInline = failedSingle && index + 1 >= options.length
        const overlayStyle = {
          display: inlineShown ? 'flex' : 'none',
          alignItems: 'center',
          gap: 8,
          position: 'absolute',
          zIndex: 2,
          color: 'var(--dsw-alias-label-caption, #9199aa)',
          pointerEvents: 'none',
          userSelect: 'none',
          overflow: 'hidden',
          whiteSpace: 'nowrap'
        }
        return h('div', {
          ref: marker,
          'data-prompt-hint': inlineShown ? 'inline' : undefined,
          'data-prompt-empty-ghost': inlineShown && !draft ? 'true' : undefined,
          style: overlayStyle
        },
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 } }, inlineText || inlineNotice),
          inlineText && !draft && prefs.showKeys && h('span', { className: 'pa-inline-keys' },
            busySingle ? '正在换一条…' : prefs.accept + ' 采纳' + (prefs.word ? ' · → 逐词' : '') + (prefs.swaps && index ? ' · ↑ 上一条' : '') +
              (retryInline ? ' · ↓ 重试' : canDownInline ? ' · ↓ 换一条' : '')))
      }

      // 升级版设置页：带可视化形态卡片切换、实时悬浮药丸交互预览与分组配置
      function Settings() {
        const prefs = usePreferences()
        const status = useStatus()
        const [catalog, setCatalog] = useState(null)
        const [error, setError] = useState('')
        const [notice, setNotice] = useState('')
        const [previewToast, setPreviewToast] = useState('')

        useEffect(() => {
          let controller
          const load = () => {
            controller?.abort()
            controller = new AbortController()
            const { signal } = controller
            request('providers', {}, signal).then(list => {
              if (signal.aborted) return
              setCatalog(Array.isArray(list) ? list : [])
              setError('')
            }).catch(() => { if (!signal.aborted) setError('无法读取提供方') })
          }
          load()
          const onFocus = () => load()
          window.addEventListener('focus', onFocus)
          catalogListeners.add(onFocus)
          return () => {
            controller?.abort()
            window.removeEventListener('focus', onFocus)
            catalogListeners.delete(onFocus)
          }
        }, [])

        useEffect(() => {
          if (!catalog) return
          const current = catalog.find(provider => provider.id === prefs.provider)
          if (prefs.provider && !current) {
            save({ provider: '', model: '' })
            setNotice('原选择的提供方当前不可用，已改为跟随当前会话。')
            return
          }
          if (current && prefs.model && !current.models.some(model => model.id === prefs.model)) save({ model: '' })
        }, [catalog, prefs.provider, prefs.model])

        const flashPreview = msg => {
          setPreviewToast(msg)
          setTimeout(() => setPreviewToast(cur => cur === msg ? '' : cur), 1800)
        }

        const row = { display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center',
          padding: '10px 0', minHeight: 42, borderBottom: '1px solid var(--dsw-alias-border-l1, #8995aa24)', boxSizing: 'border-box' }
        const note = { fontSize: 12, opacity: .72, lineHeight: 1.58 }
        const field = { borderRadius: 8, padding: '5px 10px', font: 'inherit', fontSize: 13,
          border: '1px solid var(--dsw-alias-border-l3, #8995aa55)', color: 'inherit', background: 'transparent', maxWidth: '62%' }

        const select = (label, name, choices, detail) => h('label', { style: row },
          h('span', null, label, detail && h('div', { style: note }, detail)),
          h('select', { value: prefs[name], 'aria-label': label, style: field, onChange: e => {
            const value = e.target.value
            if (name === 'provider') setNotice('')
            save({ [name]: typeof defaults[name] === 'number' ? Number(value) : value,
              ...(name === 'provider' ? { model: '' } : {}) })
          } }, choices.map(([value, title]) => h('option', { key: value, value }, title))))

        const toggle = (label, name, detail) => h('label', { style: { ...row, cursor: 'pointer' } },
          h('span', null, label, detail && h('div', { style: note }, detail)),
          h('input', { type: 'checkbox', role: 'switch', 'aria-label': label, 'aria-checked': prefs[name], checked: prefs[name],
            onChange: e => save({ [name]: e.target.checked }), className: 'pa-switch' }))

        const group = (title, summary, ...children) => h('details', { className: 'pa-group' },
          h('summary', null, h('strong', null, title), h('span', { style: note }, summary)),
          h('div', { style: { padding: '0 14px 8px' } }, ...children))

        const counts = (values, unit) => values.map(n => [n, n + ' ' + unit])
        const shortcuts = [[prefs.accept, '采纳'], ['Esc', '忽略']]
        if (prefs.word) shortcuts.push(['→', '逐词'])
        if (prefs.swaps && prefs.followUp) shortcuts.push(['↓', '换一条'], ['↑', '回看'])
        if (prefs.mode === 'pills') shortcuts.push(['Alt + 1~' + prefs.pillCount, '选药丸'])
        shortcuts.push(['Ctrl + Shift + Space', '手动拉取'])

        const providers = catalog ?? []
        const selected = providers.find(provider => provider.id === prefs.provider)
        const models = selected?.models ?? []
        const labelOf = item => item.name && item.name !== item.id ? item.name + '（' + item.id + '）' : item.id
        const providerChoices = [['', '跟随当前会话'], ...providers.map(provider => [provider.id, labelOf(provider)])]
        if (prefs.provider && !selected) providerChoices.push([prefs.provider, prefs.provider + (catalog ? '（当前不可用）' : '')])
        const modelChoices = [['', '选择前跟随会话'], ...models.map(model => [model.id, labelOf(model)])]
        if (prefs.provider && prefs.model && !models.some(model => model.id === prefs.model)) {
          modelChoices.push([prefs.model, prefs.model + (catalog ? '（当前不可用）' : '')])
        }
        const providerDetail = error ? '读取失败，保留当前选择；稍后重试。'
          : catalog === null ? '正在读取当前 Harness 中已配置的提供方…'
          : catalog.length ? '按当前 Harness 配置读取，只列出有可用模型的提供方。'
          : '未发现可用提供方，预测将沿用当前会话模型。'

        const modeCards = [
          {
            id: 'pill',
            title: '单颗悬浮药丸',
            tag: '推荐',
            desc: '输入框正上方居中毛玻璃胶囊，点正文填草稿、右侧可直发或换条'
          },
          {
            id: 'pills',
            title: '多颗并排药丸',
            tag: prefs.pillCount + ' 条',
            desc: '一次给出多条不同方向胶囊并排悬浮，点选即填，Alt+序号速选'
          },
          {
            id: 'inline',
            title: '仅框内灰字',
            tag: '极简',
            desc: '不显示上方药丸，回答后建议直接以灰字浮在空输入框内部'
          }
        ]

        const sampleItems = ['补一组边界单测并运行验证', '检查高并发下的超时回退逻辑', '把刚才的改动整理成变更说明'].slice(0, prefs.pillCount)

        return h('section', { className: 'pa-settings', style: { maxWidth: 740, padding: '4px 2px 20px', fontSize: 14, lineHeight: 1.55 } },
          h('div', { className: 'pa-header-card' },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
              h('div', { className: 'pa-title-icon' }, h(SparkleGlyph, { size: 15 })),
              h('div', { style: { flex: 1 } },
                h('h2', { style: { margin: 0, fontSize: 18, fontWeight: 600 } }, '提示词助手'),
                h('div', { style: { ...note, marginTop: 1 } }, '输入框正上方悬浮药丸预测 · 打字时框内光标后灰字补全与停顿续写')),
              h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 500 } },
                prefs.enabled ? '已启用' : '已停用',
                h('input', { type: 'checkbox', role: 'switch', 'aria-label': '启用提示词助手', 'aria-checked': prefs.enabled, className: 'pa-switch',
                  checked: prefs.enabled, onChange: e => save({ enabled: e.target.checked }) }))),
            h('div', { style: { display: 'flex', gap: '6px 12px', flexWrap: 'wrap', marginTop: 10 } },
              shortcuts.map(([k, title]) => h('span', { key: k, style: { fontSize: 12, whiteSpace: 'nowrap', opacity: .88 } },
                h('kbd', null, k), ' ', title)))),

          // 可视化形态选择卡片
          h('div', { style: { marginTop: 14, marginBottom: 10 } },
            h('div', { style: { fontSize: 13, fontWeight: 550, marginBottom: 8 } }, '建议展示形态（打字时历史/续写均在框内光标后显示灰字）'),
            h('div', { className: 'pa-mode-grid', role: 'radiogroup', 'aria-label': '建议展示形态' },
              modeCards.map(card => {
                const active = prefs.mode === card.id
                return h('button', {
                  key: card.id,
                  type: 'button',
                  role: 'radio',
                  'aria-checked': active,
                  className: 'pa-mode-card' + (active ? ' is-selected' : ''),
                  onClick: () => save({ mode: card.id })
                },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, width: '100%' } },
                    h('strong', { style: { fontSize: 13.5 } }, card.title),
                    h('span', { className: 'pa-mode-tag' + (active ? ' is-selected' : '') }, card.tag)),
                  h('div', { style: { fontSize: 12, opacity: .74, textAlign: 'left', lineHeight: 1.45, marginTop: 4 } }, card.desc))
              }))),

          // 实时交互预览台
          h('div', { className: 'pa-preview-stage' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 12, opacity: .72 } },
              h('span', null, '实时外观预览（可点击体验）'),
              h('span', { style: { color: 'var(--dsw-alias-state-business-primary, #4d6bfe)', fontWeight: 500 } }, previewToast || '')),
            prefs.mode === 'pill' && h('div', { style: { display: 'flex', justifyContent: 'center', marginBottom: 8 } },
              h('div', { className: 'pa-pill pa-pill-single' },
                h('button', { type: 'button', className: 'pa-pill-main', onClick: () => flashPreview('已模拟：填入输入框草稿') },
                  h('span', { className: 'pa-pill-badge' }, h(SparkleGlyph, { size: 12 })),
                  h('span', { className: 'pa-pill-text' }, '补一组边界单测并跑一遍验证'),
                  prefs.showKeys && h('kbd', { className: 'pa-pill-kbd' }, prefs.accept)),
                h('span', { className: 'pa-pill-sep' }),
                h('div', { className: 'pa-pill-actions' },
                  h('span', { className: 'pa-pill-counter' }, '1/2'),
                  prefs.swaps > 0 && h('button', { type: 'button', className: 'pa-pill-iconbtn', onClick: () => flashPreview('已模拟：换一条建议') }, h(RefreshGlyph, { size: 12 })),
                  prefs.directSendBtn && h('button', { type: 'button', className: 'pa-pill-send', onClick: () => flashPreview('已模拟：直接发送消息') }, h(SendUpGlyph, { size: 11 })),
                  h('button', { type: 'button', className: 'pa-pill-iconbtn pa-pill-close', onClick: () => flashPreview('已模拟：忽略本轮建议') }, h(CloseGlyph, { size: 11 }))))),
            prefs.mode === 'pills' && h('div', { className: 'pa-pills-row', style: { marginBottom: 8 } },
              sampleItems.map((txt, idx) => h('div', { key: idx, className: 'pa-pill pa-pill-item' + (idx === 0 ? ' is-active' : '') },
                h('button', { type: 'button', className: 'pa-pill-main', onClick: () => flashPreview('已模拟：填入第 ' + (idx + 1) + ' 颗药丸') },
                  h('span', { className: 'pa-pill-idx' }, idx === 0 ? h(SparkleGlyph, { size: 11 }) : String(idx + 1)),
                  h('span', { className: 'pa-pill-text' }, txt),
                  idx === 0 && prefs.showKeys && h('kbd', { className: 'pa-pill-kbd' }, prefs.accept)),
                prefs.directSendBtn && h('button', { type: 'button', className: 'pa-pill-send', onClick: () => flashPreview('已模拟：直接发送第 ' + (idx + 1) + ' 颗药丸') }, h(SendUpGlyph, { size: 11 })))),
              h('div', { className: 'pa-pills-tools' },
                prefs.swaps > 0 && h('button', { type: 'button', className: 'pa-pill-mini', onClick: () => flashPreview('已模拟：换一批药丸') }, h(RefreshGlyph, { size: 11 })),
                h('button', { type: 'button', className: 'pa-pill-mini pa-pill-close', onClick: () => flashPreview('已模拟：收起药丸') }, h(CloseGlyph, { size: 10 })))),
            h('div', { className: 'pa-preview-composer' },
              prefs.mode === 'inline'
                ? h('span', { style: { color: 'var(--dsw-alias-label-caption, #9199aa)' } }, '补一组边界单测并跑一遍验证')
                : h('span', null,
                    h('span', { style: { color: 'var(--dsw-alias-label-primary, inherit)' } }, '用一句话'),
                    h('span', { style: { color: 'var(--dsw-alias-label-caption, #9199aa)' } }, '说明什么是递归')),
              h('span', { style: { marginLeft: 'auto', fontSize: 11.5, opacity: .55 } }, prefs.mode === 'inline' ? '空框内联灰字' : '打字时框内灰字补全'))),

          // 核心开关与模型选择
          h('div', { className: 'pa-card-block' },
            toggle('回答后预测下一句', 'followUp', '每轮正常回答结束后自动调用一次模型预测建议，可能产生模型计费。'),
            (prefs.mode === 'pill' || prefs.mode === 'pills') && toggle('悬浮药丸常驻显示（打字时也不消失）', 'pinPill', '开启后回答中、打字时和等待预测时药丸都留在桌面；打字时展示续写预览，点击只补全后缀。关闭则恢复为只在空输入框出现。'),
            (prefs.mode === 'pill' || prefs.mode === 'pills') && toggle('显示药丸右侧「↑ 直接发送」按钮', 'directSendBtn', '点药丸正文只填入草稿不自动抢发；点右侧 ↑ 圆钮可一键直接发送。'),
            prefs.mode === 'pills' && select('并排悬浮药丸数量', 'pillCount', [[2, '2 颗药丸'], [3, '3 颗药丸']], '单次请求同时生成多条不同切入点的建议。'),
            toggle('当前会话历史补全', 'history', '打字时优先匹配本会话发过的单行消息，纯本地零延迟完成。'),
            toggle('停顿后让模型续写草稿', 'continueDraft', '本地无匹配时把未发送草稿交给所选模型补全下半句，每次停顿均可能计费。'),
            select('模型提供方', 'provider', providerChoices, providerDetail),
            prefs.provider && select('预测模型', 'model', modelChoices)),

          group('预测与风格', '最近 ' + prefs.depth + ' 轮 · 约 ' + prefs.length + ' 字',
            select('上下文轮数', 'depth', [1, 2, 3, 4].map(n => [n, '最近 ' + n + ' 轮'])),
            select('单条建议目标长度', 'length', counts([25, 50, 80, 120], '字')),
            select('预测请求超时', 'timeout', counts([8, 15, 25, 45], '秒')),
            h('label', { style: { display: 'block', padding: '12px 0 6px' } }, '自定义表达偏好',
              h('textarea', { 'aria-label': '自定义表达偏好', value: prefs.guidance, maxLength: 300, rows: 3,
                placeholder: '例如：用我的口吻，优先追问具体代码验证步骤，少用客套话。',
                style: { ...field, display: 'block', marginTop: 8, width: '100%', maxWidth: '100%', resize: 'vertical', boxSizing: 'border-box' },
                onChange: e => save({ guidance: e.target.value }) }),
              h('div', { style: note }, prefs.guidance.length + '/300 · 随预测请求发送给辅助模型，请勿填写密钥等敏感信息。'))),

          group('输入补全阈值', prefs.continueDraft ? '停顿 ' + prefs.delay + ' 毫秒续写' : '模型续写已关',
            select('历史匹配起始字数', 'historyMin', counts([1, 2, 3, 5, 8], '字')),
            select('续写起始字数', 'draftMin', counts([3, 5, 8, 12, 20], '字')),
            select('停顿触发时间', 'delay', counts([350, 650, 1000, 1500, 2500], '毫秒')),
            h('p', { style: note }, '停顿时间和续写起始字数仅在开启「停顿后让模型续写草稿」时生效。')),

          group('快捷键与候选切换', prefs.swaps ? '每轮最多额外换 ' + prefs.swaps + ' 次' : '关闭换条',
            select('整句采纳快捷键', 'accept', [['Tab', 'Tab'], ['Ctrl + →', 'Ctrl + →']]),
            toggle('按 → 逐词采纳', 'word', '框内灰字或空框有建议时，按右方向键逐词补入草稿。'),
            toggle('显示快捷键角标提示', 'showKeys'),
            select('每轮额外换条/换批次数', 'swaps', [[0, '关闭'], ...counts([1, 2, 3], '次')]),
            h('p', { style: note }, '按 ↓ 或点 ↻ 生成新候选会额外调用模型；按 ↑ 或点 < 回看已有候选不计费。')),

          h('div', { role: 'status', className: 'pa-status-bar' },
            h('span', { className: 'pa-status-dot' + (error ? ' is-error' : prefs.enabled ? ' is-ok' : '') }),
            h('span', null, error || notice || (prefs.enabled ? status : '已暂停全部补全'))),
          h('div', { style: { ...note, marginTop: 6 } }, '设置自动保存并即时生效。辅助请求自动采用模型最低思考档位且隔离主会话绑定。'))
      }

      // 全局样式：仅在空框展示框内灰字时隐藏原占位符（上方悬浮药丸模式保留输入框原占位文字！）
      ctx.effect(() => {
        const style = document.createElement('style')
        style.textContent = `
          [data-composer-card]:has([data-prompt-empty-ghost="true"]) [data-composer-placeholder]{visibility:hidden!important}
          @keyframes pa-pill-enter{from{opacity:0;transform:translateY(5px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
          @keyframes pa-spin-anim{to{transform:rotate(360deg)}}
          .pa-spin{animation:pa-spin-anim .9s linear infinite}
          .pa-dock-wrap{display:flex;justify-content:center;align-items:center;width:100%;max-width:var(--dsh-composer-card-max-width,912px);margin:0 auto;padding:2px var(--dsh-composer-side-clearance,16px) 2px;box-sizing:border-box;pointer-events:none;z-index:3}
          .pa-pills-row{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px;max-width:100%;pointer-events:none}
          .pa-pill{position:relative;display:inline-flex;align-items:center;max-width:100%;min-height:32px;padding:2px 5px 2px 4px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(137,149,170,.28));background:color-mix(in srgb,var(--dsw-specific-input-major,#ffffff) 86%,transparent);backdrop-filter:blur(16px) saturate(1.25);-webkit-backdrop-filter:blur(16px) saturate(1.25);box-shadow:0 4px 16px -4px rgba(15,23,42,.11),0 1px 2px rgba(15,23,42,.05);color:var(--dsw-alias-label-primary,inherit);pointer-events:auto;animation:pa-pill-enter .16s cubic-bezier(.2,.9,.3,1);transition:border-color .15s ease,box-shadow .15s ease,transform .15s ease,background-color .15s ease;box-sizing:border-box}
          .pa-pill:hover{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 45%,var(--dsw-alias-border-l2,rgba(137,149,170,.35)));box-shadow:0 6px 20px -4px rgba(15,23,42,.15),0 1px 3px rgba(15,23,42,.07);transform:translateY(-1px)}
          .pa-pill-item.is-active{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 52%,var(--dsw-alias-border-l2,rgba(137,149,170,.3)))}
          .pa-pill-failed{border-color:color-mix(in srgb,#e57e25 45%,var(--dsw-alias-border-l2,rgba(137,149,170,.3)))}
          .pa-pill-main{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;padding:3px 7px 3px 4px;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:20px;cursor:pointer;text-align:left;transition:background-color .12s ease}
          .pa-pill-main:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(137,149,170,.1))}
          .pa-pill-badge{display:inline-grid;place-items:center;flex:none;width:21px;height:21px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 13%,transparent);color:var(--dsw-alias-state-business-primary,#4d6bfe);font-size:11px;font-weight:700}
          .pa-pill-badge-warn{background:rgba(229,126,37,.15);color:#d97706}
          .pa-pill-idx{display:inline-grid;place-items:center;flex:none;width:19px;height:19px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 12%,transparent);color:var(--dsw-alias-state-business-primary,#4d6bfe);font-size:11px;font-weight:600}
          .pa-pill-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:min(520px,calc(100vw - 240px))}
          .pa-pill-item .pa-pill-text{max-width:min(196px,calc(100vw - 180px))}
          .pa-pill-kbd{flex:none;padding:0 5px;border-radius:5px;border:1px solid var(--dsw-alias-border-l2,rgba(137,149,170,.32));background:var(--dsw-alias-border-l1,rgba(137,149,170,.1));color:var(--dsw-alias-label-secondary,#64748b);font:inherit;font-size:11px;line-height:17px}
          .pa-pill-sep{flex:none;width:1px;height:14px;margin:0 3px;background:var(--dsw-alias-border-l2,rgba(137,149,170,.28))}
          .pa-pill-actions{display:inline-flex;align-items:center;gap:2px;flex:none}
          .pa-pill-counter{font-size:11.5px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#81858c);padding:0 2px;user-select:none}
          .pa-pill-iconbtn,.pa-pill-mini{display:inline-grid;place-items:center;flex:none;width:22px;height:22px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#64748b);cursor:pointer;transition:background-color .12s ease,color .12s ease}
          .pa-pill-iconbtn:hover:not(:disabled),.pa-pill-mini:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(137,149,170,.14));color:var(--dsw-alias-label-primary,inherit)}
          .pa-pill-iconbtn:disabled,.pa-pill-mini:disabled{opacity:.38;cursor:default}
          .pa-pill-iconbtn.is-warn,.pa-pill-mini.is-warn{color:#d97706}
          .pa-pill-send{display:inline-grid;place-items:center;flex:none;width:22px;height:22px;margin-left:2px;padding:0;border:0;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-button-info-fill,#4d6bfe) 15%,transparent);color:var(--dsw-alias-button-info-fill,#4d6bfe);cursor:pointer;transition:background-color .14s ease,color .14s ease,transform .12s ease}
          .pa-pill-send:hover:not(:disabled){background:var(--dsw-alias-button-info-fill,#4d6bfe);color:var(--dsw-alias-label-on-color,#ffffff);transform:scale(1.05)}
          .pa-pill-send:disabled{opacity:.4;cursor:default}
          .pa-pills-tools{display:inline-flex;align-items:center;gap:2px;height:30px;padding:0 4px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(137,149,170,.24));background:color-mix(in srgb,var(--dsw-specific-input-major,#ffffff) 80%,transparent);backdrop-filter:blur(14px);pointer-events:auto}
          .pa-pill-popover{position:absolute;left:50%;bottom:calc(100% + 7px);transform:translateX(-50%) translateY(3px);width:max-content;max-width:min(480px,82vw);padding:7px 11px;border-radius:11px;border:1px solid var(--dsw-alias-border-l2,rgba(137,149,170,.3));background:var(--dsw-specific-input-major,#ffffff);box-shadow:0 8px 24px -4px rgba(15,23,42,.18);color:var(--dsw-alias-label-primary,inherit);font-size:12.5px;line-height:1.5;white-space:normal;word-break:break-word;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .14s ease,transform .14s ease,visibility .14s;z-index:20}
          .pa-pill:hover>.pa-pill-popover{opacity:1;visibility:visible;transform:translateX(-50%) translateY(0)}
          .pa-inline-keys{flex-shrink:0;font-size:11.5px;padding:1px 7px;border-radius:999px;background:var(--dsw-alias-border-l1,rgba(137,149,170,.12));color:var(--dsw-alias-label-tertiary,#81858c)}

          /* 可拖动 / 可切换形态的悬浮层（Portal 到 body，位置用 fixed 视口坐标） */
          .pa-float-layer{position:fixed;left:0;top:0;z-index:1200;display:block;width:max-content;max-width:calc(100vw - 12px);pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;line-height:normal}
          .pa-float-layer.is-dragging{cursor:grabbing}
          .pa-float-layer.is-dragging .pa-pill{transform:none!important;transition:none!important}
          .pa-float-layer.is-locked .pa-pill{cursor:default}
          .pa-float-layer.is-locked .pa-drag-grip{cursor:default;opacity:.28;pointer-events:none}
          .pa-float-layer.is-locked .pa-pill:hover .pa-drag-grip{opacity:.28}
          .pa-drag-grip{display:inline-grid;place-items:center;flex:none;width:13px;height:24px;margin:0 1px 0 0;padding:0;border-radius:4px;color:var(--dsw-alias-label-tertiary,#94a3b8);opacity:.65;cursor:grab;touch-action:none;transition:opacity .12s ease,color .12s ease,background-color .12s ease}
          .pa-pill:hover .pa-drag-grip{opacity:1;color:var(--dsw-alias-label-secondary,#64748b)}
          .pa-drag-grip:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(137,149,170,.12))}
          .pa-float-layer.is-dragging .pa-drag-grip{cursor:grabbing;opacity:1}
          .pa-pill-pin.is-active{color:var(--dsw-alias-state-business-primary,#4d6bfe);background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 14%,transparent)}
          .pa-pill-pin.is-active:hover{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 22%,transparent)}
          /* 形态：圆球（悬停展开快捷操作，上方气泡显示整句） */
          .pa-form-ball .pa-pill-orb{width:42px;height:42px;min-height:42px;padding:1px;border-radius:50%;justify-content:center;flex:none;overflow:visible}
          .pa-form-ball .pa-pill-orb .pa-orb-main{width:38px;height:38px;padding:0;gap:0;justify-content:center;border-radius:50%;flex:none;cursor:pointer}
          .pa-form-ball .pa-pill-orb .pa-pill-badge{width:30px;height:30px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 16%,transparent);color:var(--dsw-alias-state-business-primary,#4d6bfe)}
          .pa-form-ball .pa-pill-orb .pa-pill-badge-warn{background:rgba(229,126,37,.16);color:#d97706}
          .pa-form-ball .pa-pill-orb .pa-pill-popover{max-width:min(420px,80vw)}
          .pa-orb-tools{position:absolute;top:calc(100% - 1px);left:50%;transform:translateX(-50%);margin:0;z-index:6;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .14s ease,visibility .14s ease}
          .pa-pill-orb:hover>.pa-orb-tools,.pa-pill-orb:focus-within>.pa-orb-tools{opacity:1;visibility:visible;pointer-events:auto}
          .pa-float-layer.pa-tools-up .pa-pill-orb>.pa-orb-tools{top:auto;bottom:calc(100% - 1px)}
          /* 形态：卡片（竖向小卡片，正文换行，操作栏置底） */
          .pa-form-card .pa-pill-single:not(.pa-pill-orb),.pa-form-card .pa-pill-failed:not(.pa-pill-orb){width:280px;max-width:min(280px,calc(100vw - 16px));min-height:44px;padding:8px 9px 7px;border-radius:16px;flex-wrap:wrap;align-items:flex-start}
          .pa-form-card .pa-pill-single:not(.pa-pill-orb):hover,.pa-form-card .pa-pill-failed:not(.pa-pill-orb):hover{transform:none}
          .pa-form-card .pa-pill-single .pa-pill-main,.pa-form-card .pa-pill-failed .pa-pill-main{flex:1 1 160px;align-items:flex-start;padding:3px 2px;white-space:normal;min-height:36px}
          .pa-form-card .pa-pill-single .pa-pill-text,.pa-form-card .pa-pill-failed .pa-pill-text{display:block;flex:1 1 auto;min-width:0;white-space:normal;overflow:visible;text-overflow:clip;max-width:none;line-height:20px}
          .pa-form-card .pa-pill-single .pa-pill-kbd{display:none}
          .pa-form-card .pa-pill-single .pa-pill-sep,.pa-form-card .pa-pill-failed .pa-pill-sep{display:none}
          .pa-form-card .pa-pill-single .pa-pill-actions,.pa-form-card .pa-pill-failed .pa-pill-actions{display:flex;flex:1 1 100%;width:100%;justify-content:flex-end;align-items:center;gap:2px;margin-top:5px;padding-top:5px;border-top:1px solid var(--dsw-alias-border-l1,rgba(137,149,170,.16))}
          .pa-form-card .pa-pill-failed .pa-pill-badge{margin-top:7px}
          .pa-form-card .pa-pill-popover{display:none}
          .pa-form-card .pa-pill-item{max-width:260px}
          .pa-form-card .pa-pill-item .pa-pill-text{white-space:normal;max-width:170px;line-height:18px}

          .pa-settings .pa-header-card{padding:14px 16px;border-radius:13px;border:1px solid var(--dsw-alias-settings-card-stroke,#8995aa30);background:color-mix(in srgb,var(--dsw-alias-interactive-bg-hover,#8995aa10) 55%,transparent)}
          .pa-settings .pa-title-icon{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 13%,transparent);color:var(--dsw-alias-state-business-primary,#4d6bfe);flex:none}
          .pa-settings .pa-mode-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
          @media (max-width:560px){.pa-settings .pa-mode-grid{grid-template-columns:1fr}}
          .pa-settings .pa-mode-card{display:flex;flex-direction:column;align-items:flex-start;padding:11px 13px;border-radius:11px;border:1px solid var(--dsw-alias-settings-card-stroke,#8995aa33);background:transparent;color:inherit;font:inherit;cursor:pointer;transition:border-color .14s ease,background-color .14s ease}
          .pa-settings .pa-mode-card:hover{background:var(--dsw-alias-interactive-bg-hover,#8995aa0c)}
          .pa-settings .pa-mode-card.is-selected{border-color:var(--dsw-alias-state-business-primary,#4d6bfe);background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4d6bfe) 7%,transparent)}
          .pa-settings .pa-mode-tag{font-size:11px;padding:1px 7px;border-radius:999px;background:var(--dsw-alias-border-l1,#8995aa1c);opacity:.8}
          .pa-settings .pa-mode-tag.is-selected{background:var(--dsw-alias-state-business-primary,#4d6bfe);color:#fff;opacity:1}
          .pa-settings .pa-preview-stage{padding:12px 14px;margin-bottom:12px;border-radius:12px;border:1px dashed var(--dsw-alias-border-l3,#8995aa48);background:color-mix(in srgb,var(--dsw-alias-bg-base,transparent) 60%,var(--dsw-alias-border-l1,#8995aa0c))}
          .pa-settings .pa-preview-composer{display:flex;align-items:center;gap:6px;padding:9px 13px;border-radius:11px;border:1px solid var(--dsw-alias-border-l2,#8995aa36);background:var(--dsw-specific-input-major,transparent);font-size:13px}
          .pa-settings .pa-card-block{padding:2px 14px;border-radius:11px;border:1px solid var(--dsw-alias-settings-card-stroke,#8995aa33)}
          .pa-settings .pa-card-block>label:last-child{border-bottom:0!important}
          .pa-settings .pa-switch{appearance:none;position:relative;flex:none;margin:0;width:34px;height:20px;border:0;border-radius:12px;background:var(--dsw-alias-border-l4,#8995aa65);cursor:pointer}
          .pa-settings .pa-switch:checked{background:var(--dsw-alias-link,#3975ed)}
          .pa-settings .pa-switch:before{content:"";position:absolute;top:3px;left:3px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-switch-thumb,white);box-shadow:0 1px 3px #0002;transition:left .15s}
          .pa-settings .pa-switch:checked:before{left:17px}
          .pa-settings kbd{display:inline-block;border-radius:5px;border:1px solid var(--dsw-alias-border-l2,#8995aa45);padding:0 5px;background:var(--dsw-alias-border-l1,#8995aa10);font:inherit;line-height:18px}
          .pa-settings .pa-group{border:1px solid var(--dsw-alias-settings-card-stroke,#8995aa33);border-radius:11px;margin-top:10px}
          .pa-settings summary{display:flex;align-items:center;gap:8px;padding:11px 14px;cursor:pointer;list-style:none}
          .pa-settings summary:hover{background:var(--dsw-alias-interactive-bg-hover,#8995aa0c)}
          .pa-settings summary strong{font-weight:550;margin-right:auto}
          .pa-settings summary:after{content:"";height:6px;width:6px;border-right:1.5px solid;border-bottom:1.5px solid;transform:rotate(45deg);margin:0 3px 3px 4px;opacity:.7}
          .pa-settings details[open] summary:after{transform:rotate(225deg);margin-bottom:-3px}
          .pa-settings .pa-status-bar{display:flex;align-items:center;gap:8px;margin-top:12px;padding:8px 12px;border-radius:9px;background:var(--dsw-alias-border-l1,#8995aa12);font-size:12px}
          .pa-settings .pa-status-dot{width:7px;height:7px;border-radius:50%;background:#94a3b8;flex:none}
          .pa-settings .pa-status-dot.is-ok{background:#22c55e}
          .pa-settings .pa-status-dot.is-error{background:#ef4444}
          .pa-settings :focus-visible,.pa-pill :focus-visible{outline:2px solid var(--dsw-alias-link,#3975ed);outline-offset:2px}
          .pa-settings select option{color:CanvasText;background:Canvas}
          @media (prefers-reduced-motion: reduce){.pa-settings .pa-switch:before,.pa-pill,.pa-pill-send{transition:none;animation:none}}
        `
        document.head.append(style)
        return () => style.remove()
      }, 'dsh-Prompt- Assistant · 悬浮药丸与占位样式')

      function register(slot, component) {
        ctx.slots.inject(slot, () => ctx.slots.register({
          name: slot, id: key, order: 80, label: () => '提示词助手', inject: () => ({})
        }, component))
      }

      // 框内控制器常驻启用：同时驱动上方悬浮药丸数据与打字时光标后的灰字补全
      register('conversation.input.overlay', function OverlayMount(props) {
        const prefs = usePreferences()
        return prefs.enabled && props.sessionId
          ? h(OverlayController, { ...props, key: props.sessionId, prefs })
          : null
      })

      // 输入框正上方的悬浮药丸槽位
      register('conversation.input.dock', function DockMount(props) {
        const prefs = usePreferences()
        return prefs.enabled && (prefs.mode === 'pill' || prefs.mode === 'pills') && props.sessionId
          ? h(FloatingPillDock, {
            sessionId: props.sessionId, key: props.sessionId
          })
          : null
      })

      register('settings.section', Settings)
      register('settings.section.icon', AssistantIcon)
    }
    return { name: key, inject: ['slots'], apply }
  }
})
