// Turns what Uptime Kuma knows into the widgets' reports. Nothing here talks to the server.
import { bars, checkNames, incidentRows, listChecks, pinned, points, rows, runKinds, runNames, serviceChecks } from './capabilities.ts'

export type Monitor = { id: string; name: string; parent: string | null; group: boolean; active: boolean; weight: number }
/** One check. Status is 0 down, 1 up, 2 retrying, 3 under maintenance. */
export type Check = { status: number; ping: number | null; reason: string; at: number }
/** A check that changed what Uptime Kuma thinks of a service. */
export type Change = { id: string; status: number; reason: string; at: number }
export type ChartPoint = { at: number; ping: number | null }
/** Everything read since the connection opened. Lists of checks are oldest first, `changes` too. */
export type Known = {
  monitors: Map<string, Monitor>
  checks: Map<string, Check[]>
  uptime: Map<string, { day?: number | null; month?: number | null }>
  changes: Change[]
  /** The last change of a service whose changes are all older than those in `changes`. */
  lastChange: Map<string, Change>
  charts: Map<string, { at: number; points: ChartPoint[] }>
}
export type State = 'up' | 'slow' | 'down' | 'maintenance' | 'paused'

const minute = 60_000
const iso = (at: number) => new Date(at).toISOString()
const zeroes = (names: string[]) => Object.fromEntries(names.map(name => [name, 0]))
/** Never rounds up to 100%: a service that was away for a minute wasn't always up. */
const percent = (share: number | null | undefined) => typeof share === 'number' ? `${Math.floor(share * 1000 + 1e-6) / 10}%` : '—'

const httpWords: Record<string, string> = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 408: 'Request Timeout', 429: 'Too Many Requests',
  500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
}
const reasons: [RegExp, string][] = [
  [/ECONNREFUSED|connection refused/i, 'Connection refused'],
  [/certificate has expired|CERT_HAS_EXPIRED/i, 'Certificate expired'],
  [/certificate|self.signed|CERT_|ERR_TLS/i, 'Certificate problem'],
  [/ENOTFOUND|EAI_AGAIN|ENODATA|unknown host|name or service not known/i, 'Address not found'],
  [/EHOSTUNREACH|ENETUNREACH|unreachable/i, 'Can’t be reached'],
  [/ECONNRESET|socket hang up|EPIPE/i, 'Connection dropped'],
  [/ETIMEDOUT|ESOCKETTIMEDOUT|ECONNABORTED|time[d ]?-?out|AbortSignal/i, 'Connection timed out'],
  [/packet loss|bytes of data|^ping /i, 'No answer to ping'],
  [/no heartbeat/i, 'No heartbeat received'],
  [/keyword/i, 'Keyword not found'],
]
/** Uptime Kuma passes on what Node said, such as `connect ECONNREFUSED 192.168.1.20:32400`. */
export function reasonOf(message: string) {
  const code = /status code (\d{3})\b/.exec(message)?.[1]
  if (code) return httpWords[code] ? `${code} ${httpWords[code]}` : `Error ${code}`
  const known = reasons.find(([pattern]) => pattern.test(message))
  return known?.[1] ?? (message.split('\n')[0]!.trim().slice(0, 80) || 'No reason given')
}

/** A paused group pauses what is in it. */
function active(known: Known, monitor: Monitor) {
  const seen = new Set<string>()
  for (let at: Monitor | undefined = monitor; at && !seen.has(at.id); at = at.parent === null ? undefined : known.monitors.get(at.parent)) {
    if (!at.active) return false
    seen.add(at.id)
  }
  return true
}
function inside(known: Known, monitor: Monitor, group: string) {
  const seen = new Set<string>()
  for (let parent = monitor.parent; parent !== null && !seen.has(parent); parent = known.monitors.get(parent)?.parent ?? null) {
    if (parent === group) return true
    seen.add(parent)
  }
  return false
}

export const lastCheck = (known: Known, id: string) => known.checks.get(id)?.at(-1)
export function stateOf(known: Known, monitor: Monitor): State {
  if (!active(known, monitor)) return 'paused'
  return (['down', 'up', 'slow', 'maintenance'] as const)[lastCheck(known, monitor.id)?.status ?? 1] ?? 'up'
}
/** Services in the order Uptime Kuma lists them. Paused ones are left out. */
export function servicesIn(known: Known, group: string | null) {
  return [...known.monitors.values()]
    .filter(monitor => !monitor.group && active(known, monitor) && lastCheck(known, monitor.id) && (group === null || inside(known, monitor, group)))
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name))
}

/** The service's last confirmed change. The first tries that fail aren't one yet. */
const changeOf = (known: Known, id: string) => known.changes.findLast(change => change.id === id) ?? known.lastChange.get(id)
function sinceOf(known: Known, id: string, state: State) {
  if (state === 'paused') return null
  const checks = known.checks.get(id) ?? []
  if (state === 'slow') {
    const start = checks.findLastIndex(({ status }) => status !== 2) + 1
    return checks[start] ? iso(checks[start].at) : null
  }
  const change = changeOf(known, id)
  return change && change.status === lastCheck(known, id)?.status ? iso(change.at) : null
}
/** Why a service is in trouble: what the change to down said, or the last failed try. */
function whyOf(known: Known, id: string, state: State) {
  if (state !== 'down' && state !== 'slow') return ''
  const change = state === 'down' ? changeOf(known, id) : undefined
  return change?.status === 0 ? change.reason : lastCheck(known, id)?.reason ?? ''
}

/** Runs of the same trouble in a list's row of bars. A service that keeps going up and down keeps its newest runs. */
export function runsOf(checks: Check[]) {
  const last = checks.slice(-listChecks)
  const from = listChecks - last.length
  const out: Record<string, number> = { from, ...zeroes(runNames) }
  for (const [kind, status] of [['w', 2], ['d', 0], ['m', 3]] as const) {
    const found: [number, number][] = []
    last.forEach((check, index) => {
      if (check.status !== status) return
      const run = found.at(-1)
      if (run?.[1] === from + index) run[1]++
      else found.push([from + index, from + index + 1])
    })
    found.slice(-runKinds[kind]).forEach(([start, end], n) => {
      out[`${kind}${n}a`] = start
      out[`${kind}${n}b`] = end
    })
  }
  return out
}

const rank: Record<State, number> = { down: 0, slow: 1, maintenance: 2, up: 3, paused: 4 }
const average = (shares: (number | null | undefined)[]) => {
  const read = shares.filter(share => typeof share === 'number')
  return read.length ? read.reduce((sum, share) => sum + share, 0) / read.length : null
}

export function overviewReport(known: Known, group: string | null) {
  const all = servicesIn(known, group).map(monitor => ({ monitor, state: stateOf(known, monitor) }))
  const inOrder = [...all].sort((a, b) => rank[a.state] - rank[b.state])
  const count = (state: State) => all.filter(service => service.state === state).length
  const [down, slow] = [count('down'), count('slow')]
  const first = inOrder[0]
  const state: State = down ? 'down' : slow ? 'slow' : 'up'
  const [many, word] = down ? [down, 'down'] : [slow, 'retrying']
  const name = first?.monitor.name.slice(0, 64) ?? ''
  // Over 40 services each bar stands for several, and any trouble keeps at least one.
  const scale = Math.min(1, bars / Math.max(1, all.length))
  const [downBars, slowBars] = [Math.ceil(down * scale), Math.ceil(slow * scale)]
  return {
    state, up: count('up'), down, total: all.length,
    words: !all.length ? 'No services' : state === 'up' ? 'All up' : many === 1 ? `${name} is ${word}` : `${many} services ${word}`,
    short: !all.length ? 'No services' : state === 'up' ? 'All up' : many === 1 ? `${name} is ${word}` : `${many} ${word}`,
    reason: first && state !== 'up' ? many === 1 ? whyOf(known, first.monitor.id, first.state) : inOrder.slice(0, many).map(({ monitor }) => monitor.name).join(', ').slice(0, 80) : '',
    since: first && state !== 'up' && many === 1 ? sinceOf(known, first.monitor.id, first.state) : null,
    month: percent(average(all.map(({ monitor }) => known.uptime.get(monitor.id)?.month))),
    bars: { down: downBars, slow: slowBars, all: Math.min(bars, all.length) },
    services: inOrder.slice(0, rows).map(({ monitor, state }, index) => {
      const trouble = state === 'down' || state === 'slow'
      return {
        id: monitor.id.slice(0, 16), name: monitor.name.slice(0, 64), state, day: percent(known.uptime.get(monitor.id)?.day), since: trouble ? sinceOf(known, monitor.id, state) : null,
        checks: runsOf(known.checks.get(monitor.id) ?? []),
        pinSmall: trouble && index < pinned.small, pinWide: trouble && index < pinned.wide, pinLarge: trouble && index < pinned.large,
      }
    }),
  }
}

const stateWords: Record<State, string> = { up: 'Up', slow: 'Retrying', down: 'Down', maintenance: 'Maintenance', paused: 'Paused' }

export function serviceReport(known: Known, monitor: Monitor) {
  const state = stateOf(known, monitor)
  const checks = known.checks.get(monitor.id) ?? []
  if (!checks.length && state !== 'paused') return null
  const uptime = known.uptime.get(monitor.id)
  const shown = checks.slice(-serviceChecks)
  return {
    name: monitor.name.slice(0, 64), state, words: stateWords[state], reason: whyOf(known, monitor.id, state), since: sinceOf(known, monitor.id, state),
    ping: state === 'up' ? checks.at(-1)?.ping ?? null : null, day: percent(uptime?.day), month: percent(uptime?.month),
    checks: { ...zeroes(checkNames), ...Object.fromEntries(shown.map(({ status }, index) => [`b${serviceChecks - shown.length + index}`, [3, 1, 2, 4][status] ?? 0])) },
    pings: (known.charts.get(monitor.id)?.points ?? []).map(({ at, ping }) => ({ at: iso(at), value: ping })),
  }
}

export function sensorReports(known: Known, monitor: Monitor) {
  const state = stateOf(known, monitor)
  const check = lastCheck(known, monitor.id)
  return {
    state: check || state === 'paused' ? { state, label: stateWords[state], active: state === 'paused' ? null : state === 'up' } : null,
    number: state === 'up' && typeof check?.ping === 'number' ? { value: check.ping, unit: 'ms', digits: 0 } : null,
  }
}

export type RawPoint = { up: number; down: number; avgPing: number | null; timestamp: number }
/** Brings response times down to one point for each step from `start`. A step without an answer breaks the line. */
export function stepped(raw: RawPoint[], start: number, end: number, step: number): ChartPoint[] {
  const sums = Array.from({ length: Math.ceil((end - start) / step) }, () => ({ total: 0, up: 0, seen: false }))
  for (const { up, avgPing, timestamp } of raw) {
    const sum = sums[Math.floor((timestamp * 1000 - start) / step)]
    if (!sum) continue
    sum.seen = true
    if (up > 0 && typeof avgPing === 'number') {
      sum.up += up
      sum.total += avgPing * up
    }
  }
  const [first, last] = [sums.findIndex(({ seen }) => seen), sums.findLastIndex(({ seen }) => seen)]
  if (first < 0) return []
  return sums.map(({ total, up }, index) => ({ at: start + index * step, ping: up ? Math.round(total / up * 10) / 10 : null })).slice(first, last + 1)
}
/** One service's last 24 hours, in steps of 20 minutes. */
export function chartPoints(raw: RawPoint[], now: number) {
  const step = 24 * 60 * minute / points
  const end = Math.ceil(now / step) * step
  return stepped(raw, end - points * step, end, step)
}

const lasted = (time: number) => {
  const minutes = Math.floor(time / minute)
  if (minutes < 1) return `${Math.max(1, Math.round(time / 1000))} sec`
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24]
  if (days) return hours ? `${days} d ${hours} h` : `${days} d`
  return hours ? minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h` : `${minutes} min`
}

/** Pairs each change to down with the service's next change. */
export function incidentsReport(known: Known, group: string | null, now: number) {
  const services = new Map(servicesIn(known, group).map(monitor => [monitor.id, monitor]))
  const open = new Map<string, Change>()
  const found: { change: Change; end: number | null }[] = []
  for (const change of known.changes) {
    if (!services.has(change.id)) continue
    const start = open.get(change.id)
    if (change.status === 0) { if (!start) open.set(change.id, change) }
    else if (start) {
      found.push({ change: start, end: change.at })
      open.delete(change.id)
    }
  }
  // A service that went down before the oldest change read here is still an incident.
  for (const id of services.keys()) {
    const change = open.get(id) ?? known.lastChange.get(id)
    if (change?.status === 0 && lastCheck(known, id)?.status === 0) found.push({ change, end: null })
  }
  const states = [...services.values()].map(monitor => stateOf(known, monitor))
  return {
    down: states.filter(state => state === 'down').length, up: states.filter(state => state === 'up').length, total: services.size,
    items: found.sort((a, b) => b.change.at - a.change.at).slice(0, incidentRows).map(({ change, end }) => ({
      id: `${change.id}-${change.at}`.slice(0, 32), name: services.get(change.id)!.name.slice(0, 64), ongoing: end === null, recent: now - change.at < 6 * 24 * 60 * minute,
      at: iso(change.at), lasted: end === null ? '' : lasted(end - change.at), reason: change.reason,
    })),
  }
}
