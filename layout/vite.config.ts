// B52 layout check: builds layout/index.html (the screens page) to dist-layout/, with the site's own
// config (same defines, plugins and CSS). Test-only: `npm run build` never reads this file.
//   SAFU_POOL_NETWORK=mainnet npx vite build --config layout/vite.config.ts
import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vite'
import type { ConfigEnv, UserConfig } from 'vite'
import site from '../vite.config'

const here = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig((env: ConfigEnv) =>
  mergeConfig((site as (e: ConfigEnv) => UserConfig)(env), {
    root: here,
    publicDir: fileURLToPath(new URL('../public', import.meta.url)),
    build: { outDir: fileURLToPath(new URL('../dist-layout', import.meta.url)), emptyOutDir: true },
  }),
)
