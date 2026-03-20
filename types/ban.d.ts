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
export function ban(store: Store, options: BanOptions): Handler;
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
export function banOnFailure(options?: {
    statusCodes?: number[] | undefined;
}): ErrorHandler;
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
export function getBackoffExpiration(options?: object): (count: number) => number;
export const MAX: 10;
export const DEFAULT_EXPIRES_IN_MS: "1min";
export const SYMBOL_BAN: unique symbol;
export type BanOptions = {
    /**
     * A function that takes the
     * request object and returns a string key to identify the client.
     */
    getKey?: (req: object) => string;
    /**
     * The maximum number of allowed requests before
     * banning. Default is 10.
     */
    max?: number | undefined;
    /**
     * The time in milliseconds after
     * which the ban should expire. Default is 1min.
     */
    expiresInMs?: string | number | undefined;
    /**
     * A function that
     * takes the current ban count and returns the expiration time in milliseconds.
     * If not provided, the expiration time from `expiresInMs` is used.
     */
    getExpiration?: ((count: number) => number) | undefined;
};
export type Handler = import("veloze").Handler;
export type ErrorHandler = import("veloze").ErrorHandler;
export type Store = import("./types.js").Store;
