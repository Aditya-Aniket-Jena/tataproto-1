import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
const path = (p) => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig({
  root: path('./apps/web/'),
  resolve:{alias:{'@contracts':path('./packages/contracts/index.ts'),'@domain':path('./packages/domain')}},
  build:{outDir:path('./dist'),emptyOutDir:true,chunkSizeWarningLimit:950},
  server:{host:'127.0.0.1',proxy:{'/api':'http://127.0.0.1:8766'}}
})
