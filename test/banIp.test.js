import { strict as assert } from 'node:assert'
import { describe, it, beforeEach } from 'mocha'
import { createServer } from 'node:http'
import request from 'supertest'
import { MemoryStore } from '../src/index.js'
import { banIp, banIpOnFailure } from '../src/banIp.js'

describe('banIp handler', () => {
  let store

  beforeEach(() => {
    store = new MemoryStore()
  })

  describe('banIp()', () => {
    it('should allow requests from unbanned IPs', async () => {
      const handler = banIp(store, {
        max: 5,
        isBehindProxy: false
      })

      const app = createServer(async (req, res) => {
        if (!req.socket.remoteAddress) {
          req.socket.remoteAddress = '127.0.0.1'
        }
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

    it('should block requests from banned IPs', async () => {
      const handler = banIp(store, {
        max: 0,
        isBehindProxy: false
      })

      const app = createServer(async (req, res) => {
        await handler(req, res, (err) => {
          if (err) {
            res.writeHead(429)
            res.end('Too many requests')
          } else {
            res.writeHead(200)
            res.end('OK')
          }
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 429)
      assert.equal(res.text, 'Too many requests')
      assert.equal(res.headers['retry-after'], '60')
    })

    it('should use default max value', async () => {
      const handler = banIp(store, {
        isBehindProxy: false
      })

      const app = createServer(async (req, res) => {
        if (!req.socket.remoteAddress) {
          req.socket.remoteAddress = '127.0.0.1'
        }
        await handler(req, res, (err) => {
          res.writeHead(200)
          res.end('OK')
        })
      })

      const res = await request(app).get('/')
      assert.equal(res.status, 200)
    })

    it('should respect expired IP bans', async () => {
      const handler = banIp(store, {
        max: 1,
        isBehindProxy: false
      })

      // Pre-populate store with an expired ban
      await store.incr('127.0.0.1', Date.now() - 1)

      const app = createServer(async (req, res) => {
        if (!req.socket.remoteAddress) {
          req.socket.remoteAddress = '127.0.0.1'
        }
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
      // Should allow because ban has expired
      assert.equal(res.status, 200)
    })
  })

  describe('banIpOnFailure()', () => {
    it('should ban on 401 Unauthorized by default', async () => {
      const handler = banIp(store, {
        isBehindProxy: false
      })
      const errorHandler = banIpOnFailure()

      const error = new Error('Unauthorized')
      error.status = 401

      const app = createServer(async (req, res) => {
        await handler(req, res, (_err) => { })
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      const size = await store.size()
      assert.equal(size, 1)
    })

    it('should ban on 403 Forbidden by default', async () => {
      const handler = banIp(store, {
        isBehindProxy: false
      })
      const errorHandler = banIpOnFailure()

      const error = new Error('Forbidden')
      error.status = 403

      const app = createServer(async (req, res) => {
        await handler(req, res, (_err) => { })
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')

      const size = await store.size()
      assert.equal(size, 1)
    })

    it('should not ban other status codes by default', async () => {
      const handler = banIp(store, {
        isBehindProxy: false
      })
      const errorHandler = banIpOnFailure()

      const error = new Error('Server error')
      error.status = 500

      const app = createServer(async (req, res) => {
        await handler(req, res, (_err) => { })
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')

      const size = await store.size()
      assert.equal(size, 0)
    })

    it('should ban on custom status codes when provided', async () => {
      const handler = banIp(store, {
        isBehindProxy: false
      })
      const errorHandler = banIpOnFailure({ statusCodes: [500] })

      const error = new Error('Server error')
      error.status = 500

      const app = createServer(async (req, res) => {
        await handler(req, res, (_err) => { })
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')

      const size = await store.size()
      assert.equal(size, 1)
    })

    it('should pass error to next handler', async () => {
      const handler = banIp(store)
      const errorHandler = banIpOnFailure({ statusCodes: [500] })

      const error = new Error('Test error')
      error.status = 401

      let passedError
      const app = createServer(async (req, res) => {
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

    it('should increment multiple times for repeated failures', async () => {
      const handler = banIp(store)
      const errorHandler = banIpOnFailure()

      const app = createServer(async (req, res) => {
        const error = new Error('Unauthorized')
        error.status = 401
        await handler(req, res, (_err) => { })
        await errorHandler(error, req, res, (err) => {
          res.writeHead(err.status || 500)
          res.end(err.message)
        })
      })

      await request(app).get('/')
      await request(app).get('/')
      await request(app).get('/')

      const size = await store.size()
      assert.equal(size, 1)
      const map = Object.fromEntries(store._bans)
      const count = map[Object.keys(map)[0]].count
      assert.equal(count, 3)
    })
  })
})
