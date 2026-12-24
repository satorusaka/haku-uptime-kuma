import assert from 'node:assert/strict'
import test from 'node:test'
import { bars, listChecks } from '../src/capabilities.ts'
import { overviewReport, reasonOf, runsOf } from '../src/reports.ts'
import type { Check, Known } from '../src/reports.ts'

const check = (status: number): Check => ({ status, ping: 1, reason: '', at: 0 })

test('puts Uptime Kuma’s messages in plain words', () => {
  const said: [string, string][] = [
    ['connect ECONNREFUSED 192.168.1.20:32400', 'Connection refused'], ['timeout of 48000ms exceeded', 'Connection timed out'], ['timeout by AbortSignal (10s)', 'Connection timed out'],
    ['getaddrinfo ENOTFOUND nas.local', 'Address not found'], ['Request failed with status code 503', '503 Service Unavailable'], ['Request failed with status code 418', 'Error 418'],
    ['certificate has expired', 'Certificate expired'], ['self-signed certificate', 'Certificate problem'], ['PING 192.168.1.9 56(84) bytes of data.\n\n--- 1 packets transmitted, 0 received, 100% packet loss', 'No answer to ping'],
    ['No heartbeat in the time window', 'No heartbeat received'], ['Something else\nand more', 'Something else'], ['', 'No reason given'],
  ]
  for (const [message, words] of said) assert.equal(reasonOf(message), words)
})

test('keeps the newest runs of a service that keeps going up and down', () => {
  const runs = runsOf(Array.from({ length: 30 }, (_, n) => check(n % 2)))
  assert.deepEqual([runs.d0a, runs.d0b, runs.d5a, runs.d5b], [8, 9, 18, 19])
  assert.deepEqual([runsOf([]).from, runsOf([check(3)]).m0a], [listChecks, 19])
})

test('says when all is up, and keeps one bar for a single service down among hundreds', () => {
  const known = (count: number, down: number): Known => ({
    monitors: new Map(Array.from({ length: count }, (_, n) => [String(n), { id: String(n), name: `Service ${n}`, parent: null, group: false, active: true, weight: 1 }])),
    checks: new Map(Array.from({ length: count }, (_, n) => [String(n), [check(n < down ? 0 : 1)]])), uptime: new Map([['0', { month: 0.99999 }]]), changes: [], lastChange: new Map(), charts: new Map(),
  })
  const [fine, none, many] = [overviewReport(known(2, 0), null), overviewReport(known(0, 0), null), overviewReport(known(300, 1), null)]
  assert.deepEqual([fine.state, fine.words, fine.month], ['up', 'All up', '99.9%'])
  assert.equal(none.words, 'No services')
  assert.deepEqual([many.bars, many.services.length], [{ down: 1, slow: 0, all: bars }, 36])
})
