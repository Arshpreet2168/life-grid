import { build, preview } from 'vite'
await build({ build: { outDir: '.test-dist' } })
const server = await preview({ build: { outDir: '.test-dist' }, preview: { host: '127.0.0.1', port: 4174, strictPort: true } })
const close = () => server.httpServer.close(() => process.exit(0))
process.on('SIGTERM', close)
process.on('SIGINT', close)
