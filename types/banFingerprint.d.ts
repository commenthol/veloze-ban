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
export function banFingerprint(store: Store, options?: {
    max?: number | undefined;
    isBehindProxy?: boolean | undefined;
}): Handler;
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
export function banFingerprintOnFailure(options: {
    statusCodes?: number[] | undefined;
}): ErrorHandler;
export type Handler = import("veloze").Handler;
export type ErrorHandler = import("veloze").ErrorHandler;
export type BanOptions = import("./types.js").BanOptions;
export type Store = import("./types.js").Store;
