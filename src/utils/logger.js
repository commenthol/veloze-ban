import { Log } from 'debug-level'

export const logger = (namespace = '') => new Log(`@veloze/ban${namespace}`)
