import { defineCapability } from 'haku-sdk/extension'

const count = { type: 'integer', minimum: 0 } as const
const flag = { type: 'boolean' } as const
const words = (maxLength: number) => ({ type: 'string', maxLength }) as const
const time = { type: 'string', maxLength: 32, nullable: true } as const
const reading = { type: 'number', nullable: true } as const
const object = <P extends Record<string, unknown>>(properties: P) => ({ type: 'object' as const, required: Object.keys(properties), properties })
const numbered = (names: string[], maximum: number) => object(Object.fromEntries(names.map(name => [name, { type: 'integer' as const, minimum: 0, maximum }])))

/** The most services in a list, and incidents in theirs. */
export const rows = 36
export const incidentRows = 20
/** How many services in trouble may stay on top of the scrolling list, by tile. Each leaves a row free to scroll. */
export const pinned = { small: 2, wide: 3, large: 8 }

/** How many checks a row of bars shows: in a list, and for one service. */
export const listChecks = 20
export const serviceChecks = 30
/** The most services the row of bars in Headline draws. */
export const bars = 40
/** The most points in one service's response times. */
export const points = 72

const state = { type: 'string' as const, maxLength: 12, enum: ['up', 'slow', 'down', 'maintenance', 'paused'] }

/**
 * A list's last checks, as runs from one slot to another: `w` retrying, `d` down and `m` maintenance. `from` is the first
 * slot with a check. This is small enough for a whole list of services, where a number for each check isn't.
 */
export const runKinds = { w: 3, d: 6, m: 1 } as const
export const runNames = Object.entries(runKinds).flatMap(([kind, most]) => Array.from({ length: most }, (_, n) => [`${kind}${n}a`, `${kind}${n}b`]).flat())
export const checkNames = Array.from({ length: serviceChecks }, (_, n) => `b${n}`)

/** The services of a whole server, or of one of its groups. */
export const overview = defineCapability({
  name: 'satorusaka.kuma.overview.v1',
  report: object({
    state, up: count, down: count, total: count, words: words(80), short: words(80), reason: words(80), since: time, month: words(8),
    // Headline's bars, one for each service, those in trouble first. Over 40 services, a bar stands for more than one.
    bars: object({ down: count, slow: count, all: count }),
    services: { type: 'array', maxItems: rows, items: object({
      id: words(16), name: words(64), state, day: words(8), since: time, checks: numbered(['from', ...runNames], listChecks), pinSmall: flag, pinWide: flag, pinLarge: flag,
    }) },
  }),
  actions: {},
})

export const service = defineCapability({
  name: 'satorusaka.kuma.service.v1',
  report: object({
    name: words(64), state, words: words(16), reason: words(80), since: time, ping: reading, day: words(8), month: words(8),
    // 0 no check, 1 up, 2 retrying, 3 down, 4 maintenance. The newest is last.
    checks: numbered(checkNames, 4),
    pings: { type: 'array', maxItems: points, items: object({ at: words(32), value: reading }) },
  }),
  actions: {},
})

export const incidents = defineCapability({
  name: 'satorusaka.kuma.incidents.v1',
  report: object({
    down: count, up: count, total: count,
    items: { type: 'array', maxItems: incidentRows, items: object({ id: words(32), name: words(64), ongoing: flag, recent: flag, at: words(32), lasted: words(24), reason: words(80) }) },
  }),
  actions: {},
})
