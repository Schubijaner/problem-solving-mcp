import { describe, expect, it } from 'vitest'
import { checkTree, type TreeNode } from '../src'

const leaf = (label: string, hypothesis = `${label} is the main driver of slow onboarding`): TreeNode => ({ label, hypothesis })

const goodTree: TreeNode = {
  label: 'How can we cut time to first value below 3 days?',
  children: [
    { label: 'Before kickoff', children: [leaf('Contract handover'), leaf('Account provisioning')] },
    { label: 'During setup', children: [leaf('Data import'), leaf('SSO configuration')] },
    { label: 'After setup', children: [leaf('Training sessions'), leaf('First report built')] },
  ],
}

const codes = (r: ReturnType<typeof checkTree>) => r.issues.map((i) => i.code)

function answerAll(tree: TreeNode) {
  const first = checkTree(tree)
  return checkTree(tree, {
    meceAnswers: first.meceQuestions.map((q) => ({
      questionId: q.id,
      answer: 'They are separated by the phase of the customer journey, every step falls in exactly one phase.',
    })),
  })
}

describe('checkTree', () => {
  it('asks MECE questions before passing a structurally clean tree', () => {
    const r = checkTree(goodTree)
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(r.status).toBe('answer_mece_questions')
    expect(r.ok).toBe(false)
    // one completeness question per inner node with >= 2 children, plus at least one overlap question each
    expect(r.meceQuestions.filter((q) => q.kind === 'completeness')).toHaveLength(4)
    expect(r.meceQuestions.filter((q) => q.kind === 'overlap').length).toBeGreaterThanOrEqual(4)
    expect(r.stats).toEqual({ nodes: 10, leaves: 6, depth: 2 })
  })

  it('passes once every question has a real answer', () => {
    const r = answerAll(goodTree)
    expect(r.status).toBe('passed')
    expect(r.ok).toBe(true)
    expect(r.nextStep.action).toBe('prioritize')
    expect(r.leaves.map((l) => l.path)).toEqual(['1.1', '1.2', '2.1', '2.2', '3.1', '3.2'])
  })

  it('does not accept one-word answers', () => {
    const first = checkTree(goodTree)
    const r = checkTree(goodTree, { meceAnswers: first.meceQuestions.map((q) => ({ questionId: q.id, answer: 'no' })) })
    expect(r.status).toBe('answer_mece_questions')
    expect(codes(r)).toContain('mece_answer_too_thin')
  })

  it('invalidates answers when a branch changes', () => {
    const first = checkTree(goodTree)
    const answers = first.meceQuestions.map((q) => ({ questionId: q.id, answer: 'A detailed answer with the boundary between them.' }))
    const changed: TreeNode = structuredClone(goodTree)
    changed.children![0]!.children![1]!.label = 'User invites'
    const r = checkTree(changed, { meceAnswers: answers })
    expect(r.status).toBe('answer_mece_questions')
    expect(codes(r)).toContain('stale_mece_answers')
  })

  it('finds single children, missing hypotheses and duplicates', () => {
    const r = checkTree({
      label: 'Why is onboarding slow?',
      children: [
        { label: 'Tools', children: [leaf('Setup wizard')] },
        { label: 'People', children: [leaf('CSM capacity'), { label: 'CSM capacity' }, { label: 'Training' }] },
      ],
    })
    expect(r.status).toBe('fix_structure')
    expect(codes(r)).toEqual(expect.arrayContaining(['single_child', 'leaf_without_hypothesis', 'duplicate_branch']))
    expect(r.issues.filter((i) => i.code === 'leaf_without_hypothesis')).toHaveLength(2)
    expect(r.nextStep.action).toBe('fix_and_retry')
  })

  it('reports catch-all branches, too many children and an empty tree', () => {
    const many = Array.from({ length: 8 }, (_, i) => leaf(`Factor number ${i + 1} alpha${i}`))
    const r = checkTree({ label: 'What drives churn?', children: [...many, leaf('Other')] })
    expect(codes(r)).toEqual(expect.arrayContaining(['too_many_children', 'catch_all_branch']))
    expect(codes(checkTree({ label: 'Question?' }))).toContain('tree_empty')
  })

  it('warns about unbalanced depth and near duplicates', () => {
    const r = checkTree({
      label: 'How can we grow revenue?',
      children: [
        leaf('Pricing'),
        {
          label: 'Volume',
          children: [
            { label: 'New customers', children: [leaf('Inbound leads'), leaf('Outbound leads')] },
            leaf('Existing customer'),
            leaf('Existing customers'),
          ],
        },
      ],
    })
    expect(codes(r)).toEqual(expect.arrayContaining(['unbalanced_depth', 'near_duplicate_branch']))
  })

  it('renders markdown and mermaid', () => {
    const r = checkTree(goodTree)
    expect(r.markdown).toContain('├─ 1 Before kickoff')
    expect(r.markdown).toContain('└─ 3.2 First report built → H:')
    expect(r.mermaid.startsWith('flowchart LR')).toBe(true)
    expect(r.mermaid).toContain('n0 --> n1')
  })
})
