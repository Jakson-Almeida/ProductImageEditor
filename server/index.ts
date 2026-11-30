import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: path.join(rootDir, '.env'), quiet: true })

const apiKey = process.env.OPEN_ROUTER_API_KEY || process.env.OPENROUTER_API_KEY
const replicateApiKey = process.env.REPLICATE_API_KEY || process.env.REPLICATE_API_TOKEN
const port = Number(process.env.PORT) || 8787
const host = process.env.HOST || '127.0.0.1'

const app = createApp({
  apiKey,
  replicateApiKey,
  staticDir: path.join(rootDir, 'dist'),
})

app.listen(port, host, () => {
  console.log(`[api] AI Studio em http://${host}:${port}`)
  if (!apiKey) {
    console.warn('[api] OPEN_ROUTER_API_KEY não encontrada no .env: a geração de imagens ficará indisponível.')
  }
  if (!replicateApiKey) {
    console.warn('[api] REPLICATE_API_KEY não encontrada no .env: remover fundo ficará indisponível.')
  }
})
