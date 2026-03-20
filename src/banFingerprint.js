import crypto from 'node:crypto'
import { getIp } from './banIp.js'
import { ban, banOnFailure } from './ban.js'

/** @typedef {import("veloze").Handler} Handler */
/** @typedef {import("veloze").ErrorHandler} ErrorHandler */
/** @typedef {import("./types.js").BanOptions} BanOptions */
/** @typedef {import("./types.js").Store} Store */

const getFingerprint = (isBehindProxy) => {
  const getIpFn = getIp(isBehindProxy)
  return (req) => {
    const {
      'user-agent': userAgent,
      'accept-language': acceptLanguage,
      'accept-encoding': acceptEncoding,
      referer,
      origin
    } = req.headers

    const ip = getIpFn(req)
    // Combine relevant headers into a single string
    const data = `${userAgent}|${acceptLanguage}|${acceptEncoding}|${ip}|${referer || origin}`
    // Hash the combined string to create a fingerprint
    return crypto.createHash('md5').update(data).digest('hex')
  }
}

/**
 * Ban by fingerprint. This middleware should be used after all other middlewares.
 * If an error is thrown, the fingerprint will be incremented in the store. If the
 * fingerprint exceeds the max value, the client will be banned until the key expires.
 * @param {Store} store
 * @param {object} [options]
 * @param {number} [options.max]
 * @param {boolean} [options.isBehindProxy=false]
 * @returns {Handler}
 */
export function banFingerprint(store, options) {
  const { isBehindProxy = false, ...other } = options || {}
  const getKey = getFingerprint(isBehindProxy)
  return ban(store, { ...other, getKey })
}

/**
 * Ban Fingerprint on failure. This middleware should be used after all other
 * middlewares. If an error is thrown, the fingerprint will be incremented in the
 * store. If the fingerprint exceeds the max value, the client will be banned
 * until the key expires.
 * @param {object} options
 * @param {number[]} [options.statusCodes] An array of status codes that should
 * trigger the ban. If not provided, all errors will trigger the ban.
 * @returns {ErrorHandler}
 */
export function banFingerprintOnFailure(options) {
  const { statusCodes = [401, 403], ...other } = options || {}
  return banOnFailure({ ...other, statusCodes })
}
