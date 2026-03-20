import { request } from 'veloze'
import { ban, banOnFailure } from './ban.js'

/** @typedef {import("veloze").Handler} Handler */
/** @typedef {import("veloze").ErrorHandler} ErrorHandler */
/** @typedef {import("./types.js").BanOptions} BanOptions */
/** @typedef {import("./types.js").Store} Store */

const { remoteAddress } = request

/**
 * @param {boolean} isBehindProxy
 * @returns {(req: object) => string}
 */
export const getIp = (isBehindProxy) => (req) =>
  remoteAddress(req, isBehindProxy) || ''

/**
 * Ban by IP Address. If the server is behind a proxy, use `X-Forwarded-For`
 * header to get the client IP address.
 * @param {Store} store
 * @param {object} [options]
 * @param {number} [options.max]
 * @param {boolean} [options.isBehindProxy=false]
 * @returns {Handler}
 */
export function banIp(store, options) {
  const { isBehindProxy = false, ...other } = options || {}
  const getKey = getIp(isBehindProxy)
  return ban(store, { ...other, getKey })
}

/**
 * Ban Ip on failure. This middleware should be used after all other
 * middlewares. If an error is thrown, the IP address will be incremented in the
 * store. If the IP address exceeds the max value, the client will be banned
 * until the key expires.
 * @param {object} [options]
 * @param {number[]} [options.statusCodes] An array of status codes that should
 * trigger the ban. If not provided, all errors will trigger the ban.
 * @returns {ErrorHandler}
 */
export function banIpOnFailure(options) {
  const { statusCodes = [401, 403], ...other } = options || {}
  return banOnFailure({ ...other, statusCodes })
}
