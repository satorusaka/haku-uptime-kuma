import { input, preview, stack, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { rows } from './capabilities.ts'
import { apart, cell, checkRuns, column, count, is, not, palette, allUp, quiet, row, scrolling, summary, toned, wide, words } from './parts.ts'
import type { Item } from './parts.ts'
import { calm, clock } from './samples.ts'

const kuma = input('kuma', 'satorusaka.kuma.overview.v1')
const f = (field: string) => kuma.field(field)
const [fine, trouble] = [is(f('state'), 'up'), not(f('state'), 'up')]
const totals = { up: f('up'), total: f('total') }

const list = (air: number, pin: string, one: (item: Item) => WidgetNode) => scrolling(f('services'), { limit: rows, air, pin, empty: 'No services', noun: { one: 'service', other: 'services' }, row: one })
const line = (item: Item) => row(10, wide(words(item.name!, 13)), checkRuns(item, 118, 14), cell(44, ...toned(item.state!, () => words(item.day!, 12))))
const small = (item: Item) => stack({ axis: 'vertical', align: 'stretch', gap: 2 }, ...toned(item.state!, () => words(item.name!, 11)), checkRuns(item, 120, 8))
const head = apart(6, quiet('Services', 13, 'medium'), ...summary(totals, fine, trouble))

const base = widget('satorusaka.kuma.heartbeats', '1.1.0', 'Heartbeats', [kuma], {
  '2x2..2x8': column(6, when(allUp(14), fine), when(row(0, count(totals, 14)), trouble), list(2.5, 'pinSmall', small)),
  '4x2': column(6, head, list(3, 'pinWide', line)),
  '4x3..4x8': column(8, head, list(4, 'pinLarge', line)),
}, {}, palette)
export default preview(base, { reports: { kuma: calm.overview }, ...clock })
