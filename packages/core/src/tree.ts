import { hasErrors, type Issue, type NextStep } from './types'
import { isBlankOrPlaceholder, normalize, prepare, quote, shortHash, similarity, wordCount } from './text'

export interface TreeNode {
  label: string
  hypothesis?: string
  children?: TreeNode[]
}

export interface MeceAnswer {
  /** id of a question returned by a previous check_issue_tree call */
  questionId: string
  answer: string
}

export interface TreeCheckOptions {
  meceAnswers?: MeceAnswer[]
  /** Children per node above which a warning is raised (default 5) */
  softMaxChildren?: number
  /** Children per node above which an error is raised (default 7) */
  hardMaxChildren?: number
  /** Depth (root = 0) above which a warning is raised (default 4) */
  maxDepth?: number
}

export interface MeceQuestion {
  id: string
  kind: 'overlap' | 'completeness'
  /** Path of the parent node, e.g. "1.2" (root = "0") */
  path: string
  question: string
  answered: boolean
}

export interface Leaf {
  path: string
  label: string
  hypothesis?: string
}

export type TreeStatus = 'fix_structure' | 'answer_mece_questions' | 'passed'

export interface TreeCheckResult {
  ok: boolean
  status: TreeStatus
  issues: Issue[]
  meceQuestions: MeceQuestion[]
  stats: { nodes: number; leaves: number; depth: number }
  leaves: Leaf[]
  markdown: string
  mermaid: string
  nextStep: NextStep
}

const CATCH_ALL = /^(other|others|misc|miscellaneous|rest|remaining|various|general|etc\.?|sonstiges|andere)$/i
const NEAR_DUPLICATE = 0.8
const OVERLAP_QUESTION = 0.3
const THIN_ANSWER = /^(yes|no|none|n\/?a|ok|okay|fine|nothing|nope|correct|true|false|no overlap|it is complete|complete)\.?$/i
const MIN_ANSWER_CHARS = 20

interface Visited {
  node: TreeNode
  path: string
  depth: number
  children: TreeNode[]
}

function walk(root: TreeNode): Visited[] {
  const out: Visited[] = []
  const visit = (node: TreeNode, path: string, depth: number) => {
    const children = node.children ?? []
    out.push({ node, path, depth, children })
    children.forEach((c, i) => visit(c, path === '0' ? `${i + 1}` : `${path}.${i + 1}`, depth + 1))
  }
  visit(root, '0', 0)
  return out
}

export function checkTree(root: TreeNode, options: TreeCheckOptions = {}): TreeCheckResult {
  const softMax = options.softMaxChildren ?? 5
  const hardMax = options.hardMaxChildren ?? 7
  const maxDepth = options.maxDepth ?? 4

  const nodes = walk(root)
  const issues: Issue[] = []
  const questions: Omit<MeceQuestion, 'answered'>[] = []
  const leaves: Leaf[] = []

  const label = (n: TreeNode) => n.label?.trim() ?? ''

  if (!root.children?.length) {
    issues.push({
      code: 'tree_empty',
      severity: 'error',
      path: '0',
      message: 'The tree has no branches yet. Split the root question into 2–5 parts.',
    })
  }
  if (label(root) && !label(root).endsWith('?')) {
    issues.push({
      code: 'root_not_a_question',
      severity: 'warning',
      path: '0',
      message: 'The root should be the framed question, phrased as a question.',
    })
  }

  for (const { node, path, depth, children } of nodes) {
    const name = label(node)

    if (isBlankOrPlaceholder(name)) {
      issues.push({ code: 'label_missing', severity: 'error', path, message: `Node ${path} has no label.` })
    } else if (path !== '0' && CATCH_ALL.test(name)) {
      issues.push({
        code: 'catch_all_branch',
        severity: 'warning',
        path,
        message: `${quote(name)} is a catch-all branch. It hides what is missing; name the cases it contains.`,
      })
    }

    if (depth > maxDepth) {
      issues.push({
        code: 'too_deep',
        severity: 'warning',
        path,
        message: `Node ${quote(name)} is ${depth} levels deep. Usually 3 levels are enough; stop when one analysis can answer a leaf.`,
      })
    }

    // ---- leaves ----
    if (children.length === 0) {
      if (path === '0') continue
      leaves.push({ path, label: name, hypothesis: node.hypothesis?.trim() || undefined })
      const h = node.hypothesis?.trim() ?? ''
      if (isBlankOrPlaceholder(h)) {
        issues.push({
          code: 'leaf_without_hypothesis',
          severity: 'error',
          path,
          message: `Leaf ${quote(name)} has no hypothesis.`,
          question: `What do you expect to find under ${quote(name)}? State it as a claim that can turn out false.`,
        })
      } else {
        if (h.endsWith('?')) {
          issues.push({
            code: 'hypothesis_is_question',
            severity: 'warning',
            path,
            message: `The hypothesis of ${quote(name)} is a question. Turn it into a claim that data can confirm or reject.`,
          })
        }
        if (normalize(h) === normalize(name) || wordCount(h) < 4) {
          issues.push({
            code: 'hypothesis_is_topic',
            severity: 'warning',
            path,
            message: `The hypothesis of ${quote(name)} reads like a topic, not a testable claim.`,
          })
        }
      }
      continue
    }

    // ---- inner nodes ----
    if (children.length === 1) {
      issues.push({
        code: 'single_child',
        severity: 'error',
        path,
        message: `${quote(name)} has only one child (${quote(label(children[0]!))}). A single child is a rename, not a split: merge it or add the missing siblings.`,
      })
    }
    if (children.length > hardMax) {
      issues.push({
        code: 'too_many_children',
        severity: 'error',
        path,
        message: `${quote(name)} has ${children.length} children. Group them under an intermediate level (2–5 per node).`,
      })
    } else if (children.length > softMax) {
      issues.push({
        code: 'many_children',
        severity: 'warning',
        path,
        message: `${quote(name)} has ${children.length} children. Check whether some belong together.`,
      })
    }

    // pairwise sibling comparison
    let topPair: { i: number; j: number; sim: number } | undefined
    const overlapPairs: { i: number; j: number; sim: number }[] = []
    const prepared = children.map((c) => prepare(label(c)))
    for (let i = 0; i < children.length; i++) {
      for (let j = i + 1; j < children.length; j++) {
        const a = label(children[i]!)
        const b = label(children[j]!)
        if (!a || !b) continue
        const sim = similarity(prepared[i]!, prepared[j]!)
        if (prepared[i]!.norm === prepared[j]!.norm) {
          issues.push({
            code: 'duplicate_branch',
            severity: 'error',
            path,
            message: `${quote(name)} contains ${quote(a)} twice.`,
          })
        } else if (sim >= NEAR_DUPLICATE) {
          issues.push({
            code: 'near_duplicate_branch',
            severity: 'warning',
            path,
            message: `${quote(a)} and ${quote(b)} under ${quote(name)} look almost the same.`,
          })
        }
        if (sim >= OVERLAP_QUESTION && sim < 1) overlapPairs.push({ i, j, sim })
        if (!topPair || sim > topPair.sim) topPair = { i, j, sim }
      }
    }

    // MECE questions only for nodes with at least two children
    if (children.length >= 2) {
      const childLabels = children.map(label)
      const fingerprint = `${normalize(name)}|${childLabels.map(normalize).join('|')}`
      if (!overlapPairs.length && topPair) overlapPairs.push(topPair)
      for (const { i, j } of overlapPairs) {
        const a = childLabels[i]!
        const b = childLabels[j]!
        questions.push({
          id: `overlap-${shortHash(`${fingerprint}#${normalize(a)}#${normalize(b)}`)}`,
          kind: 'overlap',
          path,
          question: `Under ${quote(name)}: do ${quote(a)} and ${quote(b)} overlap? Name a concrete case that could belong to both, or state the boundary that separates them.`,
        })
      }
      questions.push({
        id: `complete-${shortHash(fingerprint)}`,
        kind: 'completeness',
        path,
        question: `Under ${quote(name)}: which realistic case falls under none of ${childLabels.map(quote).join(', ')}? If there is none, name the splitting logic that makes the list complete.`,
      })
    }
  }

  // ---- balance ----
  const leafDepths = nodes.filter((n) => n.children.length === 0 && n.path !== '0')
  if (leafDepths.length) {
    const max = Math.max(...leafDepths.map((n) => n.depth))
    const shallow = leafDepths.filter((n) => n.depth < max - 1)
    if (shallow.length) {
      issues.push({
        code: 'unbalanced_depth',
        severity: 'warning',
        message:
          `The tree is unbalanced: leaves at depth ${max} next to leaves at depth ${Math.min(...shallow.map((n) => n.depth))} ` +
          `(${shallow.map((n) => quote(label(n.node))).join(', ')}). Either those branches are underexplored or the deep ones are too detailed.`,
      })
    }
  }

  // ---- answers ----
  const answers = new Map<string, string>()
  for (const a of options.meceAnswers ?? []) answers.set(a.questionId, a.answer?.trim() ?? '')
  const knownIds = new Set(questions.map((q) => q.id))
  const meceQuestions: MeceQuestion[] = questions.map((q) => {
    const answer = answers.get(q.id)
    if (answer === undefined) return { ...q, answered: false }
    const thin = answer.length < MIN_ANSWER_CHARS || THIN_ANSWER.test(answer)
    if (thin) {
      issues.push({
        code: 'mece_answer_too_thin',
        severity: 'warning',
        path: q.path,
        message: `The answer to ${q.id} is too short to show the question was actually considered. Give a concrete case or the splitting logic.`,
      })
    }
    return { ...q, answered: !thin }
  })
  const stale = [...answers.keys()].filter((id) => !knownIds.has(id))
  if (stale.length) {
    issues.push({
      code: 'stale_mece_answers',
      severity: 'warning',
      message: `Answers for ${stale.join(', ')} no longer match the tree (the branch changed). Answer the current questions instead.`,
    })
  }

  const structureOk = !hasErrors(issues)
  const openQuestions = meceQuestions.filter((q) => !q.answered)
  const status: TreeStatus = !structureOk ? 'fix_structure' : openQuestions.length ? 'answer_mece_questions' : 'passed'

  const nextStep: NextStep =
    status === 'fix_structure'
      ? {
          action: 'fix_and_retry',
          instruction:
            'Fix the errors listed in issues, then call check_issue_tree again with the whole tree. Do not propose solutions yet.',
        }
      : status === 'answer_mece_questions'
        ? {
            action: 'fix_and_retry',
            instruction:
              'Structure is fine. Think through each open MECE question. If the answer reveals an overlap or a gap, change the tree; ' +
              'otherwise call check_issue_tree again with the same tree and meceAnswers [{questionId, answer}]. ' +
              'Ask the user when you lack the knowledge to answer.',
          }
        : {
            action: 'prioritize',
            instruction:
              'The tree passes. Show it to the user (markdown), then score the leaves with prioritize (impact, effort, confidence).',
          }

  return {
    ok: status === 'passed',
    status,
    issues,
    meceQuestions,
    stats: {
      nodes: nodes.length,
      leaves: leaves.length,
      depth: Math.max(0, ...nodes.map((n) => n.depth)),
    },
    leaves,
    markdown: renderTreeMarkdown(root),
    mermaid: renderTreeMermaid(root),
    nextStep,
  }
}

export function renderTreeMarkdown(root: TreeNode): string {
  const lines: string[] = [`**${root.label?.trim() || '(root)'}**`]
  const visit = (node: TreeNode, prefix: string, path: string) => {
    const children = node.children ?? []
    children.forEach((child, i) => {
      const childPath = path ? `${path}.${i + 1}` : `${i + 1}`
      const last = i === children.length - 1
      const h = child.hypothesis?.trim()
      lines.push(`${prefix}${last ? '└─' : '├─'} ${childPath} ${child.label?.trim()}${h ? ` → H: ${h}` : ''}`)
      visit(child, prefix + (last ? '   ' : '│  '), childPath)
    })
  }
  visit(root, '', '')
  return '```\n' + lines.join('\n') + '\n```'
}

export function renderTreeMermaid(root: TreeNode): string {
  const lines = ['flowchart LR']
  const esc = (s: string) => s.replace(/"/g, '#quot;').replace(/\n/g, ' ')
  let counter = 0
  const visit = (node: TreeNode): string => {
    const id = `n${counter++}`
    const h = node.hypothesis?.trim()
    lines.push(`  ${id}["${esc(node.label?.trim() ?? '')}${h ? `<br/><i>H: ${esc(h)}</i>` : ''}"]`)
    for (const child of node.children ?? []) lines.push(`  ${id} --> ${visit(child)}`)
    return id
  }
  visit(root)
  return lines.join('\n')
}
