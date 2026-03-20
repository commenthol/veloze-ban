/** @typedef {import('../types.js').Ban} Ban */
/**
 * @extends {Store}
 */
export class MemoryStore {
    /**
     * Creates a new Memory store.
     *
     * **NOTE:** Do not use in production if scaling beyond one node instance is
     * required or if you run in cluster mode.
     *
     * @param {Object} [options]
     * @param {number} [options.cleanupInterval=60000] - cleanup interval in milliseconds
     */
    constructor({ cleanupInterval }?: {
        cleanupInterval?: number | undefined;
    });
    _bans: Map<any, any>;
    _cleanupInterval: number;
    _cleanupTimer: NodeJS.Timeout | null;
    _cleanupLock: boolean;
    /**
     * @param {string} key
     * @param {number} expires - expiration unix timestamp in milliseconds
     * @return {Promise<number>} ban count
     */
    incr(key: string, expires: number): Promise<number>;
    /**
     * Get ban by key
     * @param {string} key
     * @returns {Promise<number>} ban count
     */
    get(key: string): Promise<number>;
    /**
     * @private
     * Get ban by key
     * @param {string} key
     * @returns {number} ban count
     */
    private _get;
    /**
     * Get number of active bans
     *
     * @returns {Promise<number>}
     */
    size(): Promise<number>;
    /**
     * Clear all bans
     */
    clear(): Promise<void>;
    /**
     * @private
     * Start the cleanup interval timer
     */
    private _startCleanup;
    /**
     * @private
     * Remove expired entries from the bans map asynchronously
     */
    private _cleanupExpiredBans;
    /**
     * Destroy the store and stop the cleanup timer
     */
    destroy(): void;
}
export type Ban = import("../types.js").Ban;
