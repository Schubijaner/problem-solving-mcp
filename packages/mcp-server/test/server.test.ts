import { describe, expect, it } from 'vitest'
import worker from '../src/index'
import { MAX_BODY_BYTES } from '../src/mcp'
import { LIMITS } from '../src/server'

let id = 0
async function rpc(method: string, params: Record<string, unknown> = {}) {
  const res = await worker.fetch(
    new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
    }),
  )
  expect(res.status).toBe(200)
  const body = (await res.json()) as { result?: any; error?: any }
  if (body.error) throw new Error(JSON.stringify(body.error))
  return body.result
}

describe('MCP worker', () => {
  it('initializes statelessly', async () => {
    const r = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '0' },
    })
    expect(r.serverInfo.name).toBe('problem-solving')
    expect(r.instructions).toContain('frame_problem')
  })

  it('lists all tools, the solve prompt and the playbook resources', async () => {
    const tools = await rpc('tools/list')
    expect(tools.tools.map((t: { name: string }) => t.name).sort()).toEqual([
      'check_issue_tree',
      'choose_approach',
      'frame_problem',
      'get_playbook',
      'plan_analyses',
      'prioritize',
      'synthesize',
    ])
    const prompts = await rpc('prompts/list')
    expect(prompts.prompts.map((p: { name: string }) => p.name)).toEqual(['solve'])
    const resources = await rpc('resources/list')
    expect(resources.resources.map((r: { uri: string }) => r.uri)).toContain('problem-solving://modules/issue-tree')
  })

  it('runs frame_problem and returns structured content', async () => {
    const r = await rpc('tools/call', {
      name: 'frame_problem',
      arguments: { question: 'Our onboarding takes too long' },
    })
    expect(r.structuredContent.ok).toBe(false)
    expect(r.structuredContent.nextStep.action).toBe('ask_user')
  })

  it('accepts a recursive tree in check_issue_tree', async () => {
    const r = await rpc('tools/call', {
      name: 'check_issue_tree',
      arguments: {
        root: {
          label: 'Why is onboarding slow?',
          children: [
            { label: 'Tools', children: [{ label: 'Setup wizard', hypothesis: 'The wizard has too many steps for admins' }] },
            { label: 'People', hypothesis: 'CSMs have too many accounts each' },
          ],
        },
      },
    })
    expect(r.structuredContent.status).toBe('fix_structure')
    expect(r.content[1].text).toContain('Setup wizard')
  })

  it('serves playbooks, resources and the prompt', async () => {
    const pb = await rpc('tools/call', { name: 'get_playbook', arguments: { id: 'root-cause' } })
    expect(pb.content[0].text).toContain('## Steps')
    const res = await rpc('resources/read', { uri: 'problem-solving://modules/root-cause' })
    expect(res.contents[0].text).toContain('id: root-cause')
    const prompt = await rpc('prompts/get', { name: 'solve', arguments: { problem: 'Churn is up' } })
    expect(prompt.messages[0].content.text).toContain('Problem: Churn is up')
  })

  it('rejects invalid arguments', async () => {
    const r = await rpc('tools/call', { name: 'get_playbook', arguments: { id: 'nope' } })
    expect(r.isError).toBe(true)
  })

  it('rejects oversized strings and lists before any check runs', async () => {
    const longLabel = await rpc('tools/call', {
      name: 'frame_problem',
      arguments: { question: 'x'.repeat(LIMITS.text + 1) },
    })
    expect(longLabel.isError).toBe(true)
    const tooMany = await rpc('tools/call', {
      name: 'prioritize',
      arguments: {
        items: Array.from({ length: LIMITS.items + 1 }, (_, i) => ({ label: `Item ${i}`, impact: 3, effort: 3, confidence: 3 })),
      },
    })
    expect(tooMany.isError).toBe(true)
  })

  it('rejects trees that are too wide, too deep or too large', async () => {
    const call = (root: unknown) => rpc('tools/call', { name: 'check_issue_tree', arguments: { root } })
    const leaf = (i: number) => ({ label: `Leaf ${i}`, hypothesis: `Hypothesis ${i}` })

    const wide = { label: 'Root?', children: Array.from({ length: LIMITS.treeChildren + 1 }, (_, i) => leaf(i)) }
    expect((await call(wide)).isError).toBe(true)

    let deep: Record<string, unknown> = leaf(0)
    for (let d = 0; d <= LIMITS.treeDepth; d++) deep = { label: `Level ${d}`, children: [deep, leaf(d + 1)] }
    expect((await call(deep)).isError).toBe(true)

    // 12 × 12 + 13 nodes: every node within the width limit, the whole tree over the node limit
    const branch = (b: number) => ({
      label: `Branch ${b}`,
      children: Array.from({ length: LIMITS.treeChildren }, (_, i) => leaf(b * 100 + i)),
    })
    const large = { label: 'Root?', children: Array.from({ length: LIMITS.treeChildren }, (_, b) => branch(b)) }
    const r = await call(large)
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain(`at most ${LIMITS.treeNodes}`)
  })

  it('answers oversized bodies with 413', async () => {
    const res = await worker.fetch(
      new Request('https://example.com/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'frame_problem', arguments: { question: 'x'.repeat(MAX_BODY_BYTES) } },
        }),
      }),
    )
    expect(res.status).toBe(413)
  })

  it('answers GET with 405 and other paths with 404', async () => {
    expect((await worker.fetch(new Request('https://example.com/mcp'))).status).toBe(405)
    expect((await worker.fetch(new Request('https://example.com/'))).status).toBe(404)
  })
})
