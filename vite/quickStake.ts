// Quick stake (B66): reads its settings and words at build time. The type in src/shell/quickstake/hq/index.ts is
// the list of keys; hq.test.ts checks both files against it, and an empty section fails the build here.
import { readFileSync } from 'node:fs'
import { parse } from 'smol-toml'

const DIR = new URL('../src/shell/quickstake/hq/', import.meta.url)
const SECTIONS = {
  settings: ['page', 'fees', 'cover', 'funding', 'lag', 'start', 'keys', 'import', 'save', 'phone'],
  text: ['close', 'approval', 'approvals', 'start', 'import', 'fund', 'work', 'done', 'backup', 'back', 'save', 'prove', 'cover', 'withdraw', 'guide', 'claim', 'backing', 'home', 'errors'],
} as const

export function quickStake() {
  const read = (name: keyof typeof SECTIONS) => {
    const cfg = parse(readFileSync(new URL(`${name}.toml`, DIR), 'utf8')) as Record<string, unknown>
    const missing = SECTIONS[name].filter((k) => cfg[k] == null)
    if (missing.length) throw new Error(`quickstake/hq/${name}.toml is missing: ${missing.join(', ')}`)
    return cfg
  }
  const settings = read('settings')
  const { url, parent, ...rest } = settings.keys as Record<string, string>
  const keys = { url: process.env.ROOF_KEYS_URL ?? url, parent: process.env.ROOF_KEYS_PARENT ?? parent }
  for (const [k, v] of Object.entries(keys)) {
    if (!v || new URL(v).origin !== v) throw new Error(`quickstake/hq/settings.toml: keys.${k} must be a bare address, got ${JSON.stringify(v)}`)
  }
  // The same address would put the words back within the main page's reach.
  if (keys.url === keys.parent) throw new Error('quickstake/hq/settings.toml: the key page needs its own address')
  return { quick: { settings: { ...settings, keys: rest }, text: read('text') }, keys }
}
