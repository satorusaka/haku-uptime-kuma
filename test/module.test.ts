// Runs the module in Haku's own sandbox against a made-up Uptime Kuma.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { TestContext } from 'node:test'
import { ModuleError, startModule } from 'haku-sdk/testing'
import type { ModuleRequest } from 'haku-sdk/testing'
import { account, apiKey, beat, monitor, now, startKuma } from './kuma.ts'
import type { Kuma } from './kuma.ts'
import { readMonitors } from '../src/kuma.ts'
import type { Context } from '../src/kuma.ts'

const monitors = () => [monitor(1, 'Media', { type: 'group' }), monitor(2, 'Plex', { parent: 1 }), monitor(3, 'Immich', { parent: 1 }), monitor(4, 'Website', { weight: 3000 }), monitor(5, 'Old NAS', { active: false })]
const up = (count: number) => Array.from({ length: count }, (_, n) => beat(1, count - n))
const home = (version: 2 | 3): Kuma => ({
  version, monitors: monitors(),
  beats: { 1: [beat(0, 1)], 2: [...up(40).slice(0, 37), beat(2, 3), beat(0, 2, { important: 1 }), beat(0, 1)], 3: up(5), 4: [...up(10), beat(2, 0, { msg: 'Request failed with status code 503' })] },
  changes: [
    { monitorID: 2, ...beat(0, 2, { important: 1 }) }, { monitorID: 4, ...beat(1, 60) }, { monitorID: 4, ...beat(0, 185, { msg: 'timeout of 10000ms exceeded' }) },
    { monitorID: 3, ...beat(1, 20_000) }, { monitorID: 1, ...beat(0, 2) },
  ],
  chart: [{ up: 3, down: 0, avgPing: 30, timestamp: Date.parse(now) / 1000 - 3600 }, { up: 1, down: 0, avgPing: 50, timestamp: Date.parse(now) / 1000 - 3540 }, { up: 0, down: 3, avgPing: 0, timestamp: Date.parse(now) / 1000 - 1800 }, { up: 2, down: 1, avgPing: 44, timestamp: Date.parse(now) / 1000 - 60 }],
})
const wait = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms) })

async function start(t: TestContext, kuma: Kuma, settings: Record<string, string> = kuma.version === 2 ? { version: '2', ...account } : { version: '3', key: apiKey }) {
  const server = await startKuma(kuma)
  const module = await startModule({ settings: { address: '192.168.1.20:3001', ...settings }, now, respond: server.respond, route: server.route })
    .catch(async error => { await server.stop(); throw error })
  // Hands over what arrives, as Haku does all the time.
  let listening = false
  let stopped = false
  const heard: { key: string; capability: string; value: any }[] = []
  let failure: unknown
  const delivering = (async () => {
    while (!stopped) {
      try { if (listening) heard.push(...await module.deliver()) } catch (error) { failure ??= error }
      await wait(5)
    }
  })()
  t.after(async () => {
    stopped = true
    await delivering
    await module.stop()
    await server.stop()
    assert.equal(failure, undefined)
  })
  return {
    module, server, heard,
    async listen() {
      const listed = await module.catalog()
      listening = true
      return listed
    },
    /** What the module reports by itself, once it says what the test waits for. */
    async hears(key: string, capability: string, says: (value: any) => boolean) {
      for (let tries = 0; tries < 400; tries++) {
        const found = heard.findLast(report => report.key === key && report.capability === capability && report.value && says(report.value))
        if (found) return found.value
        await wait(10)
      }
      throw new Error(`No such report for ${key}. Last: ${JSON.stringify(heard.findLast(report => report.key === key && report.capability === capability))}`)
    },
  }
}
const [overview, service, incidents] = ['overview', 'service', 'incidents'].map(name => `satorusaka.kuma.${name}.v1`) as [string, string, string]
const value = (reports: { key: string; capability: string; value: unknown }[], key: string, capability: string) => reports.find(report => report.key === key && report.capability === capability)!.value as any
const rejects = (work: Promise<unknown>, pattern: RegExp) => assert.rejects(work, error => error instanceof ModuleError && pattern.test(error.message))

for (const version of [2, 3] as const) {
  test(`version ${version}: lists the server, its groups and services, and sends the sign-in only there`, async t => {
    const { module, listen } = await start(t, home(version))
    const listed = await listen()
    assert.deepEqual(listed.map(({ key, label, partOf }) => [key, label, partOf]), [
      ['server', 'Uptime Kuma', undefined], ['1', 'Media', 'server'], ['4', 'Website', 'server'], ['3', 'Immich', 'server'], ['5', 'Old NAS', 'server'], ['2', 'Plex', 'server'],
    ])
    assert.deepEqual(listed.find(({ key }) => key === '1')!.capabilities, [overview, incidents])
    assert.ok(module.requests.every(({ url }) => url.origin === 'http://192.168.1.20:3001'))
  })

  test(`version ${version}: reports the services, those in trouble first, without groups and paused ones`, async t => {
    const { module, listen } = await start(t, home(version))
    await listen()
    const reports = await module.follow(['server', '1'])
    const all = value(reports, 'server', overview)
    assert.deepEqual([all.state, all.words, all.reason, all.up, all.down, all.total, all.month, all.bars], ['down', 'Plex is down', 'Connection refused', 1, 1, 3, '100%', { down: 1, slow: 1, all: 3 }])
    assert.equal(all.since, '2026-12-24T04:28:00.000Z')
    assert.deepEqual(all.services.map(({ name, state, day, pinSmall }: any) => [name, state, day, pinSmall]), [['Plex', 'down', '98.7%', true], ['Website', 'slow', '98.7%', true], ['Immich', 'up', '98.7%', false]])
    const { checks } = all.services[0]
    assert.deepEqual([checks.from, checks.w0a, checks.w0b, checks.d0a, checks.d0b], [0, 17, 18, 18, 20])
    assert.equal(all.services[2].checks.from, 15)
    const media = value(reports, '1', overview)
    assert.deepEqual(media.services.map(({ name }: any) => name), ['Plex', 'Immich'])
  })

  test(`version ${version}: pairs changes into incidents`, async t => {
    const { module, listen } = await start(t, home(version))
    await listen()
    const report = value(await module.follow(['server']), 'server', incidents)
    assert.deepEqual(report.items.map(({ name, ongoing, lasted, reason }: any) => [name, ongoing, lasted, reason]), [['Plex', true, '', 'Connection refused'], ['Website', false, '2 h 5 min', 'Connection timed out']])
    assert.equal(report.items[1].at, '2026-12-24T01:25:00.000Z')
  })

  test(`version ${version}: reports one service with its response times`, async t => {
    const { module, listen } = await start(t, home(version))
    await listen()
    const reports = await module.follow(['2', '3', '5'])
    const plex = value(reports, '2', service)
    assert.deepEqual([plex.state, plex.words, plex.reason, plex.ping, plex.since, plex.day], ['down', 'Down', 'Connection refused', null, '2026-12-24T04:28:00.000Z', '98.7%'])
    assert.deepEqual([plex.checks.b0, plex.checks.b27, plex.checks.b28, plex.checks.b29], [1, 2, 3, 3])
    const immich = value(reports, '3', service)
    assert.deepEqual([immich.ping, immich.since, immich.checks.b24, immich.checks.b25], [40, new Date(Date.parse(now) - 20_000 * 60_000).toISOString(), 0, 1])
    // 20 minutes each: 30 ms three times and 50 ms once, no checks, no answer, and the newest.
    assert.deepEqual(immich.pings.map(({ value }: any) => value), [35, null, null, 44])
    assert.deepEqual([value(reports, '3', 'sensor.state.v1'), value(reports, '3', 'sensor.number.v1')], [{ state: 'up', label: 'Up', active: true }, { value: 40, unit: 'ms', digits: 0 }])
    assert.deepEqual([value(reports, '2', 'sensor.state.v1').active, value(reports, '2', 'sensor.number.v1')], [false, null])
    assert.deepEqual([value(reports, '5', service).words, value(reports, '5', 'sensor.state.v1').active], ['Paused', null])
  })

  test(`version ${version}: follows a service going down and coming back`, async t => {
    const { module, server, listen, hears } = await start(t, home(version))
    await listen()
    await module.follow(['server', '3'])
    server.emit('heartbeat', { monitorID: 3, ...beat(0, 0, { important: true, msg: 'Request failed with status code 502' }) })
    const down = await hears('server', overview, report => report.down === 2)
    assert.deepEqual([down.words, down.short, down.reason], ['2 services down', '2 down', 'Immich, Plex'])
    assert.equal((await hears('3', service, report => report.state === 'down')).reason, '502 Bad Gateway')
    assert.equal((await hears('server', incidents, report => report.items.length === 3)).items[0].name, 'Immich')
    module.advance(90_000)
    server.emit('heartbeat', { monitorID: 3, ...beat(1, -1.5, { important: true }) })
    const back = await hears('server', incidents, report => report.items[0].lasted === '1 min')
    assert.equal(back.items[0].ongoing, false)
  })

  test(`version ${version}: catches up after the connection was away`, async t => {
    const { module, server, listen, hears } = await start(t, home(version))
    await listen()
    await module.follow(['server'])
    server.kuma.monitors.push(monitor(6, 'New'))
    server.kuma.beats[2]!.push(beat(1, 0, { important: 1 }))
    server.kuma.beats[6] = [beat(1, 0)]
    server.drop()
    for (let tries = 0; !module.reloads && tries < 500; tries++) await wait(10)
    assert.equal(module.reloads, 1)
    assert.ok((await module.catalog()).some(({ label }) => label === 'New'))
    assert.equal(value(await module.refresh(['server']), 'server', overview).down, 0)
  })
}

test('asks to list again when a service is added, renamed or removed, and drops a paused one', async t => {
  const { module, server, listen, hears } = await start(t, home(2))
  await listen()
  await module.follow(['server'])
  server.emit('updateMonitorIntoList', { 3: monitor(3, 'Immich', { parent: 1, active: false }) })
  assert.equal((await hears('server', overview, report => report.total === 2)).total, 2)
  assert.equal(module.reloads, 0)
  server.emit('updateMonitorIntoList', { 4: monitor(4, 'Shop') })
  await hears('server', overview, report => report.services.some(({ name }: any) => name === 'Shop'))
  assert.equal(module.reloads, 1)
  server.emit('deleteMonitorFromList', 4)
  await hears('server', overview, report => report.total === 1)
  assert.ok((await module.catalog()).every(({ key }) => key !== '4'))
})

test('answers history for a chart, by the hour for a week', async t => {
  const { module, server, listen } = await start(t, home(3))
  await listen()
  const day = await module.history('2', { kind: 'sample', window: '24h', resolution: 'raw', maxItems: 288 }) as any
  assert.deepEqual(day.samples.map(({ value }: any) => value).filter((value: number | null) => value !== null), [35, 44])
  await module.history('2', { kind: 'sample', window: '7d', resolution: 'hour', maxItems: 168 })
  assert.deepEqual(server.calls.filter(([name]) => name === 'getMonitorChartData').map(([, , hours]) => hours), [24, 168])
})

test('says what is wrong with the address or the sign-in', async t => {
  const wrong = async (kuma: Kuma, settings: Record<string, string>, pattern: RegExp) => rejects((await start(t, kuma, settings)).module.catalog(), pattern)
  await wrong(home(2), { version: '2', username: 'haku', password: 'wrong' }, /didn’t accept this user name and password/)
  await wrong(home(3), { version: '3', key: 'wrong' }, /didn’t accept this API key/)
  await wrong(home(2), { version: '3', key: apiKey }, /didn’t ask for an API key.* or choose version 2/)
  await wrong(home(3), { version: '2', ...account }, /This is Uptime Kuma 3. Choose version 3/)
  await using elsewhere = await startModule({ settings: { address: '192.168.1.20', version: '2', ...account }, now, respond: () => new Response('<html>') })
  await rejects(elsewhere.catalog(), /no Uptime Kuma at this address/)
  await using moved = await startModule({ settings: { address: '192.168.1.20', version: '2', ...account }, now, respond: () => new Response(null, { status: 301, headers: { location: 'https://kuma.example.com/' } }) })
  await rejects(moved.catalog(), /Use https:\/\/kuma\.example\.com instead/)
})

test('an integration added before there was a version to choose keeps working', async t => {
  // Haku runs it with the settings it has, and the test runner asks for every required one, so this reads the services itself.
  for (const [version, { username, password }] of [[2, account], [3, { username: 'anything', password: apiKey }]] as const) {
    const server = await startKuma(home(version))
    t.after(server.stop)
    const ctx = {
      settings: { address: '192.168.1.20:3001', version: null, username }, now: Date.now, secret: (key: string) => key === 'password' ? password : '',
      fetch: async (url: string, { method = 'GET', headers = {}, body }: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
        const answer = await server.respond({ url: new URL(url), method, headers, body } as ModuleRequest)
        return { status: answer.status, ok: answer.ok, headers: { location: answer.headers.get('location') }, text: () => answer.text() }
      },
    } as unknown as Context
    assert.equal((await readMonitors(ctx)).size, 5)
  }
})

test('the Test button names Uptime Kuma, and sends nothing of the Owner’s', async () => {
  const answering = (answer: () => Response) => startModule({ settings: { address: '192.168.1.20:3001', version: '2', ...account }, now, respond: ({ url }) => url.pathname === '/api/entry-page' ? answer() : new Response('', { status: 404 }) })
  await using module = await answering(() => Response.json({ type: 'entryPage', entryPage: 'dashboard' }))
  assert.equal(await module.identify('address'), 'Uptime Kuma')
  assert.ok(module.requests.length === 1 && module.requests.every(({ method, headers }) => method === 'GET' && !headers.authorization && !headers['x-api-key'] && !headers['x-emby-token'] && !headers['x-plex-token']))
  await using other = await answering(() => new Response('<html>'))
  await rejects(other.identify('address'), /no .+ at this address/)
  await using wrong = await answering(() => Response.json({ type: 'setup-database' }))
  await rejects(wrong.identify('address'), /Finish setting up Uptime Kuma first/)
})
