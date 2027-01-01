// Uptime Kuma's own protocol: Socket.IO, as text over a WebSocket or over plain requests. Version 2 signs in with a user
// name and password, version 3 with an API key. An integration added before 1.3.0 has no version, and either of them in
// `password`.
import type { RuntimeConnectionEvent, RuntimeContext } from 'haku-sdk/runtime'
import { reasonOf } from './reports.ts'
import type { Change, Check, Known, Monitor } from './reports.ts'

export type Settings = { address: string; version: '2' | '3' | null; username: string | null }
export type Context = RuntimeContext<Settings>
type Json = any

const connection = 'kuma'
const path = '/socket.io/?EIO=4&transport='
const keptChecks = 30

export const server = (ctx: Context) => new URL(ctx.settings.address.includes('://') ? ctx.settings.address : `http://${ctx.settings.address}`).origin
const headers = (ctx: Context, takesKey: boolean): Record<string, string> => takesKey ? { authorization: `Bearer ${ctx.secret(ctx.settings.version ? 'key' : 'password')}` } : {}
/** Only version 3 has a REST API, which asks for a key. Version 2 answers with its web page. */
async function takesApiKey(ctx: Context) {
  const answer = await ctx.fetch(`${server(ctx)}/api/monitors`)
  const takesKey = answer.status === 401 && (await answer.text()).startsWith('{"ok":false')
  const { version } = ctx.settings
  if (version === '2' && takesKey) throw new Error('This is Uptime Kuma 3. Choose version 3, which signs in with an API key.')
  if (version === '3' && !takesKey) throw new Error('Uptime Kuma didn’t ask for an API key. Turn on API and MCP in its General settings, or choose version 2.')
  return takesKey
}
/** Haku puts the password in when it sends this. */
const login = (ctx: Context) => `["login",{"username":${JSON.stringify(ctx.settings.username)},"password":"${ctx.secret('password')}","token":""}]`

function refusal({ msg, tokenRequired }: { msg?: string; tokenRequired?: boolean }) {
  if (tokenRequired) return 'This account uses two-factor sign-in, which Haku can’t do. Use an account without it.'
  if (msg === 'authIncorrectCreds') return 'Uptime Kuma didn’t accept this user name and password.'
  if (msg?.startsWith('Too frequently')) return 'Uptime Kuma is limiting sign-ins. Try again in a minute.'
  return 'Uptime Kuma refused the sign-in.'
}
const keyRefused = 'Uptime Kuma 3 didn’t accept this API key. Check the key, and that API and MCP is on in its General settings.'

export const time = (text: string) => Date.parse(/[TZ]/.test(text) ? text : `${text.replace(' ', 'T')}Z`)
export const checkOf = (raw: Json): Check => ({ status: Number(raw.status), ping: typeof raw.ping === 'number' ? raw.ping : null, reason: Number(raw.status) === 1 ? '' : reasonOf(String(raw.msg ?? '')), at: time(raw.time) })
export const changeOf = (id: unknown, raw: Json): Change => ({ id: String(id), status: Number(raw.status), reason: Number(raw.status) === 0 ? reasonOf(String(raw.msg ?? '')) : '', at: time(raw.time) })
const monitorOf = (id: string, raw: Json): Monitor => ({ id, name: String(raw.name ?? '').trim() || `Monitor ${id}`, parent: raw.parent == null ? null : String(raw.parent), group: raw.type === 'group', active: Boolean(raw.active), weight: Number(raw.weight) || 0 })
export const monitorsOf = (list: Json) => new Map(Object.entries(list).map(([id, raw]) => [id, monitorOf(id, raw)]))

/**
 * The list of monitors over plain requests. Version 2 sends about 2.7 KB for each, so a long list is too large for a
 * WebSocket message, which may hold 256 KB. An answer to a request may hold 2 MB.
 */
export async function readMonitors(ctx: Context) {
  const url = `${server(ctx)}${path}polling`
  const takesKey = await takesApiKey(ctx)
  const sent = headers(ctx, takesKey)
  const hello = await ctx.fetch(url, { headers: sent })
  const location = hello.headers.location
  if (hello.status >= 300 && hello.status < 400 && location) throw new Error(`This address forwards to another. Use ${new URL(location, server(ctx)).origin} instead.`)
  const sid = /^0(\{.*\})$/s.exec(hello.ok ? await hello.text() : '')?.[1]
  if (!sid) throw new Error('There’s no Uptime Kuma at this address.')
  const session = `${url}&sid=${encodeURIComponent(JSON.parse(sid).sid)}`
  const post = (body: string) => ctx.fetch(session, { method: 'POST', headers: { ...sent, 'content-type': 'text/plain;charset=UTF-8' }, body })
  await post('40')
  let signingIn = false
  try {
    // Other news, such as a check that just ran, can come before the list.
    const until = ctx.now() + 10_000
    for (let polls = 0; polls < 100 && ctx.now() < until; polls++) {
      const poll = ctx.fetch(session, { headers: sent })
      const answer = await (signingIn ? Promise.race([poll, new Promise<undefined>(resolve => { setTimeout(resolve, 7000) })]) : poll)
      // Version 3 doesn't answer a sign-in with a password at all.
      if (!answer) throw new Error('Uptime Kuma 3 needs an API key. Turn on API and MCP in its General settings, then add a key.')
      if (!answer.ok) throw new Error(signingIn ? 'Uptime Kuma couldn’t read the sign-in. A password with " or \\ in it doesn’t work yet.' : `Uptime Kuma answered ${answer.status}.`)
      for (const packet of (await answer.text()).split('\x1e')) {
        if (packet === '2') await post('3')
        else if (packet.startsWith('430')) {
          const [result] = JSON.parse(packet.slice(3))
          if (!result.ok) throw new Error(refusal(result))
        } else if (packet.startsWith('42')) {
          const [name, value] = JSON.parse(packet.slice(2))
          if (name === 'monitorList') return monitorsOf(value)
          if (name === 'loginRequired') {
            if (takesKey) throw new Error(keyRefused)
            signingIn = true
            await post(`420${login(ctx)}`)
          }
        }
      }
      if (signingIn) await new Promise<void>(resolve => { setTimeout(resolve, 100) })
    }
    // Says goodbye without waiting: Uptime Kuma doesn't always answer it.
  } finally { void post('41').catch(() => {}) }
  throw new Error('Uptime Kuma didn’t send its monitors.')
}

type Answer = { ok: boolean; data?: Json; msg?: string }
/** What a batch of messages changed. */
export type Changed = { services: Set<string>; list: boolean; ready: boolean }

/** Follows Uptime Kuma over its WebSocket and keeps what it says. */
export function createFollower() {
  const fresh = (): Known => ({ monitors: new Map(), checks: new Map(), uptime: new Map(), changes: [], lastChange: new Map(), charts: new Map() })
  let known = fresh()
  let ready = false
  let opened = false
  let reconnected = false
  let listed = false
  let sendsLatestOnly = false
  let latest = false
  let stats = false
  let takesKey = false
  let next = 0
  let answers = new Map<number, (answer: Answer) => void>()
  let waiting: (() => void)[] = []
  const send = (ctx: Context, text: string) => ctx.connections.send(connection, text)

  function forget() {
    reconnected = true
    // Old answers do until new ones are here, which spares a server that just started.
    const { monitors, charts, lastChange } = known
    known = { ...fresh(), monitors, charts, lastChange }
    ready = listed = latest = stats = false
    giveUp()
  }
  function giveUp() {
    for (const answer of answers.values()) answer({ ok: false })
    answers = new Map()
  }
  /** Asks a question. The answer comes with a later message, so `message` may ask but never wait. */
  function ask(ctx: Context, name: string, ...args: unknown[]) {
    return new Promise<Answer>(resolve => {
      const id = next++
      answers.set(id, resolve)
      Promise.resolve(send(ctx, `42${id}${JSON.stringify([name, ...args])}`)).catch(() => {
        answers.delete(id)
        resolve({ ok: false })
      })
    })
  }
  function becomeReady(changed: Changed) {
    if (ready) return
    ready = changed.ready = true
    for (const resolve of waiting.splice(0)) resolve()
  }

  function hear(ctx: Context, name: string, args: Json[], changed: Changed) {
    const [first] = args
    switch (name) {
      case 'loginRequired':
        if (takesKey) return void ctx.log('error', keyRefused)
        answers.set(next, answer => {
          if (answer.ok) becomeReady(changed)
          else ctx.log('error', refusal(answer))
        })
        void send(ctx, `42${next++}${login(ctx)}`)
        return
      case 'monitorList':
        known.monitors = monitorsOf(first)
        listed = changed.list = true
        return
      case 'updateMonitorIntoList':
        for (const [id, monitor] of monitorsOf(first)) {
          known.monitors.set(id, monitor)
          changed.services.add(id)
        }
        changed.list = true
        return
      case 'deleteMonitorFromList':
        known.monitors.delete(String(first))
        known.checks.delete(String(first))
        changed.services.add(String(first))
        changed.list = true
        return
      // Version 3 sends the rest a few seconds later, unless it hears that the list is on screen.
      case 'statusPageList':
        if (!ready) void send(ctx, '42["dashboardRendered"]')
        return
      case 'heartbeatList': {
        const [, list, whole] = args
        const id = String(first)
        known.checks.set(id, [...whole ? [] : known.checks.get(id) ?? [], ...list.slice(-keptChecks).map(checkOf)].slice(-keptChecks))
        changed.services.add(id)
        return
      }
      case 'heartbeatLists':
        sendsLatestOnly = latest = true
        for (const [id, list] of Object.entries<Json[]>(first)) known.checks.set(id, list.map(checkOf))
        if (stats) becomeReady(changed)
        return
      case 'stats':
        for (const [id, numbers] of Object.entries<Json>(first)) {
          known.uptime.set(id, { day: numbers.uptime24, month: numbers.uptime720 })
          changed.services.add(id)
        }
        // A server that just started sends these to everyone, before the checks.
        stats = true
        if (latest) becomeReady(changed)
        return
      case 'uptime': {
        const [, period, share] = args
        const uptime = known.uptime.get(String(first)) ?? {}
        if (Number(period) === 24) uptime.day = share
        if (Number(period) === 720) uptime.month = share
        known.uptime.set(String(first), uptime)
        return
      }
      case 'heartbeat': {
        const id = String(first.monitorID)
        known.checks.set(id, [...known.checks.get(id) ?? [], checkOf(first)].slice(-keptChecks))
        if (first.important) known.changes.push(changeOf(id, first))
        if (first.stats) known.uptime.set(id, { day: first.stats.uptime24, month: first.stats.uptime720 })
        changed.services.add(id)
        return
      }
    }
  }

  return {
    get known() { return known },
    get ready() { return ready },
    /** Whether the monitors came over the connection, so they are current. */
    get listed() { return listed },
    get reconnected() { return reconnected },
    /** Version 3 sends only each service's latest check, and has the ones before for the asking. */
    get sendsLatestOnly() { return sendsLatestOnly },
    async open(ctx: Context) {
      if (opened) return
      takesKey = await takesApiKey(ctx)
      await ctx.connections.open(connection, `${server(ctx).replace(/^http/, 'ws')}${path}websocket`, { headers: headers(ctx, takesKey), skipLarge: true } as Parameters<Context['connections']['open']>[2])
      opened = true
    },
    /** Keeps the list read over plain requests until the connection sends its own. */
    setMonitors(monitors: Known['monitors']) { if (!listed) known.monitors = monitors },
    ask,
    /** Waits until everything Uptime Kuma sends after signing in is here. */
    async untilReady() {
      if (ready) return
      await Promise.race([new Promise<void>(resolve => { waiting.push(resolve) }), new Promise(resolve => { setTimeout(resolve, 9000) })])
      if (!ready) throw new Error('Still waiting for Uptime Kuma.')
    },
    async hearAll(ctx: Context, events: RuntimeConnectionEvent[]) {
      const changed: Changed = { services: new Set(), list: false, ready: false }
      for (const event of events) {
        if (event.type === 'closed') forget()
        // The part that was too large may have been an answer. Whoever asked asks again later.
        else if ((event.type as string) === 'skipped') { if (ready) giveUp() }
        else if (event.type === 'dropped') {
          // What was missed can't be asked for again, so start over.
          forget()
          await ctx.connections.close(connection)
          opened = false
          await this.open(ctx)
        } else if (event.type === 'message') {
          const text = String(event.data)
          if (text === '2') void send(ctx, '3')
          else if (text.startsWith('0')) void send(ctx, '40')
          else if (text.startsWith('43')) {
            const [, id, body] = /^43(\d+)(.*)$/s.exec(text) ?? []
            const answer = answers.get(Number(id))
            answers.delete(Number(id))
            answer?.(JSON.parse(body!)[0])
          } else if (text.startsWith('42')) {
            const [name, ...args] = JSON.parse(text.slice(2))
            hear(ctx, name, args, changed)
          }
        }
      }
      // With sign-in turned off there is no sign-in to answer, so version 2 is ready once every service has sent its checks.
      if (!ready && known.monitors.size && [...known.monitors.keys()].every(id => known.checks.has(id)) && known.uptime.size) becomeReady(changed)
      return changed
    },
  }
}
