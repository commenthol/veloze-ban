import { strict as assert } from 'node:assert'
import { describe, it, before, beforeEach, afterEach } from 'mocha'
import { createConnection } from 'node:net'
import Redis from 'ioredis'
import { RedisStore } from '../src/index.js'

/**
 * Check if Redis is reachable on localhost:6379
 */
function isRedisReachable() {
  return new Promise((resolve) => {
    const socket = createConnection({ host: 'localhost', port: 6379, timeout: 1000 })

    socket.on('connect', () => {
      socket.destroy()
      resolve(true)
    })

    socket.on('error', () => {
      resolve(false)
    })

    socket.on('timeout', () => {
      socket.destroy()
      resolve(false)
    })
  })
}

describe('RedisStore', () => {
  before(async function() {
    const isReachable = await isRedisReachable()
    if (!isReachable) {
      this.skip()
    }
  })
  let redis
  let store

  beforeEach(async () => {
    redis = new Redis({
      host: 'localhost',
      port: 6379,
      db: 15, // Use test database
      lazyConnect: false
    })

    await redis.flushdb()
    store = new RedisStore({ client: redis })
  })

  afterEach(async () => {
    await redis.flushdb()
    await redis.quit()
  })

  describe('incr()', () => {
    it('should increment ban counter starting from 1', async () => {
      const count = await store.incr('key1', Date.now() + 60000)
      assert.equal(count, 1)
    })

    it('should increment counter multiple times', async () => {
      const count1 = await store.incr('key1', Date.now() + 60000)
      const count2 = await store.incr('key1', Date.now() + 60000)
      const count3 = await store.incr('key1', Date.now() + 60000)

      assert.equal(count1, 1)
      assert.equal(count2, 2)
      assert.equal(count3, 3)
    })

    it('should return 0 for empty key', async () => {
      const count = await store.incr('', Date.now() + 60000)
      assert.equal(count, 0)
    })

    it('should return 0 for expired timestamp', async () => {
      const count = await store.incr('key1', Date.now() - 1000)
      assert.equal(count, 0)
    })

    it('should return 0 for timestamp equal to now', async () => {
      const count = await store.incr('key1', Date.now())
      assert.equal(count, 0)
    })

    it('should handle multiple different keys independently', async () => {
      const count1 = await store.incr('key1', Date.now() + 60000)
      const count2 = await store.incr('key2', Date.now() + 60000)
      const count3 = await store.incr('key1', Date.now() + 60000)

      assert.equal(count1, 1)
      assert.equal(count2, 1)
      assert.equal(count3, 2)

      const size = await store.size()
      assert.equal(size, 2)
    })

    it('should set expiration via pexpireat', async () => {
      const futureTime = Date.now() + 60000
      await store.incr('key1', futureTime)

      const ttl = await redis.pttl('key1')
      // TTL should be close to 60000ms (within a reasonable margin)
      assert(ttl > 0 && ttl <= 62000, `Expected TTL > 0 and <= 62000ms, got ${ttl}`)
    })
  })

  describe('get()', () => {
    it('should return 0 for non-existent keys', async () => {
      const count = await store.get('non-existent')
      assert.equal(count, 0)
    })

    it('should return the current counter for existing keys', async () => {
      await store.incr('key1', Date.now() + 60000)
      await store.incr('key1', Date.now() + 60000)

      const count = await store.get('key1')
      assert.equal(count, 2)
    })

    it('should return 0 for expired keys', async () => {
      // Set expiration to expire immediately
      await store.incr('key1', Date.now() + 100)

      // Wait for expiration
      await new Promise(resolve => setTimeout(resolve, 150))

      const count = await store.get('key1')
      assert.equal(count, 0)
    })

    it('should handle multiple keys independently', async () => {
      await store.incr('key1', Date.now() + 60000)
      await store.incr('key1', Date.now() + 60000)
      await store.incr('key2', Date.now() + 60000)

      const count1 = await store.get('key1')
      const count2 = await store.get('key2')

      assert.equal(count1, 2)
      assert.equal(count2, 1)
    })

    it('should return number type', async () => {
      await store.incr('key1', Date.now() + 60000)
      const count = await store.get('key1')

      assert.strictEqual(typeof count, 'number')
    })
  })

  describe('size()', () => {
    it('should return 0 for empty store', async () => {
      const size = await store.size()
      assert.equal(size, 0)
    })

    it('should return correct number of active bans', async () => {
      await store.incr('key1', Date.now() + 60000)
      await store.incr('key2', Date.now() + 60000)
      await store.incr('key3', Date.now() + 60000)

      const size = await store.size()
      assert.equal(size, 3)
    })

    it('should not count expired keys in size after expiration', async () => {
      await store.incr('expired', Date.now() + 100)
      await store.incr('active', Date.now() + 60000)

      let size = await store.size()
      assert.equal(size, 2)

      // Wait for expiration
      await new Promise(resolve => setTimeout(resolve, 150))

      size = await store.size()
      assert.equal(size, 1)
    })

    it('should update size when incrementing new keys', async () => {
      let size = await store.size()
      assert.equal(size, 0)

      await store.incr('key1', Date.now() + 60000)
      size = await store.size()
      assert.equal(size, 1)

      await store.incr('key2', Date.now() + 60000)
      size = await store.size()
      assert.equal(size, 2)
    })

    it('should respect key prefix', async () => {
      // Add some keys with the ban prefix
      await store.incr('key1', Date.now() + 60000)
      await store.incr('key2', Date.now() + 60000)

      // Add a key without the ban prefix directly to Redis (using a client without prefix)
      const unprefixedRedis = new Redis({
        host: 'localhost',
        port: 6379,
        db: 15
      })
      await unprefixedRedis.set('other:key', '999')

      const size = await store.size()
      // Should only count keys with ban: prefix
      assert.equal(size, 2)

      await unprefixedRedis.quit()
    })
  })

  describe('clear()', () => {
    it('should clear all bans', async () => {
      await store.incr('key1', Date.now() + 60000)
      await store.incr('key2', Date.now() + 60000)
      await store.incr('key3', Date.now() + 60000)

      const sizeBefore = await store.size()
      assert.equal(sizeBefore, 3)

      await store.clear()

      const sizeAfter = await store.size()
      assert.equal(sizeAfter, 0)
    })

    it('should allow adding bans after clear', async () => {
      await store.incr('key1', Date.now() + 60000)
      await store.clear()

      const count1 = await store.incr('key1', Date.now() + 60000)
      const count2 = await store.get('key1')

      assert.equal(count1, 1)
      assert.equal(count2, 1)
    })

    it('should work on empty store', async () => {
      const size1 = await store.size()
      await store.clear()
      const size2 = await store.size()

      assert.equal(size1, 0)
      assert.equal(size2, 0)
    })

    it('should not affect keys without ban prefix', async () => {
      // Add keys with and without the ban prefix
      await store.incr('key1', Date.now() + 60000)

      const unprefixedRedis = new Redis({
        host: 'localhost',
        port: 6379,
        db: 15
      })
      await unprefixedRedis.set('other:key', '999')

      await store.clear()

      const size = await store.size()
      assert.equal(size, 0)

      // Verify other:key still exists
      const value = await unprefixedRedis.get('other:key')
      assert.equal(value, '999')

      await unprefixedRedis.quit()
    })
  })

  describe('custom key prefix', () => {
    it('should use custom key prefix if provided', async () => {
      const customRedis = new Redis({
        host: 'localhost',
        port: 6379,
        db: 15,
        keyPrefix: 'custom:'
      })

      await customRedis.flushdb()
      const customStore = new RedisStore({ client: customRedis })

      await customStore.incr('mykey', Date.now() + 60000)

      // Verify the key was stored with custom prefix using unprefixed client
      const unprefixedRedis = new Redis({
        host: 'localhost',
        port: 6379,
        db: 15
      })
      const value = await unprefixedRedis.get('custom:mykey')
      assert.equal(value, '1')

      await customRedis.flushdb()
      await customRedis.quit()
      await unprefixedRedis.quit()
    })

    it('should set default ban prefix if none provided', async () => {
      const defaultRedis = new Redis({
        host: 'localhost',
        port: 6379,
        db: 15
      })

      await defaultRedis.flushdb()
      const defaultStore = new RedisStore({ client: defaultRedis })

      await defaultStore.incr('mykey', Date.now() + 60000)

      // Verify the key was stored with default 'ban:' prefix using unprefixed client
      const unprefixedRedis = new Redis({
        host: 'localhost',
        port: 6379,
        db: 15
      })
      const value = await unprefixedRedis.get('ban:mykey')
      assert.equal(value, '1')

      await defaultRedis.flushdb()
      await defaultRedis.quit()
      await unprefixedRedis.quit()
    })
  })

  describe('edge cases', () => {
    it('should handle rapid successive increments', async () => {
      const promises = []
      for (let i = 0; i < 100; i++) {
        promises.push(store.incr('rapid-key', Date.now() + 60000))
      }

      const results = await Promise.all(promises)
      const finalCount = await store.get('rapid-key')

      assert.equal(finalCount, 100)
      results.reduce((expectedCount, actualCount) => {
        assert.equal(actualCount, expectedCount)
        return expectedCount + 1
      }, 1)
    })

    it('should handle keys with special characters', async () => {
      const specialKeys = [
        '192.168.1.1',
        'user@example.com',
        'key-with-dashes',
        'key.with.dots',
        'key:with:colons'
      ]

      for (const key of specialKeys) {
        await store.incr(key, Date.now() + 60000)
      }

      const size = await store.size()
      assert.equal(size, specialKeys.length)

      for (const key of specialKeys) {
        const count = await store.get(key)
        assert.equal(count, 1)
      }
    })

    it('should handle very large expiration times', async () => {
      const veryFutureTime = Date.now() + 365 * 24 * 60 * 60 * 1000 // 1 year
      const count = await store.incr('future-key', veryFutureTime)
      const retrieved = await store.get('future-key')

      assert.equal(count, 1)
      assert.equal(retrieved, 1)
    })

    it('should handle concurrent get and incr operations', async () => {
      const operations = []

      // Mix of incr and get operations
      for (let i = 0; i < 50; i++) {
        if (i % 2 === 0) {
          operations.push(store.incr('concurrent-key', Date.now() + 60000))
        } else {
          operations.push(store.get('concurrent-key'))
        }
      }

      const results = await Promise.all(operations)
      const finalCount = await store.get('concurrent-key')

      assert(finalCount > 0)
    })

    it('should handle refresh of existing key with new expiration', async () => {
      const time1 = Date.now() + 30000
      const time2 = Date.now() + 60000

      const count1 = await store.incr('refresh-key', time1)
      let ttl1 = await redis.pttl('refresh-key')

      // Small delay to ensure time passes
      await new Promise(resolve => setTimeout(resolve, 10))

      const count2 = await store.incr('refresh-key', time2)
      let ttl2 = await redis.pttl('refresh-key')

      assert.equal(count1, 1)
      assert.equal(count2, 2)
      // TTL should be updated to the new expiration time
      assert(ttl2 > ttl1, `Expected ttl2 (${ttl2}) > ttl1 (${ttl1})`)
    })

    it('should return 0 when incr called with null key', async () => {
      const count = await store.incr(null, Date.now() + 60000)
      assert.equal(count, 0)
    })

    it('should handle return value as number', async () => {
      const count = await store.incr('key1', Date.now() + 60000)
      assert.strictEqual(typeof count, 'number')
      assert.equal(count, 1)
    })
  })

  describe('Redis expiration', () => {
    it('should automatically expire keys after TTL', async () => {
      const futureTime = Date.now() + 200
      await store.incr('expiring-key', futureTime)

      let count = await store.get('expiring-key')
      assert.equal(count, 1)

      // Wait for expiration
      await new Promise(resolve => setTimeout(resolve, 300))

      count = await store.get('expiring-key')
      assert.equal(count, 0)
    })

    it('should respect millisecond precision expiration', async () => {
      const futureTime = Date.now() + 250
      await store.incr('precise-key', futureTime)

      // Should still exist after 100ms
      await new Promise(resolve => setTimeout(resolve, 100))
      let count = await store.get('precise-key')
      assert.equal(count, 1)

      // Should be expired after another 200ms
      await new Promise(resolve => setTimeout(resolve, 200))
      count = await store.get('precise-key')
      assert.equal(count, 0)
    })
  })

  describe('async behavior', () => {
    it('should return promises', async () => {
      const promise = store.incr('key1', Date.now() + 60000)
      assert(promise instanceof Promise)

      const result = await promise
      assert.strictEqual(typeof result, 'number')
    })

    it('should be compatible with Promise.all()', async () => {
      const promises = [
        store.incr('key1', Date.now() + 60000),
        store.get('key1'),
        store.size(),
        store.incr('key2', Date.now() + 60000)
      ]

      const results = await Promise.all(promises)
      assert.deepEqual(results, [1, 1, 1, 1])
    })

    it('should handle multiple concurrent operations', async () => {
      const concurrentOps = [
        store.incr('test1', Date.now() + 60000),
        store.incr('test2', Date.now() + 60000),
        store.incr('test3', Date.now() + 60000),
        store.get('test1'),
        store.get('test2'),
        store.size(),
        store.clear(),
        store.incr('test4', Date.now() + 60000)
      ]

      const results = await Promise.all(concurrentOps)
      // Results should include successful operations
      assert(results.length === concurrentOps.length)
    })
  })
})
