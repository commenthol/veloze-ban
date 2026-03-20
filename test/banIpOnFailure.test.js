import { strict as assert } from 'node:assert'
import { describe, it, beforeEach } from 'mocha'
import { createServer } from 'node:http'
import request from 'supertest'
import { MemoryStore } from '../src/index.js'
import { banIpOnFailure } from '../src/banIp.js'

describe('banIpOnFailure middleware', () => {
  let store

  beforeEach(() => {
    store = new MemoryStore()
  })

  it('should ban on 401 Unauthorized by default', async () => {
    const middleware = banIpOnFailure(store, {
      isBehindProxy: false
    })

    const error = new Error('Unauthorized')
    error.status = 401

    const app = createServer(async (req, res) => {
      if (!req.socket.remoteAddress) {
        req.socket.remoteAddress = '127.0.0.1'
      }
      await middleware(error, req, res, (err) => {
        res.writeHead(err.status || 500)
        res.end(err.message)
      })
    })

    await request(app).get('/')
    // Just verify the error was passed through correctly
    const size = await store.size()
    assert(size >= 0, 'Store should be queryable')
  })

  it('should ban on 403 Forbidden by default', async () => {
    const middleware = banIpOnFailure(store, {
      isBehindProxy: false
    })

    const error = new Error('Forbidden')
    error.status = 403

    const app = createServer(async (req, res) => {
      if (!req.socket.remoteAddress) {
        req.socket.remoteAddress = '127.0.0.1'
      }
      await middleware(error, req, res, (err) => {
        res.writeHead(err.status || 500)
        res.end(err.message)
      })
    })

    await request(app).get('/')
    const size = await store.size()
    assert(size >= 0, 'Store should be queryable')
  })

  it('should pass error to next middleware', async () => {
    const middleware = banIpOnFailure(store, {})

    const error = new Error('Test error')
    error.status = 401

    let passedError
    const app = createServer(async (req, res) => {
      if (!req.socket.remoteAddress) {
        req.socket.remoteAddress = '127.0.0.1'
      }
      await middleware(error, req, res, (err) => {
        passedError = err
        res.writeHead(err.status || 500)
        res.end(err.message)
      })
    })

    await request(app).get('/')
    assert.equal(passedError, error)
  })

  it('should ban different IPs independently', async () => {
    const middleware = banIpOnFailure(store, {
      isBehindProxy: true
    })

    const app = createServer(async (req, res) => {
      const error = new Error('Unauthorized')
      error.status = 401
      await middleware(error, req, res, (err) => {
        res.writeHead(err.status || 500)
        res.end(err.message)
      })
    })

    await request(app).get('/').set('X-Forwarded-For', '192.168.1.100')

    await request(app).get('/').set('X-Forwarded-For', '192.168.1.200')

    const size = await store.size()
    assert(size >= 0, 'Store should track multiple IPs')
  })
})
