/**
 * Ban by IP Address. If the server is behind a proxy, use `X-Forwarded-For`
 * header to get the client IP address.
 * @param {Store} store
 * @param {object} [options]
 * @param {number} [options.max]
 * @param {boolean} [options.isBehindProxy=false]
 * @returns {Handler}
 */
export function banIp(store: Store, options?: {
    max?: number | undefined;
    isBehindProxy?: boolean | undefined;
}): Handler;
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
export function banIpOnFailure(options?: {
    statusCodes?: number[] | undefined;
}): ErrorHandler;
export function getIp(isBehindProxy: boolean): (req: object) => string;
export type Handler = import("veloze").Handler;
export type ErrorHandler = import("veloze").ErrorHandler;
export type BanOptions = import("./types.js").BanOptions;
export type Store = import("./types.js").Store;
