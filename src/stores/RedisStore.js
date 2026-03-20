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
  constructor(opts) {
    const { client } = opts || {}

    if (!client.options.keyPrefix) {
      client.options.keyPrefix = 'ban:'
    }

    this._keyPrefix = client.options.keyPrefix
    this._redis = client
  }

  /**
   * Increment ban count for a key
   * @param {string} key
   * @param {number} expires - expiration unix timestamp in milliseconds
   * @return {Promise<number>} ban count
   */
  async incr(key, expires) {
    if (!key || expires <= Date.now()) {
      return 0
    }
    const count = await this._redis
      .pipeline()
      .incr(key)
      .pexpireat(key, expires)
      .exec()
      .then((res) => res?.[0]?.[1] || 0)

    return +count
  }

  /**
   * Get ban count for a specific key
   * @param {string} key
   * @returns {Promise<number>} ban count
   */
  async get(key) {
    const count = await this._redis.get(key)
    return +(count || 0)
  }

  /**
   * Get number of active bans
   *
   * **NOTE:** Don't use very large ban sets!
   *
   * @returns {Promise<number>}
   */
  async size() {
    const keys = await this._redis.keys(`${this._keyPrefix}*`)
    return keys?.length || 0
  }

  /**
   * Clear all bans
   *
   * **NOTE:** Don't use very large ban sets!
   */
  async clear() {
    const keys = await this._redis.keys(`${this._keyPrefix}*`)
    if (keys?.length) {
      // need to strip keyPrefix as del prepends prefix but keys does not...
      const keyPrefixLen = this._keyPrefix.length
      const _keys = keys.map((key) => key.slice(keyPrefixLen))
      await this._redis.del(..._keys)
    }
  }
}
