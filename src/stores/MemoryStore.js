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
  constructor({ cleanupInterval = 60000 } = {}) {
    this._bans = new Map()
    this._cleanupInterval = cleanupInterval
    this._cleanupTimer = null
    this._cleanupLock = false
    this._startCleanup()
  }

  /**
   * @param {string} key
   * @param {number} expires - expiration unix timestamp in milliseconds
   * @return {Promise<number>} ban count
   */
  async incr(key, expires) {
    if (!key) {
      return 0
    }
    const count = this._get(key) + 1
    this._bans.set(key, { count, expires })
    return count
  }

  /**
   * Get ban by key
   * @param {string} key
   * @returns {Promise<number>} ban count
   */
  async get(key) {
    return this._get(key)
  }

  /**
   * @private
   * Get ban by key
   * @param {string} key
   * @returns {number} ban count
   */
  _get(key) {
    const payload = this._bans.get(key)
    if (payload && payload.expires < Date.now()) {
      this._bans.delete(key)
      return 0
    }
    return payload?.count || 0
  }

  /**
   * Get number of active bans
   *
   * @returns {Promise<number>}
   */
  async size() {
    return this._bans.size
  }

  /**
   * Clear all bans
   */
  async clear() {
    this._bans = new Map()
  }

  /**
   * @private
   * Start the cleanup interval timer
   */
  _startCleanup() {
    this._cleanupTimer = setInterval(() => {
      this._cleanupExpiredBans()
    }, this._cleanupInterval).unref()
  }

  /**
   * @private
   * Remove expired entries from the bans map asynchronously
   */
  async _cleanupExpiredBans() {
    if (this._cleanupLock) return
    this._cleanupLock = true
    const now = Date.now()
    let count = 0
    for (const [key, payload] of this._bans.entries()) {
      if (payload.expires < now) {
        this._bans.delete(key)
      }
      if (++count % 1000 === 0) {
        await new Promise((resolve) => process.nextTick(resolve))
      }
    }
    this._cleanupLock = false
  }

  /**
   * Destroy the store and stop the cleanup timer
   */
  destroy() {
    if (this._cleanupTimer) {
      clearInterval(this._cleanupTimer)
      this._cleanupTimer = null
    }
  }
}
