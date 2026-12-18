import { fileURLToPath } from 'node:url'
import { createApp } from './app'
import { createDb } from './db/client'
import { repairProjections } from './db/repair-projections'
import { seedIfEmpty } from './db/seed'

const filename = fileURLToPath(new URL('../data/expim.db', import.meta.url))
const appDb = createDb(filename)
seedIfEmpty(appDb)
repairProjections(appDb)
const port = Number(process.env.PORT ?? 3001)
createApp(appDb).listen(port, () => {
  console.log(`API http://localhost:${port}`)
})
