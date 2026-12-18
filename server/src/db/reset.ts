import { fileURLToPath } from 'node:url'
import { createDb } from './client'
import { resetToBaseline } from './seed'

const filename = fileURLToPath(new URL('../../data/expim.db', import.meta.url))
const app = createDb(filename)
resetToBaseline(app)
console.log('База сброшена к тестовым данным')
