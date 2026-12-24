// A made-up Uptime Kuma: Socket.IO over plain requests and over a WebSocket, as versions 2 and 3 speak it.
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocketServer } from 'ws'
import type { WebSocket } from 'ws'
import type { ModuleRequest } from 'haku-sdk/testing'

export const now = '2026-12-24T04:30:00.000Z'
const start = Date.parse(now)
/** Uptime Kuma writes times in UTC, without saying so. */
export const ago = (minutes: number) => new Date(start - minutes * 60_000).toISOString().replace('T', ' ').replace('Z', '')
export const beat = (status: number, minutes: number, change: object = {}) => ({ status, time: ago(minutes), msg: status === 1 ? '200 - OK' : 'connect ECONNREFUSED 192.168.1.20:32400', ping: status === 1 ? 40 : null, important: 0, ...change })
export const monitor = (id: number, name: string, change: object = {}) => ({ id, name, type: 'http', active: true, parent: null, weight: 2000, ...change })
export const account = { username: 'haku', password: 'made-up-password' }
export const apiKey = 'uk1_made-up-key'

export type Kuma = {
  version: 2 | 3
  monitors: ReturnType<typeof monitor>[]
  beats: Record<number, ReturnType<typeof beat>[]>
  /** The changes, newest first, as Uptime Kuma answers them. */
  changes?: ({ monitorID: number } & ReturnType<typeof beat>)[]
  chart?: { up: number; down: number; avgPing: number | null; timestamp: number }[]
}

export async function startKuma(kuma: Kuma) {
  const sockets = new Set<WebSocket>()
  const calls: [name: string, ...args: unknown[]][] = []
  const list = () => Object.fromEntries(kuma.monitors.map(item => [item.id, item]))
  const uptime = { day: 0.98765, month: 1 }

  const http = createServer()
  const server = new WebSocketServer({ server: http })
  server.on('connection', (socket, request) => {
    sockets.add(socket)
    const emit = (...event: unknown[]) => socket.send(`42${JSON.stringify(event)}`)
    const everything = () => {
      emit('monitorList', list())
      emit('statusPageList', {})
      if (kuma.version === 3) return
      for (const { id } of kuma.monitors) {
        emit('heartbeatList', String(id), kuma.beats[id] ?? [], false)
        emit('uptime', String(id), 24, uptime.day)
        emit('uptime', String(id), 720, uptime.month)
      }
    }
    const answer = (name: string, args: any[]): unknown => {
      if (name === 'login') {
        const ok = args[0].username === account.username && args[0].password === account.password
        if (ok) everything()
        return { ok }
      }
      if (name === 'monitorImportantHeartbeatListPaged') return { ok: true, data: (kuma.changes ?? []).filter(({ monitorID }) => args[0] === null || monitorID === args[0]).slice(args[1], args[1] + args[2]) }
      if (name === 'getHeartbeatHistory' && kuma.version === 3) return { ok: true, data: kuma.beats[args[0]] ?? [] }
      if (name === 'getMonitorChartData') return { ok: true, data: kuma.chart ?? [] }
      return undefined
    }
    socket.on('message', data => {
      const text = String(data)
      if (text === '40') {
        socket.send('40{"sid":"made-up"}')
        if (kuma.version === 3 && request.headers.authorization === `Bearer ${apiKey}`) everything()
        else emit('loginRequired')
      }
      const [, id, body] = /^42(\d*)(\[.*)$/s.exec(text) ?? []
      if (!body) return
      const [name, ...args] = JSON.parse(body)
      calls.push([name, ...args])
      if (name === 'dashboardRendered' && kuma.version === 3) {
        emit('heartbeatLists', Object.fromEntries(kuma.monitors.map(({ id }) => [id, (kuma.beats[id] ?? []).slice(-1)])))
        emit('stats', Object.fromEntries(kuma.monitors.map(({ id }) => [id, { uptime24: uptime.day, uptime720: uptime.month }])))
      }
      const result = answer(name, args)
      if (id && result) socket.send(`43${id}${JSON.stringify([result])}`)
    })
    socket.on('close', () => sockets.delete(socket))
    socket.send('0{"sid":"made-up","pingInterval":25000}')
  })
  await new Promise<void>(resolve => { http.listen(0, '127.0.0.1', resolve) })

  /** What plain requests are answered: one queue, as each test has one session at a time. */
  let packets: string[] = []
  let signedIn = false
  const respond = async ({ url, method, headers, body = '' }: ModuleRequest) => {
    if (url.pathname === '/api/monitors') return kuma.version === 3 ? new Response('{"ok":false,"msg":"Missing API key"}', { status: 401 }) : new Response('<html>')
    if (url.pathname !== '/socket.io/') return new Response('Not here', { status: 404 })
    if (method === 'GET' && !url.searchParams.has('sid')) {
      packets = []
      signedIn = kuma.version === 3 && headers.authorization === `Bearer ${apiKey}`
      return new Response('0{"sid":"polling"}')
    }
    if (method === 'GET') return new Response(packets.splice(0).join('\x1e') || '6')
    if (body === '40') packets.push('40{"sid":"polling"}', '42["info",{}]', signedIn ? `42${JSON.stringify(['monitorList', list()])}` : '42["loginRequired"]')
    if (body.startsWith('420')) {
      const [, given] = JSON.parse(body.slice(3))
      const ok = given.username === account.username && given.password === account.password
      packets.push(...ok ? ['42["avgPing","1",40]', `42${JSON.stringify(['monitorList', list()])}`, '430[{"ok":true}]'] : [`430${JSON.stringify([{ ok: false, msg: 'authIncorrectCreds', msgi18n: true }])}`])
    }
    return new Response('ok')
  }
  return {
    respond, calls, kuma,
    route: () => ({ address: '127.0.0.1', port: (http.address() as AddressInfo).port }),
    /** Sends an event to everyone who is connected. */
    emit(...event: unknown[]) { for (const socket of sockets) socket.send(`42${JSON.stringify(event)}`) },
    drop() { for (const socket of sockets) socket.terminate() },
    async stop() {
      for (const socket of sockets) socket.terminate()
      server.close()
      await new Promise(resolve => { http.close(resolve) })
    },
  }
}
