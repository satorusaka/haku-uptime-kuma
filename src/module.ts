import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeReport, RuntimeResource } from 'haku-sdk/runtime'
import { incidents as incidentsCapability, overview as overviewCapability, rows, service as serviceCapability } from './capabilities.ts'
import { changeOf, checkOf, createFollower, readMonitors, server } from './kuma.ts'
import type { Context, Settings } from './kuma.ts'
import { chartPoints, incidentsReport, lastCheck, overviewReport, sensorReports, serviceReport, servicesIn, stateOf, stepped } from './reports.ts'
import type { Change, RawPoint } from './reports.ts'

/** The whole server's key. A monitor's key is its number. */
const whole = 'server'
const changesRead = 200
/** A list with every service's bars changes with each check. Between changes of state, it is sent at most this often. */
const quietMs = 5000
const chartMs = 10 * 60_000

const kuma = createFollower()
let used = new Set<string>()
/** What Haku was told, to notice a new, renamed or removed monitor. */
let listed = ''
/** What was asked since the connection opened, so nothing is asked twice. */
let asked = new Map<string, Promise<void>>()
let sent = new Map<string, { at: number; states: string }>()
/** Resources whose answers came after their report. */
const late = new Set<string>()

const signature = () => JSON.stringify([...kuma.known.monitors.values()].map(({ id, name, parent, group }) => [id, name, parent, group]))
const groupOf = (key: string) => key === whole ? null : key
const isList = (key: string) => key === whole || kuma.known.monitors.get(key)?.group === true

/** How many answers were kept, to tell whether there is something new to report. */
let answered = 0
/** Does the work once for a connection, and again when it had no answer. */
function once(name: string, work: () => Promise<boolean>) {
  const running = asked.get(name)
  if (running) return running
  const from = asked
  const started = work().then(kept => {
    if (kept) answered++
    else from.delete(name)
  })
  asked.set(name, started)
  return started
}
let busy = 0
const queue: (() => void)[] = []
/** A day of response times is a large answer, so only a few are on their way at once. */
async function inTurn<T>(work: () => Promise<T>) {
  if (busy >= 4) await new Promise<void>(resolve => { queue.push(resolve) })
  busy++
  try { return await work() }
  finally {
    busy--
    queue.shift()?.()
  }
}

/** The changes from up to down and back, for the whole server at once. */
const readChanges = (ctx: Context) => once('changes', async () => {
  const { known } = kuma
  const answer = await kuma.ask(ctx, 'monitorImportantHeartbeatListPaged', null, 0, changesRead)
  if (!answer.ok) return false
  const read: Change[] = answer.data.map((raw: any) => changeOf(raw.monitorID, raw)).reverse()
  const has = new Set(read.map(({ id, at }) => `${id} ${at}`))
  known.changes = [...read, ...known.changes.filter(({ id, at }) => !has.has(`${id} ${at}`))]
  return true
})
/** For a service whose last change is older than those. */
const readLastChange = async (ctx: Context, id: string) => {
  const { known } = kuma
  if (known.lastChange.has(id) || known.changes.some(change => change.id === id)) return
  await once(`change ${id}`, async () => {
    const answer = await kuma.ask(ctx, 'monitorImportantHeartbeatListPaged', Number(id), 0, 1)
    if (answer.ok && answer.data[0]) known.lastChange.set(id, changeOf(id, answer.data[0]))
    return answer.ok
  })
}
const readChecks = async (ctx: Context, id: string) => {
  if (!kuma.sendsLatestOnly) return
  const { known } = kuma
  await once(`checks ${id}`, async () => {
    const answer = await inTurn(() => kuma.ask(ctx, 'getHeartbeatHistory', Number(id)))
    if (!answer.ok) return false
    const read = answer.data.map(checkOf)
    const newest = read.at(-1)?.at ?? 0
    known.checks.set(id, [...read, ...(known.checks.get(id) ?? []).filter(({ at }) => at > newest)].slice(-30))
    return true
  })
}
async function readChart(ctx: Context, id: string) {
  const { known } = kuma
  const chart = known.charts.get(id)
  if (chart && ctx.now() - chart.at < chartMs) return
  const name = `chart ${id}`
  await once(name, async () => {
    const answer = await inTurn(() => kuma.ask(ctx, 'getMonitorChartData', Number(id), 24))
    if (answer.ok) known.charts.set(id, { at: ctx.now(), points: chartPoints(answer.data as RawPoint[], ctx.now()) })
    return answer.ok
  })
  asked.delete(name)
}

/** Everything one resource's reports need that Uptime Kuma doesn't send by itself. */
async function complete(ctx: Context, key: string) {
  await readChanges(ctx)
  if (!isList(key)) return void await Promise.all([readChecks(ctx, key), readLastChange(ctx, key), readChart(ctx, key)])
  const services = servicesIn(kuma.known, groupOf(key))
  const trouble = services.filter(({ id }) => lastCheck(kuma.known, id)?.status !== 1)
  await Promise.all([...new Set([...trouble, ...services])].slice(0, rows).map(({ id }) => readChecks(ctx, id)))
  await Promise.all(trouble.slice(0, rows).map(({ id }) => readLastChange(ctx, id)))
}
/** Completes a resource without waiting. What is new comes with a later report. */
const completeLater = async (ctx: Context, key: string) => {
  const before = answered
  await complete(ctx, key)
  if (answered !== before) late.add(key)
}

const statesOf = (key: string) => servicesIn(kuma.known, groupOf(key)).map(monitor => `${monitor.id}${stateOf(kuma.known, monitor)}`).join(' ')
function reportsFor(ctx: Context, key: string): RuntimeReport[] {
  const { known } = kuma
  if (isList(key)) {
    sent.set(key, { at: ctx.now(), states: statesOf(key) })
    return [
      { key, capability: overviewCapability.name, value: overviewReport(known, groupOf(key)) },
      { key, capability: incidentsCapability.name, value: incidentsReport(known, groupOf(key), ctx.now()) },
    ]
  }
  const monitor = known.monitors.get(key)
  const sensors = monitor ? sensorReports(known, monitor) : undefined
  return [
    { key, capability: serviceCapability.name, value: monitor ? serviceReport(known, monitor) : null },
    { key, capability: 'sensor.state.v1', value: sensors?.state ?? null },
    { key, capability: 'sensor.number.v1', value: sensors?.number ?? null },
  ]
}

export const { identify, catalog, follow, refresh, message, history } = defineRuntimeModule<Settings>({
  async identify(ctx) {
    const { type } = await (await ctx.fetch(`${server(ctx)}/api/entry-page`)).json<{ type?: string }>()
    if (type === 'setup-database') throw new Error('Finish setting up Uptime Kuma first.')
    return type === 'entryPage' || type === 'statusPageMatchedDomain' ? 'Uptime Kuma' : null
  },

  async catalog(ctx) {
    if (!kuma.ready || !kuma.listed) kuma.setMonitors(await readMonitors(ctx))
    await kuma.open(ctx)
    listed = signature()
    const listCapabilities = [overviewCapability.name, incidentsCapability.name]
    const monitors = [...kuma.known.monitors.values()].sort((a, b) => Number(b.group) - Number(a.group) || b.weight - a.weight || a.name.localeCompare(b.name))
    return [
      { key: whole, label: 'Uptime Kuma', icon: 'monitor_heart', order: 0, capabilities: listCapabilities },
      ...monitors.map(({ id, name, group }, index): RuntimeResource => ({
        key: id, label: name.slice(0, 120), icon: group ? 'folder' : 'language', order: index + 1, partOf: whole,
        capabilities: group ? listCapabilities : [serviceCapability.name, 'sensor.state.v1', 'sensor.number.v1'],
      })),
    ]
  },

  follow(_ctx, keys) { used = new Set(keys) },

  async refresh(ctx, keys) {
    await kuma.untilReady()
    const work = keys.map(key => completeLater(ctx, key))
    await Promise.race([Promise.all(work), new Promise(resolve => { setTimeout(resolve, 5000) })])
    for (const key of keys) late.delete(key)
    return keys.flatMap(key => reportsFor(ctx, key))
  },

  async message(ctx, events) {
    const before = kuma.known
    const changed = await kuma.hearAll(ctx, events)
    if (kuma.known !== before) {
      asked = new Map()
      sent = new Map()
      late.clear()
    }
    // Lets answers that just arrived reach whoever asked.
    for (let turn = 0; turn < 5; turn++) await undefined
    if (!kuma.ready) return []
    // A list too large for the connection was left out, so read it again.
    if (changed.ready ? !kuma.listed && kuma.reconnected || signature() !== listed : changed.list && signature() !== listed) await ctx.resources.reload()

    const due = [...used].filter(key => {
      if (late.delete(key)) return true
      if (!isList(key)) return changed.services.has(key)
      const last = sent.get(key)
      return last && (ctx.now() - last.at >= quietMs || (changed.services.size > 0 && statesOf(key) !== last.states))
    })
    for (const key of due) void completeLater(ctx, key)
    return due.flatMap(key => reportsFor(ctx, key))
  },

  async history(ctx, { key, window, resolution, maxItems }) {
    if (isList(key)) return null
    await kuma.untilReady()
    const [start, end] = [Date.parse(window.start), Date.parse(window.end)]
    const hours = Math.ceil((end - start) / 3_600_000)
    const answer = await kuma.ask(ctx, 'getMonitorChartData', Number(key), hours)
    if (!answer.ok) throw new Error('Uptime Kuma didn’t send the response times.')
    const minutes = resolution === 'hour' || hours > 24 ? 60 : Math.max(1, Math.ceil((end - start) / 60_000 / maxItems))
    const samples = stepped(answer.data as RawPoint[], start, end, minutes * 60_000).slice(-maxItems).map(({ at, ping }) => ({ at: new Date(at).toISOString(), value: ping }))
    const now = new Date(ctx.now()).toISOString()
    return { unit: 'ms', samples, coverage: samples.length ? [{ start: samples[0]!.at, end: window.end < now ? window.end : now }] : [], asOf: now, freshUntil: new Date(ctx.now() + 60_000).toISOString() }
  },
})
