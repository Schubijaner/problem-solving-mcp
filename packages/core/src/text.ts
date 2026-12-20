// Small, dependency-free text helpers used by the deterministic checks.

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'at', 'from', 'is',
  'are', 'be', 'was', 'were', 'it', 'its', 'this', 'that', 'these', 'those', 'our', 'we', 'us',
  'their', 'they', 'not', 'no', 'too', 'very', 'as', 'than', 'into', 'per', 'via',
])

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}%€$]+/gu, ' ')
    .trim()
}

export function wordCount(text: string): number {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

/** Very small stemmer: good enough to match "costs"/"cost" or "pricing"/"price". */
function stem(word: string): string {
  if (word.length <= 4) return word
  for (const suffix of ['ing', 'ies', 'es', 'ed', 's', 'e']) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      return word.slice(0, -suffix.length)
    }
  }
  return word
}

export function tokens(text: string): Set<string> {
  return new Set(
    normalize(text)
      .split(' ')
      .filter((w) => w && !STOPWORDS.has(w))
      .map(stem),
  )
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1
  let inter = 0
  for (const t of a) if (b.has(t)) inter++
  return inter / (a.size + b.size - inter)
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  // Two fixed rows, swapped each step: no allocation in the inner loop
  let prev = new Uint32Array(b.length + 1)
  let cur = new Uint32Array(b.length + 1)
  for (let j = 0; j <= b.length; j++) prev[j] = j
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i
    const ca = a.charCodeAt(i - 1)
    for (let j = 1; j <= b.length; j++) {
      const sub = prev[j - 1]! + (ca === b.charCodeAt(j - 1) ? 0 : 1)
      const del = prev[j]! + 1
      const ins = cur[j - 1]! + 1
      cur[j] = sub < del ? (sub < ins ? sub : ins) : del < ins ? del : ins
    }
    const t = prev
    prev = cur
    cur = t
  }
  return prev[b.length]!
}

/**
 * Character similarity is only computed up to this length. It catches typos and near-identical short labels;
 * for longer text token overlap is the better signal, and Levenshtein (O(n·m)) gets expensive on a public endpoint.
 */
const MAX_CHAR_SIM_LENGTH = 60

/** Normalized form and tokens of a text, computed once when the same text is compared many times. */
export interface Prepared {
  norm: string
  toks: Set<string>
}

export function prepare(text: string): Prepared {
  return { norm: normalize(text), toks: tokens(text) }
}

/** 0 = unrelated, 1 = identical. Max of token overlap and (for short text) character similarity. */
export function similarity(a: string | Prepared, b: string | Prepared): number {
  const pa = typeof a === 'string' ? prepare(a) : a
  const pb = typeof b === 'string' ? prepare(b) : b
  if (!pa.norm || !pb.norm) return pa.norm === pb.norm ? 1 : 0
  const tokenSim = jaccard(pa.toks, pb.toks)
  const longer = Math.max(pa.norm.length, pb.norm.length)
  // Levenshtein is at least the length difference, so this bounds charSim from above
  const charSimBound = Math.min(pa.norm.length, pb.norm.length) / longer
  if (longer > MAX_CHAR_SIM_LENGTH || charSimBound <= tokenSim) return tokenSim
  const charSim = 1 - levenshtein(pa.norm, pb.norm) / longer
  return Math.max(tokenSim, charSim)
}

/** Short, stable hash (djb2, hex) used for question ids. */
export function shortHash(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0')
}

const PLACEHOLDER = /^(tbd|tba|todo|n\/?a|unknown|unclear|none|nothing|-+|\?+|\.+|x+|open|later)$/i

export function isBlankOrPlaceholder(text: string | undefined | null): boolean {
  if (text == null) return true
  const t = text.trim()
  return t === '' || PLACEHOLDER.test(t)
}

export function containsAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(text))
}

export function quote(text: string): string {
  return `'${text.trim()}'`
}
