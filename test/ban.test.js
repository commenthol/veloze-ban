import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import { describe, it, beforeEach } from 'mocha'
import request from 'supertest'
import { MemoryStore } from '#index.js'
import { ban, banOnFailure, getBackoffExpiration, MAX, SYMBOL_BAN } from '#ban.js'

describe('ban middleware', () => {
  let store
  let app

  beforeEach(() => {
    store = new MemoryStore()
  })

  describe('ban()', () => {
    it('should allow requests when under max threshold', async () => {
      const handler = ban(store, {
        max: 3,
        getKey: (_req) => 'test-key'
      })

      app = createServer(async (req, res) => {
        await handler(req, res, (err) => {
          if (err) {
            res.writeHead(err.status || 500)
            res.end(err.message)
          } else {
            res.writeHead(200)
            res.end('OK')
          }
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 200)
      assert.equal(res.text, 'OK')
    })

    it('should reject requests when exceeding max threshold', async () => {
      const handler = ban(store, {
        max: 2,
        getKey: (_req) => 'test-key'
      })

      // Increment the ban counter to exceed max
      await store.incr('test-key', Date.now() + 60e3)
      await store.incr('test-key', Date.now() + 60e3)
      await store.incr('test-key', Date.now() + 60e3)

      app = createServer(async (req, res) => {
        await handler(req, res, (err) => {
          if (err) {
            res.writeHead(err.status || 500)
            res.end(err.message)
          } else {
            res.writeHead(200)
            res.end('OK')
          }
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 429)
      assert.equal(res.text, 'Banned after too many failed requests')
    })

    it('should use default MAX value when max option not provided', async () => {
      const handler = ban(store, {
        getKey: (_req) => 'test-key'
      })

      // Increment MAX+1 times to exceed the default max (count > max)
      for (let i = 0; i <= MAX; i++) {
        await store.incr('test-key', Date.now() + 60e3)
      }

      app = createServer(async (req, res) => {
        await handler(req, res, (err) => {
          if (err) {
            res.writeHead(err.status || 500)
            res.end(err.message)
          } else {
            res.writeHead(200)
            res.end('OK')
          }
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 429)
    })

    it('should fail when getKey returns falsy value', async () => {
      const handler = ban(store, {
        max: 1,
        getKey: (_req) => null
      })

      // Add bans for a key
      await store.incr('some-key', Date.now() + 60e3)

      app = createServer(async (req, res) => {
        await handler(req, res, (err) => {
          if (err) {
            res.writeHead(err.status || 500)
            res.end(err.message)
          } else {
            res.writeHead(200)
            res.end('OK')
          }
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 429)
      assert.equal(res.text, 'Banned after too many failed requests')
    })

    it('should set req.__ban property with the key', async () => {
      let capturedKeyCount
      const handler = ban(store, {
        max: 10,
        getKey: (_req) => 'test-key-123'
      })

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {
          capturedKeyCount = req[SYMBOL_BAN]
          res.writeHead(200)
          res.end('OK')
        })
      })

      await request(app).get('/')
      assert.equal(capturedKeyCount.key, 'test-key-123')
      assert.equal(capturedKeyCount.count, 0)
    })

    it('should handle store errors gracefully', async () => {
      const brokenStore = {
        get: async () => {
          throw new Error('Store error')
        }
      }

      const handler = ban(brokenStore, {
        max: 10,
        getKey: (_req) => 'test-key'
      })

      let errorPassed
      app = createServer(async (req, res) => {
        await handler(req, res, (err) => {
          errorPassed = err
          if (err) {
            res.writeHead(500)
            res.end(err.message)
          } else {
            res.writeHead(200)
            res.end('OK')
          }
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 500)
      assert.equal(errorPassed.message, 'Store error')
    })

    it('should allow expired bans to be cleared', async () => {
      const handler = ban(store, {
        max: 1,
        getKey: (_req) => 'test-key'
      })

      // Add a ban that expires immediately
      await store.incr('test-key', Date.now() - 1)

      app = createServer(async (req, res) => {
        await handler(req, res, (err) => {
          if (err) {
            res.writeHead(err.status || 500)
            res.end(err.message)
          } else {
            res.writeHead(200)
            res.end('OK')
          }
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 200)
    })
  })

  describe('banOnFailure()', () => {
    it('should increment ban count when error occurs', async () => {
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        expiresInMs: '1min'
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 1)
    })

    it('should use req[SYMBOL_BAN] if available', async () => {
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      app = createServer(async (req, res) => {
        req[SYMBOL_BAN] = { key: 'priority-key', count: 0, store, expiresIn: 1000 }
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('priority-key')
      assert.equal(count, 1)

      const fallbackCount = await store.get('fallback-key')
      assert.equal(fallbackCount, 0)
    })

    it('should filter by status codes when provided', async () => {
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        expiresInMs: '1min'
      })
      const errorHandler = banOnFailure({
        statusCodes: [401, 403],
      })

      const error = new Error('Server error')
      error.status = 500

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 0)
    })

    it('should ban on specified status codes', async () => {
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        expiresInMs: '1min'
      })
      const errorHandler = banOnFailure({
        statusCodes: [401, 403],
      })

      const error = new Error('Unauthorized')
      error.status = 401

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 1)
    })

    it('should pass error to next middleware', async () => {
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        expiresInMs: '1min'
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      let passedError
      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => { })
        await errorHandler(error, req, res, (err) => {
          passedError = err
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      assert.equal(passedError, error)
    })

    it('should ignore store errors during ban increment', async () => {
      const brokenStore = {
        incr: async () => {
          throw new Error('Store error')
        }
      }

      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      let errorPassed
      app = createServer(async (req, res) => {
        req[SYMBOL_BAN] = { key: 'test-key', count: 0, store: brokenStore, expiresIn: 60e3 }
        await errorHandler(error, req, res, (err) => {
          errorPassed = err
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 500)
      assert.equal(errorPassed, error)
    })

    it('should handle errors without status code as 500', async () => {
      const errorHandler = banOnFailure({
        statusCodes: [500],
      })

      const error = new Error('Unknown error')

      app = createServer(async (req, res) => {
        req[SYMBOL_BAN] = { key: 'test-key', count: 0, store, expiresIn: 60e3 }
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 1)
    })

    it('should use default 1min expiration', async () => {
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 401
      let expiresIn

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        expiresIn = req[SYMBOL_BAN].expiresIn
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 1)
      assert.equal(expiresIn, 60e3)
    })

    it('should not increment when no key is provided', async () => {
      const handler = ban(store, {
        getKey: (_req) => null,
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const size = await store.size()
      assert.equal(size, 0)
    })

    it('should use getExpiration function when provided', async () => {
      const getExpiration = (count) => count * 100
      for (let i = 0; i < 2; i++) {
        await store.incr('test-key', Date.now() + getExpiration(i))
      }
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        getExpiration
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500
      let expiresIn

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        expiresIn = req[SYMBOL_BAN].expiresIn
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 3)
      assert.equal(expiresIn, 200)
    })

    it('should use getExpiration instead of expiresInMs', async () => {
      const getExpiration = () => 5000
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        expiresInMs: '1sec',
        getExpiration
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      let expiresIn
      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        expiresIn = req[SYMBOL_BAN].expiresIn
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 1)
      assert.equal(expiresIn, 5000)
    })

    it('should use getExpiration with exponential backoff strategy', async () => {
      const getExpiration = getBackoffExpiration({
        initialInterval: 100,
        retryMultiple: 2,
        maxInterval: 5000
      })

      const handler = ban(store, {
        getKey: (req) => 'test-key',
        getExpiration
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      let expiresIn

      // First error with count = 0: 100 * (2 ** 0) = 100ms
      const createApp = () => createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        expiresIn = req[SYMBOL_BAN].expiresIn
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      // First request to set initial count and expiresIn
      await request(createApp()).get('/')
      assert.equal(expiresIn, 100)

      // Second error with count = 1: 100 * (2 ** 1) = 200ms
      await request(createApp()).get('/')

      const count = await store.get('test-key')
      assert.equal(count, 2)
      assert.equal(expiresIn, 200)
    })

    it('should handle getExpiration returning 0', async () => {
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        getExpiration: () => 0
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 0)
    })

    it('should handle getExpiration returning large values', async () => {
      const getExpiration = () => 86400000 // 24 hours
      const handler = ban(store, {
        getKey: (_req) => 'test-key',
        getExpiration
      })
      const errorHandler = banOnFailure()

      const error = new Error('Test error')
      error.status = 500

      app = createServer(async (req, res) => {
        await handler(req, res, (_err) => {})
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const count = await store.get('test-key')
      assert.equal(count, 1)
    })
  })

  describe('getBackoffExpiration()', () => {
    it('should use default values when no options provided', () => {
      const expiration = getBackoffExpiration()
      // count 0: 100 * (2 ** 0) = 100
      assert.equal(expiration(0), 100)
      // count 1: 100 * (2 ** 1) = 200
      assert.equal(expiration(1), 200)
      // count 2: 100 * (2 ** 2) = 400
      assert.equal(expiration(2), 400)
    })

    it('should calculate exponential backoff with default initialInterval (100ms)', () => {
      const expiration = getBackoffExpiration({ retryMultiple: 2 })
      assert.equal(expiration(0), 100)
      assert.equal(expiration(1), 200)
      assert.equal(expiration(2), 400)
      assert.equal(expiration(3), 800)
    })

    it('should use custom initialInterval', () => {
      const expiration = getBackoffExpiration({ initialInterval: 50, retryMultiple: 2 })
      assert.equal(expiration(0), 50)
      assert.equal(expiration(1), 100)
      assert.equal(expiration(2), 200)
      assert.equal(expiration(3), 400)
    })

    it('should use custom retryMultiple', () => {
      const expiration = getBackoffExpiration({ initialInterval: 100, retryMultiple: 3 })
      assert.equal(expiration(0), 100)
      assert.equal(expiration(1), 300)
      assert.equal(expiration(2), 900)
      assert.equal(expiration(3), 2700)
    })

    it('should cap expiration at maxInterval', () => {
      const expiration = getBackoffExpiration({
        initialInterval: 100,
        retryMultiple: 2,
        maxInterval: 500
      })
      assert.equal(expiration(0), 100)
      assert.equal(expiration(1), 200)
      assert.equal(expiration(2), 400)
      // Would be 800 but capped at 500
      assert.equal(expiration(3), 500)
      assert.equal(expiration(4), 500)
      assert.equal(expiration(10), 500)
    })

    it('should handle small maxInterval', () => {
      const expiration = getBackoffExpiration({
        initialInterval: 100,
        retryMultiple: 2,
        maxInterval: 50
      })
      // initialInterval is greater than maxInterval, so it should be capped
      assert.equal(expiration(0), 50)
      assert.equal(expiration(1), 50)
      assert.equal(expiration(2), 50)
    })

    it('should return the same value for all counts when initialInterval equals maxInterval', () => {
      const expiration = getBackoffExpiration({
        initialInterval: 100,
        retryMultiple: 2,
        maxInterval: 100
      })
      assert.equal(expiration(0), 100)
      assert.equal(expiration(1), 100)
      assert.equal(expiration(2), 100)
    })

    it('should handle retryMultiple of 1 (no exponential growth)', () => {
      const expiration = getBackoffExpiration({
        initialInterval: 100,
        retryMultiple: 1,
        maxInterval: Infinity
      })
      // 100 * (1 ** n) = 100 for any n
      assert.equal(expiration(0), 100)
      assert.equal(expiration(1), 100)
      assert.equal(expiration(5), 100)
      assert.equal(expiration(100), 100)
    })

    it('should handle large count values', () => {
      const expiration = getBackoffExpiration({
        initialInterval: 100,
        retryMultiple: 2,
        maxInterval: Infinity
      })
      // Should handle large exponents correctly
      const largeDelay = expiration(10)
      assert.equal(largeDelay, 100 * (2 ** 10))
      assert.equal(largeDelay, 102400)
    })

    it('should handle Infinity maxInterval', () => {
      const expiration = getBackoffExpiration({
        initialInterval: 100,
        retryMultiple: 2,
        maxInterval: Infinity
      })
      // Should continue to grow exponentially
      assert.equal(expiration(0), 100)
      assert.equal(expiration(1), 200)
      assert.equal(expiration(10), 102400)
    })

    it('should work with fractional retryMultiple', () => {
      const expiration = getBackoffExpiration({
        initialInterval: 1000,
        retryMultiple: 1.5,
        maxInterval: Infinity
      })
      assert.equal(expiration(0), 1000)
      assert.equal(expiration(1), 1500)
      assert.equal(expiration(2), 2250)
    })

    it('should work with options set to null or empty object', () => {
      const expiration1 = getBackoffExpiration(null)
      const expiration2 = getBackoffExpiration({})
      // Both should return the same default values
      assert.equal(expiration1(0), expiration2(0))
      assert.equal(expiration1(1), expiration2(1))
      assert.equal(expiration1(2), expiration2(2))
    })
  })
})
