// Quick stake (B66): reads its settings and words at build time. The type in src/shell/quickstake/hq/index.ts is
// the list of keys; hq.test.ts checks both files against it, and an empty section fails the build here.
import { readFileSync } from 'node:fs'
import { parse } from 'smol-toml'

const DIR = new URL('../src/shell/quickstake/hq/', import.meta.url)
const SECTIONS = {
  settings: ['page', 'fees', 'cover', 'funding', 'lag', 'start', 'phone'],
  text: ['close', 'approval', 'approvals', 'start', 'fund', 'work', 'done', 'backup', 'back', 'prove', 'cover', 'withdraw', 'guide', 'claim', 'backing', 'errors'],
} as const

export function quickStake() {
  const read = (name: keyof typeof SECTIONS) => {
    const cfg = parse(readFileSync(new URL(`${name}.toml`, DIR), 'utf8')) as Record<string, unknown>
    const missing = SECTIONS[name].filter((k) => cfg[k] == null)
    if (missing.length) throw new Error(`quickstake/hq/${name}.toml is missing: ${missing.join(', ')}`)
    return cfg
  }
  return { settings: read('settings'), text: read('text') }
}
