import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import {
  TRAITS,
  TRAIT_DESCRIPTIONS,
  checkFraming,
  checkSynthesis,
  checkTree,
  chooseApproach,
  planAnalyses,
  prioritize,
  type TreeNode,
} from '@problem-solving-mcp/core'
import { moduleIds, modules } from './modules'

export const SERVER_NAME = 'problem-solving'
export const SERVER_VERSION = '0.1.0'

const INSTRUCTIONS = `Tools for solving problems in a structured way. The model does the thinking; these tools validate each step and say what comes next.

Flow: frame_problem → choose_approach → get_playbook → check_issue_tree → prioritize → plan_analyses → synthesize.

Rules:
- Start with frame_problem. Do not propose solutions before the framing passes and check_issue_tree returns status "passed".
- Every result has "nextStep". Follow it. When it says ask_user, ask the user instead of guessing.
- The server is stateless: always send the complete current state (whole framing, whole tree).`

function result(data: { ok: boolean } & Record<string, unknown>, markdownKey?: string): CallToolResult {
  const md = markdownKey && typeof data[markdownKey] === 'string' ? (data[markdownKey] as string) : ''
  const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify(data, null, 2) }]
  if (md) content.push({ type: 'text', text: md })
  return { content, structuredContent: data }
}

/**
 * Upper bounds on every input. The endpoint is public and some checks are quadratic (pairwise similarity of
 * siblings), so oversized input is rejected by the schema before any check runs. The bounds sit well above
 * what the checks themselves accept (e.g. 7 children per node, depth 4), so normal use gets the checks'
 * own, more helpful feedback instead of a schema error.
 */
export const LIMITS = {
  /** Labels, ids, names, dates */
  label: 300,
  /** One or two sentences: hypotheses, criteria, answers, evidence */
  text: 1000,
  /** Free text: problem, context, situation */
  longText: 3000,
  /** Lists of short strings: constraints, out of scope, evidence */
  list: 20,
  /** Candidates, analyses */
  items: 30,
  /** Synthesis arguments */
  arguments: 10,
  /** MECE answers per call */
  answers: 100,
  /** Tree */
  treeChildren: 12,
  treeDepth: 8,
  treeNodes: 150,
} as const

const label = () => z.string().max(LIMITS.label)
const text = () => z.string().max(LIMITS.text)
const longText = () => z.string().max(LIMITS.longText)

const treeNode: z.ZodType<TreeNode> = z.lazy(() =>
  z.object({
    label: label().describe('Branch or leaf; the root is the framed question'),
    hypothesis: text()
      .optional()
      .describe('Required on leaves: a claim that an analysis can confirm or reject'),
    children: z.array(treeNode).max(LIMITS.treeChildren).optional(),
  }),
)

/** Root node with bounds on total size and depth (per-node bounds are in treeNode). */
const treeRoot = treeNode.superRefine((root, ctx) => {
  let nodes = 0
  let depth = 0
  const stack: [TreeNode, number][] = [[root, 0]]
  while (stack.length) {
    const [node, d] = stack.pop()!
    nodes++
    depth = Math.max(depth, d)
    for (const child of node.children ?? []) stack.push([child, d + 1])
  }
  if (nodes > LIMITS.treeNodes) {
    ctx.addIssue({ code: 'custom', message: `The tree has ${nodes} nodes; at most ${LIMITS.treeNodes} are accepted.` })
  }
  if (depth > LIMITS.treeDepth) {
    ctx.addIssue({ code: 'custom', message: `The tree is ${depth} levels deep; at most ${LIMITS.treeDepth} are accepted.` })
  }
})

const score = (what: string) => z.number().int().min(1).max(5).describe(what)

export function createServer(): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: INSTRUCTIONS },
  )

  server.registerTool(
    'frame_problem',
    {
      title: 'Frame the problem',
      description:
        'Step 1. Call before any analysis, also with an incomplete framing: the result lists the gaps and ' +
        'the questions to ask the user. Repeat until ok is true.',
      inputSchema: {
        question: text().describe('The question to answer, phrased as one question'),
        decisionMaker: label().optional().describe('Person or role who decides based on the answer'),
        successCriteria: text()
          .optional()
          .describe('How success is measured: number, threshold or observable outcome'),
        timeframe: label().optional().describe('By when the answer or result is needed'),
        constraints: z.array(text()).max(LIMITS.list).optional().describe('Budget, people, technology, regulation, ...'),
        outOfScope: z.array(text()).max(LIMITS.list).optional().describe('What is deliberately not looked at'),
        context: longText().optional().describe('Optional background'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input) => result({ ...checkFraming(input) }, 'statement'),
  )

  server.registerTool(
    'choose_approach',
    {
      title: 'Choose an approach',
      description:
        'Step 2. Recommends a playbook for the framed question, with reasons, a planned sequence and the ' +
        'full decision matrix. You may overrule the ranking if the matrix shows a better fit; say why.',
      inputSchema: {
        problem: longText().trim().min(1).describe('The framed question, optionally with one or two sentences of context'),
        traits: z
          .array(z.enum(TRAITS))
          .max(TRAITS.length)
          .optional()
          .describe(
            'Characteristics of the problem:\n' +
              TRAITS.map((t) => `- ${t}: ${TRAIT_DESCRIPTIONS[t]}`).join('\n'),
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input) => result({ ok: true, ...chooseApproach(modules, input) }),
  )

  server.registerTool(
    'get_playbook',
    {
      title: 'Get playbook',
      description: 'Steps, checkpoints, output template and pitfalls of one approach.',
      inputSchema: { id: z.enum(moduleIds).describe('Playbook id, e.g. from choose_approach') },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const m = modules[id]!
      return {
        content: [{ type: 'text', text: `# ${m.title}\n\nUse when: ${m.when_to_use}\nAvoid when: ${m.avoid_when}\n\n${m.body}` }],
      }
    },
  )

  server.registerTool(
    'check_issue_tree',
    {
      title: 'Check issue tree',
      description:
        'Step 3. Checks the structure of an issue or hypothesis tree (duplicates, single children, leaves without ' +
        'hypothesis, too many items, balance) and returns MECE questions you must answer. Send the whole tree ' +
        'every time, plus meceAnswers for the questions of the previous call. Passes only when the structure is ' +
        'clean and every question has a real answer.',
      inputSchema: {
        root: treeRoot.describe('Root node: the framed question, with children'),
        meceAnswers: z
          .array(
            z.object({
              questionId: label().describe('id from meceQuestions of the previous call'),
              answer: text().describe('Concrete case or the boundary/splitting logic, not just "no"'),
            }),
          )
          .max(LIMITS.answers)
          .optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ root, meceAnswers }) => result({ ...checkTree(root, { meceAnswers }) }, 'markdown'),
  )

  server.registerTool(
    'prioritize',
    {
      title: 'Prioritize',
      description:
        'Step 4. Scores candidates (usually the leaves of the passed tree) by impact, effort and confidence and ' +
        'returns the ranking, quadrants and the 80/20 focus set.',
      inputSchema: {
        items: z
          .array(
            z.object({
              id: label().optional().describe('Tree path of the leaf, e.g. "1.2"'),
              label: label(),
              hypothesis: text().optional(),
              impact: score('1 = minor, 5 = decisive for the success criteria'),
              effort: score('1 = hours, 5 = months; include time, money, attention and risk'),
              confidence: score('1 = guess, 5 = backed by data'),
              rationale: text().optional().describe('One sentence why these scores'),
            }),
          )
          .min(1)
          .max(LIMITS.items),
        focusShare: z
          .number()
          .min(0.5)
          .max(1)
          .optional()
          .describe('Share of expected impact the focus set should cover (default 0.8)'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ items, focusShare }) => result({ ...prioritize(items, { focusShare }) }, 'markdown'),
  )

  server.registerTool(
    'plan_analyses',
    {
      title: 'Plan analyses',
      description:
        'Step 5. Checks that each focus hypothesis has a concrete analysis, a data source and a kill criterion ' +
        '(the result that would prove it wrong), and returns a work plan.',
      inputSchema: {
        analyses: z
          .array(
            z.object({
              hypothesis: text(),
              analysis: text().describe('Concrete analysis: which data, compared how, over which period'),
              dataSource: text().optional(),
              killCriterion: text().describe('Result that would prove the hypothesis wrong'),
              owner: label().optional(),
              due: label().optional(),
            }),
          )
          .min(1)
          .max(LIMITS.items),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ analyses }) => result({ ...planAnalyses(analyses) }, 'markdown'),
  )

  server.registerTool(
    'synthesize',
    {
      title: 'Check synthesis',
      description:
        'Step 6. Checks the final answer against the pyramid principle (answer first, 2–5 distinct arguments, ' +
        'evidence for each, SCQA intro, decision needed) and returns a one-page summary.',
      inputSchema: {
        governingThought: text().describe('The answer to the framed question, in one or two sentences'),
        situation: longText().optional().describe('Undisputed facts'),
        complication: longText().optional().describe('What changed or what is at stake'),
        question: text().optional().describe('The framed question'),
        arguments: z
          .array(
            z.object({
              point: text().describe('Key argument as a statement'),
              evidence: z.array(text()).max(LIMITS.list).describe('Numbers, sources, analysis results'),
            }),
          )
          .max(LIMITS.arguments)
          .describe('2–5 key arguments'),
        decisionNeeded: text().optional().describe('What the decision maker has to decide or do, by when'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input) => result({ ...checkSynthesis(input) }, 'markdown'),
  )

  server.registerPrompt(
    'solve',
    {
      title: 'Solve a problem step by step',
      description: 'Work on a problem with the structured problem-solving flow',
      argsSchema: { problem: longText().describe('The problem in your own words') },
    },
    ({ problem }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              'Work on this problem with the problem-solving tools. Start with frame_problem, ask me what is ' +
              'missing, and do not propose solutions before check_issue_tree passes. Follow nextStep in every ' +
              `tool result.\n\nProblem: ${problem}`,
          },
        },
      ],
    }),
  )

  for (const m of Object.values(modules)) {
    const uri = `problem-solving://modules/${m.id}`
    server.registerResource(
      m.id,
      uri,
      { title: m.title, description: m.when_to_use, mimeType: 'text/markdown' },
      async () => ({ contents: [{ uri, mimeType: 'text/markdown', text: m.source }] }),
    )
  }

  return server
}
