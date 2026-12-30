// The key page (B66): its own build in dist-keys/, served at its own address with nothing else on it.
import { defineConfig } from 'vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { quickStake } from './vite/quickStake.ts'

export default defineConfig(({ mode }) => {
  const quick = quickStake()
  return {
    base: '/',
    publicDir: false as const,
    build: { outDir: 'dist-keys', emptyOutDir: true, modulePreload: { polyfill: false }, rollupOptions: { input: ['keys.html'] } },
    plugins: [nodePolyfills({ include: ['buffer'], globals: { Buffer: true, global: true } })],
    define: { 'process.env.NODE_ENV': JSON.stringify(mode), __QUICK__: JSON.stringify(quick.quick), __KEYS__: JSON.stringify(quick.keys) },
  }
})
