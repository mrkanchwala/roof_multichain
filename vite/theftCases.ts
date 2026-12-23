// "Real theft or fake?" page (B64): loads and checks hq/real-or-fake.toml and hq/theft-cases.toml at build
// time, so a half-empty or unchecked set of cases can never go live.

type Table = Record<string, unknown>
export type Truth = 'real' | 'fake'

export interface TheftCase {
  id: string
  truth: Truth
  title: string
  quote: string
  staked_usd: number
  staked_ago: string
  lost_usd: number
  lost_asset: string
  reason: string
  /** The live scan's answer; null on a placeholder. */
  safu: Truth | null
  /** The transaction's page; null on a placeholder. */
  tx_url: string | null
  report: { url: string; label: string } | null
  placeholder: boolean
}

interface Rules { cards_per_round: number; min_per_side: number; min_total: number; min_usd: number; max_usd: number; banned_phrases: string[] }

const RULE_KEYS = ['cards_per_round', 'min_per_side', 'min_total', 'min_usd', 'max_usd', 'banned_phrases']
const COPY_KEYS = ['title', 'lead', 'start', 'start_note', 'placeholder_note', 'ask', 'truth_real', 'truth_fake',
  'verdict_pending', 'tx_link', 'score_line', 'score_line_perfect', 'again', 'share', 'share_done', 'share_text',
  'score_note', 'scan_title', 'rules_title', 'fake_cost', 'next_lead', 'next_pool', 'next_stake']
const TEXT_KEYS = ['id', 'theft_type', 'title', 'quote', 'staked_ago', 'lost_asset', 'reason', 'chain']
const TX_SHAPE: Record<string, RegExp> = {
  eth: /^0x[0-9a-fA-F]{64}$/,
  solana: /^[1-9A-HJ-NP-Za-km-z]{86,88}$/,
  stellar: /^[0-9a-f]{64}$/,
}

const table = (v: unknown) => (v ?? {}) as Table
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isTruth = (v: unknown): v is Truth => v === 'real' || v === 'fake'
const isWebLink = (v: unknown): v is string => isText(v) && /^https:\/\/[^\s]+$/.test(v)

/** What is wrong with one case ([] when nothing is). */
function caseProblems(c: Table, rules: Rules, explorers: Table): string[] {
  const bad = TEXT_KEYS.filter((k) => !isText(c[k])).map((k) => `${k} is missing`)
  if (!isTruth(c.truth)) bad.push('truth must be "real" or "fake"')
  if (typeof c.staked_usd !== 'number' || c.staked_usd <= 0) bad.push('staked_usd must be a number above 0')
  if (typeof c.lost_usd !== 'number' || c.lost_usd < rules.min_usd || c.lost_usd > rules.max_usd)
    bad.push(`lost_usd must be ${rules.min_usd} to ${rules.max_usd}`)
  if (!isText(explorers[String(c.chain)]) || !TX_SHAPE[String(c.chain)]) bad.push(`chain ${String(c.chain)} is not known`)
  const story = `${String(c.title)} ${String(c.quote)}`.toLowerCase()
  for (const phrase of rules.banned_phrases) if (story.includes(phrase.toLowerCase())) bad.push(`the story says "${phrase}"`)
  if (c.placeholder === true) return bad

  if (!TX_SHAPE[String(c.chain)]?.test(String(c.tx))) bad.push(`tx is not a ${String(c.chain)} transaction id`)
  if (c.safu !== c.truth) bad.push('safu (the live scan answer) must match the truth')
  const hasReport = isWebLink(c.report_url) && isText(c.report_label)
  if (c.truth === 'real' && !hasReport) bad.push('a real theft needs report_url (https) and report_label')
  if (c.truth === 'fake' && (c.report_url != null || c.report_label != null)) bad.push('a staged fake has no report')
  return bad
}

function pageCase(c: Table, explorers: Table): TheftCase {
  const placeholder = c.placeholder === true
  return {
    id: c.id as string, truth: c.truth as Truth, title: c.title as string, quote: c.quote as string,
    staked_usd: c.staked_usd as number, staked_ago: c.staked_ago as string,
    lost_usd: c.lost_usd as number, lost_asset: c.lost_asset as string, reason: c.reason as string,
    safu: placeholder ? null : (c.safu as Truth),
    tx_url: placeholder ? null : String(explorers[String(c.chain)]).replace('{tx}', String(c.tx)),
    report: !placeholder && c.truth === 'real' ? { url: c.report_url as string, label: c.report_label as string } : null,
    placeholder,
  }
}

/** The page's settings, copy and cases, or an error naming every problem. `on` = the site has the page:
 *  when the cases are live, or in a preview build. With the page off, no case reaches the bundle. */
export function theftPage(settings: Table, bank: Table, preview: boolean) {
  const rulesTable = table(settings.rules), copy = table(settings.copy), explorers = table(settings.explorers)
  const steps = (settings.steps ?? []) as Table[]
  const missing = [
    ...RULE_KEYS.filter((k) => rulesTable[k] == null).map((k) => `rules.${k}`),
    ...COPY_KEYS.filter((k) => !isText(copy[k])).map((k) => `copy.${k}`),
    ...(steps.length && steps.every((s) => isText(s.name) && isText(s.text)) ? [] : ['[[steps]] name/text']),
  ]
  if (missing.length) throw new Error(`hq/real-or-fake.toml is missing: ${missing.join(', ')}`)
  const rules = rulesTable as unknown as Rules
  if (typeof bank.live !== 'boolean') throw new Error('hq/theft-cases.toml: live must be true or false')

  const cases = (bank.cases ?? []) as Table[]
  const problems = cases.flatMap((c, i) => caseProblems(c, rules, explorers).map((p) => `${String(c.id ?? `case ${i + 1}`)}: ${p}`))
  for (const key of ['id', 'tx']) {
    const values = cases.map((c) => c[key]).filter((v) => v != null).map((v) => String(v).toLowerCase())
    for (const v of new Set(values.filter((x, i) => values.indexOf(x) !== i))) problems.push(`${key} ${v} is used twice`)
  }
  for (const side of ['real', 'fake']) {
    const n = cases.filter((c) => c.truth === side).length
    if (n < rules.min_per_side) problems.push(`${n} ${side} cases, at least ${rules.min_per_side} needed`)
  }
  if (cases.length < rules.min_total) problems.push(`${cases.length} cases, at least ${rules.min_total} needed`)
  const placeholders = cases.filter((c) => c.placeholder === true)
  if (bank.live && placeholders.length) problems.push(`live = true with ${placeholders.length} placeholder cases`)
  if (problems.length) throw new Error(`hq/theft-cases.toml:\n${problems.join('\n')}`)

  const on = bank.live || preview
  return { on, page: { rules: { cards_per_round: rules.cards_per_round }, copy, steps, cases: on ? cases.map((c) => pageCase(c, explorers)) : [] } }
}
