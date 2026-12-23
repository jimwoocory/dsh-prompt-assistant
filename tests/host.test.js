import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

// 用合成的 DSH 事件驱动真实插件入口。测试不依赖账号，也不会向模型供应商发请求。
function harness(records = [], failCalls = [], texts = [], optionsOverride = {}) {
  const handlers = {}
  const calls = []
  let route
  let attempts = 0
  const modelMeta = optionsOverride.modelMeta ?? {
    provider: 'fixture',
    id: 'main',
    name: 'Main',
    reasoning: {
      efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }],
      defaultEffort: 'high'
    }
  }
  const catalog = {
    fixture: [{ id: 'mini', name: 'Mini' }],
    second: [{ id: 'other', name: 'Other' }],
    empty: [],
    broken: new Error('目录读取失败')
  }
  const llm = {
    listProviders: () => [
      { id: 'fixture', name: 'Fixture 渠道' },
      { id: 'empty', name: '未配置渠道' },
      { id: 'second' },
      { id: 'broken', name: '故障渠道' }
    ],
    listModels: async provider => {
      const models = catalog[provider]
      if (models instanceof Error) throw models
      return models ?? []
    },
    async prepareCall(config, signal, configure) {
      attempts += 1
      if (failCalls.includes(attempts)) throw new Error('模拟模型失败')
      const { provider, model, ...controls } = config
      const resolvedControls = typeof configure === 'function'
        ? configure(controls, { ...modelMeta, provider, id: model })
        : controls
      const resolvedConfig = { ...resolvedControls, provider, model }
      return {
        config: resolvedConfig,
        async *stream(options) {
          const idx = calls.length
          const entry = texts[idx] ?? '请举一个例子。'
          calls.push({ options, signal })
          if (entry && typeof entry === 'object' && entry.chunks) {
            for (const c of entry.chunks) yield c
            return
          }
          yield { type: 'reasoning-delta', text: '隐藏推理' }
          yield { type: 'text-delta', text: String(entry) }
          yield { type: 'finish', reason: { kind: 'stop' } }
        }
      }
    }
  }
  apply({
    sessions: { get: id => id === 'demo' ? { ...session, snapshotEvents: () => records } : undefined },
    llm, on: (event, fn) => { handlers[event] = fn },
    effect: fn => fn(), connection: { fetch: { register: spec => { route = spec; return () => {} } } }
  })
  const session = { header: { id: 'demo' } }
  function emit(type, data) {
    handlers['session/event'](session, { type, data })
  }
  function turn(n, kind = 'completed') {
    emit('turn/start', { turn: n })
    emit('user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: '问题' + n }] })
    emit('user/message', { source: { kind: 'time-context' }, content: [{ type: 'text', text: '内部时间' }] })
    emit('request/header', { header: { config: { provider: 'fixture', model: 'main' } } })
    emit('assistant/message', { message: { content: [
      { type: 'reasoning', text: '隐藏推理' }, { type: 'text', text: '结论' + n }
    ] } })
    emit('turn/end', { turn: n, reason: { kind } })
  }
  async function call(payload = {}, method = 'predict') {
    const request = new Request('http://localhost' + route.path, {
      method: 'POST', body: JSON.stringify({ method, payload: { sessionId: 'demo', ...payload } })
    })
    const response = await route.fetch(request)
    return { status: response.status, body: await response.json() }
  }
  async function ask(payload = {}, method = 'predict') {
    return (await call(payload, method)).body.value
  }
  return { session, emit, turn, ask, call, calls, dispose: () => handlers['session/disposed'](session) }
}

test('同一轮只请求一次，跟随当前模型，自动压低推理档位并标记辅助用途', async () => {
  const { turn, ask, calls } = harness()
  turn(1)
  const results = await Promise.all([ask(), ask(), ask()])
  assert.equal(calls.length, 1)
  assert.deepEqual(results[0], { text: '请举一个例子。', turn: 1 })
  const { options } = calls[0]
  assert.equal(options.model, 'main')
  assert.equal(options.reasoningEffort, 'low')
  assert.equal(options.purpose, 'prompt-assistant')
  assert.deepEqual(JSON.parse(options.messages[0].content[0].text), [{ user: '问题1', assistant: '结论1' }])
  assert.equal(options.tools, undefined)
})

test('中止、失败和子代理不会触发模型', async () => {
  const { turn, ask, session, calls } = harness()
  for (const [i, kind] of ['aborted', 'error'].entries()) {
    turn(i + 1, kind)
    assert.equal(await ask(), null)
  }
  session.header.origin = 'subagent'
  turn(3)
  assert.equal(await ask(), null)
  assert.equal(calls.length, 0)
})

test('保留指定轮数并切换预测模型，结束会话后释放资源', async () => {
  const { turn, ask, calls, dispose } = harness()
  for (let n = 1; n <= 4; n++) turn(n)
  await ask({ depth: 2, provider: 'fixture', model: 'mini' })
  const { options, signal } = calls[0]
  assert.equal(options.model, 'mini')
  assert.deepEqual(JSON.parse(options.messages[0].content[0].text).map(x => x.user), ['问题3', '问题4'])
  assert.equal(await ask({ sessionId: 'another' }), null)
  dispose()
  assert.equal(signal.aborted, true)
  assert.equal(await ask(), null)
})

test('设置页只返回有可用模型的提供方，并带显示名', async () => {
  const { ask } = harness()
  assert.deepEqual(await ask({}, 'providers'), [
    { id: 'fixture', name: 'Fixture 渠道', models: [{ id: 'mini', name: 'Mini' }] },
    { id: 'second', name: 'second', models: [{ id: 'other', name: 'Other' }] }
  ])
  assert.deepEqual(await ask({ provider: 'fixture' }, 'models'), [{ id: 'mini', name: 'Mini' }])
})

test('已保存的提供方失效时回退到当前会话模型', async () => {
  const { turn, ask, calls } = harness()
  turn(1)
  await ask({ provider: 'removed', model: 'gone' })
  assert.equal(calls[0].options.model, 'main')
})

test('历史仅返回本会话单行用户消息，最近的在前，无模型请求', async () => {
  const message = (text, kind = 'user') => ({
    type: 'user/message', data: { source: { kind }, content: [{ type: 'text', text }] }
  })
  const { ask, calls } = harness([message('第一句'), message('系统注入', 'time-context'),
    message('多行\n粘贴'), message('第二句')])
  assert.deepEqual(await ask({}, 'history'), ['第二句', '第一句'])
  assert.deepEqual(await ask({ sessionId: 'other' }, 'history'), [])
  assert.equal(calls.length, 0)
})

test('续写剥离模型回显的前缀与尾部叠词，拒绝命令和多行，取消被替代的请求', async () => {
  const { turn, ask, calls } = harness([], [], [
    '请举一个例子。',
    '这段代码的性能瓶颈。'
  ])
  turn(1)
  for (const draft of ['/run', '@abc', '测试\n换行', '短']) {
    assert.equal(await ask({ draft }, 'continue'), undefined)
  }
  assert.equal(calls.length, 0)
  const result = await ask({ draft: '请举一' }, 'continue')
  assert.equal(result.text, '个例子。')
  assert.equal(JSON.parse(calls[0].options.messages[0].content[0].text).draft, '请举一')
  const overlap = await ask({ draft: '帮我分析这段代码的' }, 'continue')
  assert.equal(overlap.text, '性能瓶颈。')
  assert.equal(calls[0].signal.aborted, true)
  turn(2)
  assert.equal(calls[1].signal.aborted, true)
})

test('候选按索引复用，重复结果不展示，不自动重试，限制额外调用次数', async () => {
  const { turn, ask, calls } = harness()
  turn(1)
  const first = await ask()
  for (let index = 1; index <= 4; index++) {
    assert.equal(await ask({ index }), null)
    assert.equal(await ask({ index }), null)
  }
  assert.deepEqual(await ask(), first)
  assert.equal(calls.length, 4)
  assert.deepEqual(JSON.parse(calls[1].options.messages[0].content[0].text).已展示建议, [first.text])
})

test('候选请求失败只清掉该序号，重试同一序号和继续换条都能再请求', async () => {
  const { turn, call, calls } = harness([], [2], ['请举一个例子。', '再举一个例子。', '换个例子。'])
  turn(1)
  assert.deepEqual(await call({ index: 0 }), { status: 200, body: { value: { text: '请举一个例子。', turn: 1 } } })
  assert.equal((await call({ index: 1 })).status, 400)
  assert.deepEqual(await call({ index: 1 }), { status: 200, body: { value: { text: '再举一个例子。', turn: 1 } } })
  assert.deepEqual(await call({ index: 2 }), { status: 200, body: { value: { text: '换个例子。', turn: 1 } } })
  assert.equal(calls.length, 3)
  assert.deepEqual(JSON.parse(calls[2].options.messages[0].content[0].text).已展示建议, ['请举一个例子。', '再举一个例子。'])
})

test('首个预测失败后，后续候选仍可请求且不会卡死整轮', async () => {
  const { turn, call, calls } = harness([], [1])
  turn(1)
  assert.equal((await call()).status, 400)
  assert.equal(calls.length, 0)
  assert.equal((await call({ index: 1 })).status, 200)
  assert.equal(calls.length, 1)
})

test('风格、目标长度应用于辅助模型，不改写用户消息和预设的续写格式', async () => {
  const { turn, ask, calls } = harness()
  turn(1)
  const settings = { guidance: '多用具体例子', length: 80, timeout: 15 }
  await ask(settings)
  await ask({ ...settings, draft: '解释一下' }, 'continue')
  const [full, tail] = calls.map(call => call.options)
  assert.match(full.system, /80 个字/)
  assert.match(full.system, /多用具体例子/)
  assert.doesNotMatch(full.messages[0].content[0].text, /多用具体例子/)
  assert.match(tail.system, /后半句/)
  assert.match(tail.system, /多用具体例子/)
  assert.doesNotMatch(tail.system, /80 个字/)
})

test('越界的目标长度回退默认值，偏好限制 300 字', async () => {
  const { turn, ask, calls } = harness()
  turn(1)
  await ask({ guidance: '例'.repeat(500), length: 500 })
  const { system } = calls[0].options
  assert.match(system, /50 个字/)
  assert.ok(system.endsWith('例'.repeat(300)))
  assert.ok(!system.endsWith('例'.repeat(301)))
})

test('末尾纯工具调用无文本步骤不会清空本轮已有回答', async () => {
  const { emit, ask } = harness()
  emit('turn/start', { turn: 1 })
  emit('user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我生成文件' }] })
  emit('request/header', { header: { config: { provider: 'fixture', model: 'main' } } })
  emit('assistant/message', { message: { content: [{ type: 'text', text: '已生成目标报告。' }] } })
  // 最后一步只调用工具（无 text block）
  emit('assistant/message', { message: { content: [{ type: 'tool-call', id: 'c1', name: 'present_file', arguments: '{}' }] } })
  emit('turn/end', { turn: 1, reason: { kind: 'completed' } })
  assert.deepEqual(await ask(), { text: '请举一个例子。', turn: 1 })
})

test('输出清洗兼容 <think> 标签、前缀标签、粗体与多行解释', async () => {
  const { turn, ask } = harness([], [], [
    '<think>先思考用户意图</think>\n建议：**“先跑一遍单元测试确认没有回归”**\n补充说明：这一步最稳妥。'
  ])
  turn(1)
  assert.deepEqual(await ask(), { text: '先跑一遍单元测试确认没有回归', turn: 1 })
})

test('多颗悬浮药丸批量预测支持 JSON 数组与多行回退，换批去重且失败可重试', async () => {
  const { turn, call, calls } = harness([], [2], [
    '["跑一遍单测验证改动", "检查异常分支的回退", "整理一份变更摘要"]',
    '1. 跑一遍单测验证改动\n2. 补充高并发下的压测用例\n3. 检查构建打包体积'
  ])
  turn(1)
  const first = await call({ index: 0, count: 3 }, 'predictBatch')
  assert.equal(first.status, 200)
  assert.deepEqual(first.body.value, {
    items: ['跑一遍单测验证改动', '检查异常分支的回退', '整理一份变更摘要'],
    turn: 1
  })
  // 第 2 次调用模拟失败，不破坏已有批次且同序号重试可恢复
  assert.equal((await call({ index: 1, count: 3 }, 'predictBatch')).status, 400)
  const second = await call({ index: 1, count: 3 }, 'predictBatch')
  assert.equal(second.status, 200)
  // 第一条与上一批重复被自动过滤，保留后两条新方向
  assert.deepEqual(second.body.value, {
    items: ['补充高并发下的压测用例', '检查构建打包体积'],
    turn: 1
  })
  assert.equal(calls.length, 2)
})

test('流式返回 error 结束块时续写不会静默吞掉错误，历史会话可从快照恢复上下文', async () => {
  const snapshot = [
    { type: 'turn/start', data: { turn: 7 } },
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '旧会话问题' }] } },
    { type: 'request/header', data: { header: { config: { provider: 'fixture', model: 'main' } } } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '旧会话回答' }] } } },
    { type: 'turn/end', data: { turn: 7, reason: { kind: 'completed' } } }
  ]
  const { call, ask, calls } = harness(snapshot, [], [
    { chunks: [{ type: 'finish', reason: { kind: 'error', failure: { code: 'QUOTA', message: '余额不足' } } }] },
    '补充细节。',
    '手动刷新的下一句建议'
  ])
  // 旧会话未触发实时事件时自动预测保持静默（不偷跑额度）
  assert.equal(await ask(), null)
  // 停顿续写流式报错应返回 400 而非静默 200 null，且恢复了旧会话问答上下文
  const errRes = await call({ draft: '请继续' }, 'continue')
  assert.equal(errRes.status, 400)
  assert.deepEqual(JSON.parse(calls[0].options.messages[0].content[0].text).history, [
    { user: '旧会话问题', assistant: '旧会话回答' }
  ])
  const okCont = await call({ draft: '请继续' }, 'continue')
  assert.equal(okCont.status, 200)
  assert.equal(okCont.body.value.text, '补充细节。')
  // 手动触发预测（manual: true）可在旧会话上直接拉取建议
  const manualPred = await ask({ manual: true })
  assert.deepEqual(manualPred, { text: '手动刷新的下一句建议', turn: 7 })
})
