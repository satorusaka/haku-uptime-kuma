// What the four widgets share: their colours and the small pieces they are made of.
import { add, circle, compare, div, fitList, frame, group, joined, level, line as stroke, max, modify, mul, padding, paint, rect, scene, sceneSize, select, stack, sub, text, value, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { bars, listChecks, runKinds, serviceChecks } from './capabilities.ts'

export type Item = Readonly<Record<string, WidgetRef>>
type Words = Parameters<typeof text>[0]
type Weight = 'thin' | 'regular' | 'medium'

export const palette = {
  good: { light: '#1f9d4c', dark: '#4cd97b' }, warn: { light: '#b07800', dark: '#f5b83d' }, bad: { light: '#d1372c', dark: '#ff6b5e' },
  idle: { light: '#a3a4a8', dark: '#6a6b70' }, none: { light: '#dbdbd8', dark: '#313236' },
}
const inks = [['up', 'good', 'Up'], ['slow', 'warn', 'Retrying'], ['down', 'bad', 'Down'], ['maintenance', 'idle', 'Under maintenance'], ['paused', 'idle', 'Paused']] as const

export const is = (field: WidgetRef, equals: string | boolean | number): WidgetPredicate => ({ field, equals })
export const not = (field: WidgetRef, equals: string | boolean | number): WidgetPredicate => ({ field, equals, not: true })

export const row = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap }, ...nodes)
export const baseline = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'baseline', justify: 'start', gap }, ...nodes)
export const apart = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'between', gap }, ...nodes)
export const lines = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'start', gap }, ...nodes)
export const column = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap, fill: true }, ...nodes)
/** The first piece at the top of the tile, and the last at the bottom. */
export const spread = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap, fill: true }, ...nodes)
export const wide = (node: WidgetNode) => modify(node, frame({ width: 'fill' }))
export const cell = (width: number, ...nodes: WidgetNode[]) => modify(stack({ axis: 'horizontal', justify: 'end', gap: 0, fill: true }, ...nodes), frame({ width }))

export const words = (content: Words, size: number, weight: Weight = 'regular', most: 1 | 2 = 1) => text(content, 'body', { size, weight, lines: most })
export const quiet = (content: Words, size: number, weight: Weight = 'regular') => level(words(content, size, weight), 'secondary')
export const faint = (content: Words, size: number) => level(words(content, size), 'tertiary')
const typed = (size: number, weight: Weight = 'regular') => ({ typography: { size, weight } })
export const number = (field: WidgetRef, size: number, weight: Weight = 'regular', level: 'primary' | 'secondary' = 'primary') => value(field, { digits: 0, level, ...typed(size, weight) })
export const milliseconds = (field: WidgetRef, size: number) => value(field, { unit: 'ms', unitStyle: 'compact', digits: 0, fallback: '—', ...typed(size, 'thin') })
/** How long ago, counting on by itself: "12 min". */
export const ago = (field: WidgetRef, size: number, weight: Weight = 'regular', level: 'primary' | 'secondary' = 'secondary') => value(field, { format: 'duration', direction: 'since', style: 'largest', fallback: '', level, ...typed(size, weight) })

/** The same piece in the colour of a state. A service that is up keeps plain ink. */
export const toned = (state: WidgetRef, piece: () => WidgetNode, calm: (node: WidgetNode) => WidgetNode = node => level(node, 'secondary')) =>
  inks.map(([of, ink]) => when(ink === 'warn' || ink === 'bad' ? paint(piece(), ink) : calm(piece()), is(state, of)))
export const stateDot = (ink: string, said: string, across = 8) => modify(scene([across, across], [circle([across / 2, across / 2], across / 2, ink)], { equivalent: said }), frame({ width: across, height: across }))
export const dot = (state: WidgetRef, across = 8) => inks.map(([of, ink, said]) => when(stateDot(ink, said, across), is(state, of)))

export const allUp = (size: number) => paint(words('All up', size, 'medium'), 'good')
/** "17 of 18 up" */
export const count = (from: { up: WidgetRef; total: WidgetRef }, size: number) =>
  baseline(4, number(from.up, size, 'medium'), quiet('of', size), number(from.total, size, 'regular', 'secondary'), quiet('up', size))
export const summary = (from: { up: WidgetRef; total: WidgetRef }, calm: WidgetPredicate, trouble: WidgetPredicate, size = 13) =>
  [when(allUp(size), calm), when(count(from, size), trouble)]

/** A list that slowly scrolls by itself when it is longer than its tile. */
export const scrolling = (source: WidgetRef, options: { limit: number; air: number; empty: string; noun: { one: string; other: string }; pin?: string; row: (item: Item) => WidgetNode }) => fitList(source, {
  limit: options.limit, overflow: 'scroll', key: item => item.id!, empty: level(words(options.empty, 13), 'tertiary'), remainder: more(options.noun.one, options.noun.other),
  ...(options.pin ? { pin: (item: Item) => [is(item[options.pin!]!, true)] } : {}),
  row: item => modify(options.row(item), padding({ horizontal: 0, vertical: options.air })),
})

/** A list's last checks. One dashed line draws every bar, and runs of trouble go over it on the same dashes. */
export function checkRuns(item: Item, width: number, height: number) {
  const pitch = (width + 2) / listChecks
  const dashes = { cap: 'butt' as const, dash: [pitch - 2, 2] }
  const at = (run: string) => mul({ ref: `$item.checks.${run}` } as WidgetRef, pitch)
  const bar = (from: ReturnType<typeof at>, to: ReturnType<typeof at> | number, ink: string) => stroke(from, height / 2, to, height / 2, height, ink, dashes)
  return modify(scene([width, height], [
    bar(at('from'), width, 'good'),
    ...([['w', 'warn'], ['d', 'bad'], ['m', 'idle']] as const).flatMap(([kind, ink]) => Array.from({ length: runKinds[kind] }, (_, n) => bar(at(`${kind}${n}a`), at(`${kind}${n}b`), ink))),
  ], { equivalent: 'Last checks' }), frame({ width, height }))
}

/** One service's last checks across the tile. */
export function checkBars(check: (slot: number) => WidgetRef, height: number) {
  const pitch = div(add(sceneSize.width, 2), serviceChecks)
  return modify(scene('fill', Array.from({ length: serviceChecks }, (_, slot) => ([[0, 'none'], [1, 'good'], [2, 'warn'], [3, 'bad'], [4, 'idle']] as const).map(([of, ink]) =>
    group([rect(mul(pitch, slot), 0, sub(pitch, 2), height, ink, 1.5)], { opacity: select(compare('eq', check(slot), of), 1, 0) }))).flat(), { equivalent: 'Last checks' }), frame({ width: 'fill', height }))
}

/** One bar for each service, those in trouble first. */
export function serviceBars(of: { down: WidgetRef; slow: WidgetRef; all: WidgetRef }, height: number) {
  const pitch = div(add(sceneSize.width, 2), max(of.all, 1))
  const shown = (slot: number, from: Parameters<typeof add>[0], to: Parameters<typeof add>[0]) => mul(select(compare('gte', slot, from), 1, 0), select(compare('lt', slot, to), 1, 0))
  const trouble = add(of.down, of.slow)
  return modify(scene('fill', Array.from({ length: bars }, (_, slot) => ([['bad', 0, of.down], ['warn', of.down, trouble], ['good', trouble, of.all]] as const).map(([ink, from, to]) =>
    group([rect(mul(pitch, slot), 0, sub(pitch, 2), height, ink, 1.5)], { opacity: shown(slot, from, to) }))).flat(), { equivalent: 'Services' }), frame({ width: 'fill', height }))
}

/** "2 more services": the line for the rows that don't fit. Haku can't always tell how many. */
export const more = (one: string, other: string) => ({ text: words, count }: Readonly<Record<'text' | 'count', WidgetRef>>) => {
  const line = (noun?: string) => text(noun ? joined(' ', words, noun) : words, 'label', { size: 11, leading: 'tight', numerals: 'proportional' })
  return stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 0 },
    when(line(one), { field: count, equals: 1 }), when(line(other), { field: count, above: 1 }), when(line(), { field: count, present: false }))
}
