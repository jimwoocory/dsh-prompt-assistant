export const inject = ['llm']

// 仅供隔离的兼容性测试使用。实现 Harness 模型适配器，不发送网络请求。
export function apply(ctx) {
  const model = {
    provider: 'local-preview',
    id: 'demo',
    name: '本地测试',
    context: { contextWindow: 100000 },
    reasoning: {
      efforts: [
        { id: 'low', name: 'Low' },
        { id: 'high', name: 'High' }
      ],
      defaultEffort: 'high'
    }
  }
  ctx.llm.registerAdapter([model.provider], {
    providerInfo: id => ({ id, name: model.name }),
    providerRetryPolicy() {}, imageRequestPricing() {}, imageRequestTarget() {},
    async listModels() { return [model] },
    async resolveModel() { return model },
    async prepareCall() { return { model, stream: this.stream } },
    async *stream(opts) {
      const msg = opts.messages[0]
      let text = '这是一条本地测试回答。'
      if (msg?.source?.kind === 'dsh-prompt-assistant') {
        const input = JSON.parse(msg.content[0].text)
        const isBatch = typeof opts.system === 'string' && opts.system.includes('JSON 字符串数组')
        if (input.draft) {
          text = '解释一下'
        } else if (isBatch) {
          text = input.已展示建议
            ? JSON.stringify(['再补充一组压测对比', '检查异常断连时的重试策略', '把结论整理成简要清单'])
            : JSON.stringify(['能举一个缓存未命中的例子吗？', '补一组并发读写的边界测试', '对比一下过期淘汰与主动刷新'])
        } else {
          text = input.已展示建议 ? '第二条追问：对比一下缓存雪崩与击穿' : '能举一个缓存的例子吗？'
        }
      }
      await new Promise(resolve => setTimeout(resolve, 450))
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 20 } }
      yield { type: 'finish', reason: { kind: 'stop' }, replayState: { response: {}, blocks: [{}] } }
    }
  })
}
