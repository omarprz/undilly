import { sendReminders } from './spaces.js'
import { fileURLToPath } from 'node:url'
await sendReminders(process.env.UNDILLY_DATA || fileURLToPath(new URL('../.data/', import.meta.url)))
