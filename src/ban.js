import { HttpError, utils } from 'veloze'
import { logger } from '#utils/index.js'

/** @typedef {import("veloze").Handler} Handler */
/** @typedef {import("veloze").ErrorHandler} ErrorHandler */
/** @typedef {import("./types.js").Store} Store */

const log = logger()
const { ms } = utils

export const MAX = 10
export const DEFAULT_EXPIRES_IN_MS = '1min'
export const SYMBOL_BAN = Symbol('ban')

/**
 * @typedef {object} BanOptions
 * @property {(req: object) => string} options.getKey A function that takes the
 * request object and returns a string key to identify the client.
 * @property {number} [options.max] The maximum number of allowed requests before
 * banning. Default is 10.
 * @property {number|string} [options.expiresInMs] The time in milliseconds after
 * which the ban should expire. Default is 1min.
 * @property {(count: number) => number} [options.getExpiration] A function that
 * takes the current ban count and returns the expiration time in milliseconds.
 * If not provided, the expiration time from `expiresInMs` is used.
 * @property {(req: object) => string} [options.getKey] Not needed if the `getKey`
 * function is passed in the `ban` middleware. If not provided, the `getKey`
 * function from the `ban` middleware will be used.
 */

/**
 * Generic ban function that can be used to ban based on any key. The key is
 * determined by the `getKey` function passed in the options. The `getKey`
 * function should return a string that uniquely identifies the client (e.g. IP
 * address, user ID, etc.).
 * @param {Store} store
 * @param {BanOptions} options
 * @returns {Handler}
 */
export function ban(store, options) {
  const { max = MAX, getKey, expiresInMs = '1min', getExpiration } = options
  const _getExpiration = getExpiration || (() => ms(expiresInMs) || 0)

  return async function banHandler(req, res, next) {
    const key = getKey(req)
    try {
      const count = await store.get(key)
      const expiresIn = _getExpiration(count || 0)
      if (!key || count >= max) {
        res.setHeader('retry-after', Math.ceil(expiresIn / 1000))
        return next(new HttpError(429, 'Banned after too many failed requests'))
      }
      req[SYMBOL_BAN] = { key, count, store, expiresIn }
      next()
    } catch (err) {
      next(err)
    }
  }
}

/**
 * Ban on failure. This middleware should be used after all other middlewares.
 * If an error is thrown, the key will be incremented in the store. If the key
 * exceeds the max value, the client will be banned until the key expires.
 * Passes the error to the next middleware.
 * @param {object} [options]
 * @param {number[]} [options.statusCodes] An array of status codes that should
 * trigger the ban. If not provided, all errors will trigger the ban.
 * @returns {ErrorHandler}
 */
export function banOnFailure(options) {
  const { statusCodes } = options || {}

  return async function (err, req, _res, next) {
    // @ts-expect-error - err may not be an instance of HttpError
    const status = err.status || 500
    if (statusCodes && !statusCodes.includes(status)) {
      return next(err)
    }
    /**
     * @type {{key: string, store: Store, expiresIn: number}}
     */
    const { key, store, expiresIn = 0 } = req[SYMBOL_BAN] || {}
    if (key && store && expiresIn > 0) {
      try {
        await store.incr(key, expiresIn + Date.now())
      } catch (err) {
        log.error('Error incrementing ban count:', err)
      }
    }
    next(err)
  }
}

/**
 * Expiration function for backoff strategy. The expiration time increases
 * exponentially with the number of bans for a given key. The expiration time is
 * calculated as: `initialInterval * (retryMultiple ** count)`, where
 * `count` is the current ban count for the key. The expiration time is capped
 * at `maxInterval`.
 * @param {object} options
 * @param {object} [options]
 * @param {number} [options.maxInterval] The maximum interval in milliseconds.
 * Default is Infinity.
 * @param {number} [options.initialInterval] The initial interval in
 * milliseconds. Default is 100ms.
 * @param {number} [options.retryMultiple]  The multiple to apply to the
 * interval after each retry. Default is 2.
 * @returns {(count: number) => number}
 */
export function getBackoffExpiration(options) {
  const {
    maxInterval = Infinity,
    initialInterval = 100,
    retryMultiple = 2
  } = options || {}

  return (count) => {
    let delay = initialInterval * retryMultiple ** count
    if (maxInterval) {
      delay = Math.min(delay, maxInterval)
    }
    return delay
  }
}
