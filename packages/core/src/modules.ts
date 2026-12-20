// Playbook modules: Markdown with a small frontmatter block (see modules/*.md).

export const TRAITS = [
  'open_question',
  'complex_system',
  'low_domain_knowledge',
  'high_domain_knowledge',
  'has_hypothesis',
  'time_pressure',
  'cause_unknown',
  'recurring_problem',
  'many_candidates',
  'choose_between_options',
  'multiple_criteria',
  'communicate_result',
] as const

export type Trait = (typeof TRAITS)[number]

export const TRAIT_DESCRIPTIONS: Record<Trait, string> = {
  open_question: 'Broad "how can we ..." question, the answer is not obvious yet',
  complex_system: 'Many interacting parts, teams or factors',
  low_domain_knowledge: 'Little prior knowledge, no basis for a first answer',
  high_domain_knowledge: 'Enough experience to state a plausible first answer',
  has_hypothesis: 'There already is a concrete guess for the answer',
  time_pressure: 'The answer is needed fast',
  cause_unknown: 'Something broke or got worse and the cause is unknown',
  recurring_problem: 'The problem keeps coming back',
  many_candidates: 'Many possible causes, levers or tasks that need to be narrowed down',
  choose_between_options: 'Two or more concrete options exist',
  multiple_criteria: 'Several criteria matter for the decision',
  communicate_result: 'The analysis is done; the result must be presented',
}

export interface PlaybookModule {
  id: string
  title: string
  when_to_use: string
  avoid_when: string
  signals: string[]
  fits: Trait[]
  /** Markdown without frontmatter */
  body: string
  /** Full original Markdown */
  source: string
}

export function parseModule(source: string, fileName = '<module>'): PlaybookModule {
  const text = source.replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text)
  if (!match) throw new Error(`${fileName}: missing frontmatter`)
  const meta: Record<string, unknown> = {}
  for (const line of match[1]!.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const idx = line.indexOf(':')
    if (idx < 0) throw new Error(`${fileName}: invalid frontmatter line ${JSON.stringify(line)}`)
    const key = line.slice(0, idx).trim()
    const raw = line.slice(idx + 1).trim()
    meta[key] = raw.startsWith('[') ? JSON.parse(raw) : raw.replace(/^["']|["']$/g, '')
  }
  for (const key of ['id', 'title', 'when_to_use', 'avoid_when']) {
    if (typeof meta[key] !== 'string' || !meta[key]) throw new Error(`${fileName}: frontmatter needs "${key}"`)
  }
  const fits = (meta.fits ?? []) as string[]
  for (const t of fits) {
    if (!(TRAITS as readonly string[]).includes(t)) throw new Error(`${fileName}: unknown trait "${t}" in fits`)
  }
  return {
    id: meta.id as string,
    title: meta.title as string,
    when_to_use: meta.when_to_use as string,
    avoid_when: meta.avoid_when as string,
    signals: (meta.signals ?? []) as string[],
    fits: fits as Trait[],
    body: match[2]!.trim(),
    source: text,
  }
}

export function parseModules(raw: Record<string, string>): Record<string, PlaybookModule> {
  const result: Record<string, PlaybookModule> = {}
  for (const [file, source] of Object.entries(raw)) {
    const mod = parseModule(source, file)
    if (result[mod.id]) throw new Error(`duplicate module id "${mod.id}"`)
    result[mod.id] = mod
  }
  return result
}
