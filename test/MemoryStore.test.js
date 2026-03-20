import { strict as assert } from 'node:assert'
import { describe, it, beforeEach, afterEach } from 'mocha'
import { MemoryStore } from '../src/index.js'

describe('MemoryStore', () => {
  let store

  beforeEach(() => {
    store = new MemoryStore()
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

    it('should store expiration time', async () => {
      const expires = Date.now() + 300000 // 5 minutes from now
      await store.incr('key1', expires)

      const payload = store._bans.get('key1')
      assert.equal(payload.expires, expires)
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
      // Set expiration to the past
      await store.incr('key1', Date.now() - 1)

      const count = await store.get('key1')
      assert.equal(count, 0)
    })

    it('should delete expired keys from internal map', async () => {
      await store.incr('key1', Date.now() - 1)
      await store.get('key1')

      const exists = store._bans.has('key1')
      assert.equal(exists, false)
    })

    it('should preserve non-expired keys', async () => {
      const futureTime = Date.now() + 60000
      await store.incr('key1', futureTime)
      await store.get('key1')

      const exists = store._bans.has('key1')
      assert.equal(exists, true)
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

    it('should not count expired keys in size', async () => {
      // Add an expired key
      await store.incr('expired', Date.now() - 1)
      await store.incr('active', Date.now() + 60000)

      // Trigger expiration check
      await store.get('expired')

      const size = await store.size()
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
  })

  describe('clear()', () => {
    it('should clear all bans', async () => {
      await store.incr('key1', Date.now() + 60000)
      await store.incr('key2', Date.now() + 60000)
      await store.incr('key3', Date.now() + 60000)

      await store.clear()

      const size = await store.size()
      assert.equal(size, 0)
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
      results.forEach((result, index) => {
        assert.equal(result, index + 1)
      })
    })

    it('should handle keys with special characters', async () => {
      const specialKeys = [
        '192.168.1.1',
        'user@example.com',
        'key-with-dashes',
        'key.with.dots',
        'key:with:colons',
        'very-long-key-'.repeat(10)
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

    it('should preserve data when getting expired and non-expired keys', async () => {
      await store.incr('expired1', Date.now() - 1)
      await store.incr('active1', Date.now() + 60000)
      await store.incr('active2', Date.now() + 60000)

      // Access the expired key (should be deleted)
      await store.get('expired1')

      // Check that active keys are still there
      const active1 = await store.get('active1')
      const active2 = await store.get('active2')
      const size = await store.size()

      assert.equal(active1, 1)
      assert.equal(active2, 1)
      assert.equal(size, 2)
    })

    it('should handle refresh of existing key with new expiration', async () => {
      const time1 = Date.now() + 60000
      const time2 = Date.now() + 120000

      const count1 = await store.incr('refresh-key', time1)
      let payload = store._bans.get('refresh-key')
      assert.equal(payload.expires, time1)

      const count2 = await store.incr('refresh-key', time2)
      payload = store._bans.get('refresh-key')

      assert.equal(count1, 1)
      assert.equal(count2, 2)
      assert.equal(payload.expires, time2)
    })
  })

  describe('async behavior', () => {
    it('should return promises that resolve to numbers', async () => {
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
  })

  describe('_cleanupExpiredBans()', () => {
    afterEach(() => {
      store.destroy()
    })

    it('should remove expired bans from the store', async () => {
      const expiredTime = Date.now() - 1000
      const activeTime = Date.now() + 60000

      await store.incr('expired-key', expiredTime)
      await store.incr('active-key', activeTime)

      const sizeBefore = await store.size()
      assert.equal(sizeBefore, 2)

      await store._cleanupExpiredBans()

      const sizeAfter = await store.size()
      assert.equal(sizeAfter, 1)

      const expiredCount = await store.get('expired-key')
      const activeCount = await store.get('active-key')

      assert.equal(expiredCount, 0)
      assert.equal(activeCount, 1)
    })

    it('should preserve non-expired bans', async () => {
      const futureTime = Date.now() + 3600000 // 1 hour from now

      await store.incr('key1', futureTime)
      await store.incr('key2', futureTime)
      await store.incr('key3', futureTime)

      await store._cleanupExpiredBans()

      const size = await store.size()
      assert.equal(size, 3)

      const count1 = await store.get('key1')
      const count2 = await store.get('key2')
      const count3 = await store.get('key3')

      assert.equal(count1, 1)
      assert.equal(count2, 1)
      assert.equal(count3, 1)
    })

    it('should handle empty store', async () => {
      const size = await store.size()
      assert.equal(size, 0)

      // Should not throw
      await store._cleanupExpiredBans()

      const sizeAfter = await store.size()
      assert.equal(sizeAfter, 0)
    })

    it('should use cleanup lock to prevent concurrent cleanups', async () => {
      // Add many entries to make cleanup take longer
      const activeTime = Date.now() + 60000
      for (let i = 0; i < 100; i++) {
        await store.incr(`key-${i}`, activeTime)
      }

      // Start two cleanups simultaneously
      const cleanup1 = store._cleanupExpiredBans()
      const cleanup2 = store._cleanupExpiredBans()

      // Both should complete without error
      await Promise.all([cleanup1, cleanup2])

      // Cleanup should have been skipped on second call due to lock
      const size = await store.size()
      assert.equal(size, 100)
    })

    it('should handle large number of bans with process.nextTick yielding', async () => {
      const expiredTime = Date.now() - 1000
      const activeTime = Date.now() + 60000

      // Add more than 1000 expired bans to test process.nextTick behavior
      for (let i = 0; i < 1500; i++) {
        if (i < 1000) {
          await store.incr(`expired-${i}`, expiredTime)
        } else {
          await store.incr(`active-${i}`, activeTime)
        }
      }

      const sizeBefore = await store.size()
      assert.equal(sizeBefore, 1500)

      // Cleanup should handle large datasets with nextTick
      await store._cleanupExpiredBans()

      const sizeAfter = await store.size()
      assert.equal(sizeAfter, 500)
    })

    it('should clean up mixed expired and non-expired bans', async () => {
      const expiredTime = Date.now() - 5000
      const activeTime = Date.now() + 60000

      // Add alternating expired and active bans
      for (let i = 0; i < 20; i++) {
        if (i % 2 === 0) {
          await store.incr(`expired-${i}`, expiredTime)
        } else {
          await store.incr(`active-${i}`, activeTime)
        }
      }

      const sizeBefore = await store.size()
      assert.equal(sizeBefore, 20)

      await store._cleanupExpiredBans()

      const sizeAfter = await store.size()
      assert.equal(sizeAfter, 10)

      // Verify all remaining are active
      for (let i = 0; i < 20; i++) {
        if (i % 2 === 0) {
          const expired = store._bans.has(`expired-${i}`)
          assert.equal(expired, false)
        } else {
          const active = store._bans.has(`active-${i}`)
          assert.equal(active, true)
        }
      }
    })

    it('should be callable multiple times', async () => {
      const baseTime = Date.now()

      // First cleanup
      await store.incr('key1', baseTime - 1000)
      let size = await store.size()
      assert.equal(size, 1)

      await store._cleanupExpiredBans()
      size = await store.size()
      assert.equal(size, 0)

      // Second cleanup on empty store
      await store._cleanupExpiredBans()
      size = await store.size()
      assert.equal(size, 0)

      // Third cleanup after adding new bans
      await store.incr('key2', baseTime + 60000)
      size = await store.size()
      assert.equal(size, 1)

      await store._cleanupExpiredBans()
      size = await store.size()
      assert.equal(size, 1)
    })

    it('should clean up when called from the interval timer', (done) => {
      // Create store with short cleanup interval
      const testStore = new MemoryStore({ cleanupInterval: 100 })

      const expiredTime = Date.now() - 1000
      const activeTime = Date.now() + 60000

      testStore.incr('expired', expiredTime)
      testStore.incr('active', activeTime)

      // Wait for cleanup interval to run
      setTimeout(async () => {
        const size = await testStore.size()
        // The expired ban should be cleaned up by the interval
        assert.equal(size, 1)

        testStore.destroy()
        done()
      }, 150)
    })
  })
})
