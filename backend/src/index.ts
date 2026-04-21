import { bootstrap, buildDeps, createApp } from './app'
import { config } from './config'
import { logger } from './infra/logger'

export { createApp, buildDeps, bootstrap }

async function main() {
  const { app } = await bootstrap()
  try {
    await app.listen({ port: config.port, host: config.bindHost })
    logger.info(
      { port: config.port, bind: config.bindHost, mock: config.mock },
      '🚀 Station backend ready',
    )
  } catch (err) {
    logger.error({ err }, 'Failed to start backend')
    process.exit(1)
  }
}

const isEntry = import.meta.url === `file://${process.argv[1]}`
if (isEntry) void main()
