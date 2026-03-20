/** @typedef {import('ioredis').Redis} Redis */
/** @typedef {import('../types.js').Store} Store */
/** @typedef {import('../types.js').Ban} Ban */
/**
 * @extends {Store}
 */
export class RedisStore {
    /**
     * Creates a new Redis store.
     *
     * @param {{
     *  client: Redis
     * }} opts store options
     * - client: redis client instance
     */
    constructor(opts: {
        client: Redis;
    });
    _keyPrefix: string;
    _redis: import("ioredis").default;
    /**
     * Increment ban count for a key
     * @param {string} key
     * @param {number} expires - expiration unix timestamp in milliseconds
     * @return {Promise<number>} ban count
     */
    incr(key: string, expires: number): Promise<number>;
    /**
     * Get ban count for a specific key
     * @param {string} key
     * @returns {Promise<number>} ban count
     */
    get(key: string): Promise<number>;
    /**
     * Get number of active bans
     *
     * **NOTE:** Don't use very large ban sets!
     *
     * @returns {Promise<number>}
     */
    size(): Promise<number>;
    /**
     * Clear all bans
     *
     * **NOTE:** Don't use very large ban sets!
     */
    clear(): Promise<void>;
}
export type Redis = import("ioredis").Redis;
export type Store = import("../types.js").Store;
export type Ban = import("../types.js").Ban;
