// Made-up servers for the previews, put through the module's own reports.
import { chartPoints, incidentsReport, overviewReport, serviceReport } from './reports.ts'
import type { Change, Check, Known } from './reports.ts'

export const clock = { at: '2026-12-24T12:30:00', zone: 'UTC' }
const now = Date.parse(`${clock.at}Z`)
const minute = 60_000
const reasons = { refused: 'Connection refused', timeout: 'Connection timed out', busy: '503 Service Unavailable', gateway: '502 Bad Gateway', ping: 'No answer to ping' }

/** Name, response time, uptime for a day and a month, and checks that went wrong, by how many checks ago. */
type Sample = [name: string, ping: number, day: number, month?: number, wrong?: Record<number, 0 | 2>]
const samples: Sample[] = [
  ['Home Assistant', 14, 1], ['Immich', 92, 0.999, 0.998, { 14: 2 }], ['Plex', 38, 0.997, 0.998, { 9: 0 }], ['NAS', 6, 1], ['Pi-hole', 4, 1], ['Website', 212, 0.998, 0.997, { 5: 2 }],
  ['Vaultwarden', 21, 1], ['Nextcloud', 143, 0.996, 0.995, { 18: 0 }], ['Router', 2, 1], ['Paperless', 57, 1], ['Backups', 18, 1], ['Grafana', 33, 1], ['Jellyfin', 41, 1],
  ['Gitea', 25, 0.999, 0.999, { 12: 2 }], ['AdGuard', 3, 1], ['Printer', 9, 0.982, 0.99, { 15: 0, 16: 0 }], ['Syncthing', 16, 1], ['Blog', 188, 0.999],
]
const past: [name: string, minutesAgo: number, lasted: number, reason: string][] = [
  ['Website', 890, 3, reasons.busy], ['Nextcloud', 3318, 26, reasons.timeout], ['Plex', 3865, 8, reasons.refused], ['Immich', 9400, 1, reasons.gateway], ['Router', 13_200, 2, reasons.ping],
  ['Printer', 14_700, 125, reasons.ping], ['Gitea', 19_000, 4, reasons.gateway], ['Website', 21_800, 12, 'Certificate expired'], ['Nextcloud', 26_100, 7, reasons.busy],
]

function known(down: Record<string, string>, slow: string[] = []): Known {
  const ids = new Map(samples.map(([name], index) => [name, String(index + 1)]))
  const changes: Change[] = [...samples.map(([name]): Change => ({ id: ids.get(name)!, status: 1, reason: '', at: now - 40 * 1440 * minute })),
    ...past.flatMap(([name, ago, lasted, reason]) => [{ id: ids.get(name)!, status: 0, reason, at: now - ago * minute }, { id: ids.get(name)!, status: 1, reason: '', at: now - (ago - lasted) * minute }]),
    ...Object.entries(down).map(([name, reason], index) => ({ id: ids.get(name)!, status: 0, reason, at: now - (12 + index * 3) * minute }))].sort((a, b) => a.at - b.at)
  return {
    changes, lastChange: new Map(),
    monitors: new Map(samples.map(([name], index) => [String(index + 1), { id: String(index + 1), name, parent: null, group: false, active: true, weight: samples.length - index }])),
    checks: new Map(samples.map(([name, ping, , , wrong = {}], index) => [String(index + 1), Array.from({ length: 30 }, (_, slot): Check => {
      const ago = 29 - slot
      const status: number = name in down && ago < 3 ? 0 : slow.includes(name) && ago < 2 ? 2 : wrong[ago] ?? 1
      return { status, ping: status === 1 ? ping : null, reason: status === 1 ? '' : down[name] ?? reasons.busy, at: now - ago * minute }
    })])),
    uptime: new Map(samples.map(([name, , day, month = 1], index) => [String(index + 1), { day: name in down ? 0.964 : day, month: month - (name in down ? 0.003 : 0) }])),
    charts: new Map([['3', { at: now, points: chartPoints(Array.from({ length: 288 }, (_, step) => {
      const away = 'Plex' in down && step > 280
      return { up: away ? 0 : 5, down: away ? 5 : 0, timestamp: (now - (287 - step) * 5 * minute) / 1000, avgPing: 34 + 7 * Math.sin(step / 24) + (step * 7919 % 97) / 11 + (step > 122 && step < 131 ? 14 : 0) }
    }), now) }]]),
  }
}
const reports = (from: Known) => ({ overview: overviewReport(from, null), incidents: incidentsReport(from, null, now), service: serviceReport(from, from.monitors.get('3')!)! })

export const calm = reports(known({}))
export const trouble = reports(known({ Plex: reasons.refused }, ['Website']))
/** Several down at once, more than a small tile pins. */
export const outage = reports(known({ Plex: reasons.refused, Immich: reasons.refused, Nextcloud: reasons.timeout, NAS: reasons.ping, Jellyfin: reasons.refused, Syncthing: reasons.timeout }))
