import { icon, input, paint, preview, repeatList, stack, value, when, widget } from 'haku-sdk/widgets'
import { ago, apart, baseline, count, dot, is, lines, not, number, palette, quiet, row, serviceBars, spread, words } from './parts.ts'
import { calm, clock } from './samples.ts'

const kuma = input('kuma', 'satorusaka.kuma.overview.v1')
const f = (field: string) => kuma.field(field)
const [fine, slow, down] = [is(f('state'), 'up'), is(f('state'), 'slow'), is(f('state'), 'down')]
const trouble = not(f('state'), 'up')
const totals = { up: f('up'), total: f('total') }
const bars = serviceBars({ down: f('bars.down'), slow: f('bars.slow'), all: f('bars.all') }, 10)
const known = { field: f('since'), present: true }

const mark = (size: number) => [
  when(paint(icon('check_circle', 'Up', size, true), 'good'), fine), when(paint(icon('warning', 'Retrying', size, true), 'warn'), slow), when(paint(icon('error', 'Down', size, true), 'bad'), down),
]
const detail = [
  when(row(4, number(f('total'), 13, 'regular', 'secondary'), quiet('services ·', 13), quiet(f('month'), 13), quiet('this month', 13)), fine),
  when(row(4, quiet(f('reason'), 13), when(row(4, quiet('· since', 13), value(f('since'), { format: 'time', level: 'secondary', typography: { size: 13 } })), known)), trouble),
]
const centred = (axis: 'horizontal' | 'vertical', justify: 'center' | 'start', gap: number, ...nodes: Parameters<typeof lines>[1][]) => stack({ axis, align: 'center', justify, gap, fill: true }, ...nodes)

const base = widget('satorusaka.kuma.headline', '1.0.1', 'Services headline', [kuma], {
  '1x1': centred('vertical', 'center', 0, ...mark(30)),
  '2x1': centred('horizontal', 'start', 9, ...mark(26), lines(0, words(f('short'), 14, 'medium'), count(totals, 11))),
  '2x2': spread(4, row(0, ...mark(34)), lines(5, words(f('words'), 16, 'medium', 2),
    when(count(totals, 12), fine), when(bars, fine),
    when(repeatList(f('services'), { limit: 2, gap: 2, item: item => when(row(6, ...dot(item.state!, 7), baseline(6, quiet(item.name!, 11), when(ago(item.since!, 11), { field: item.since!, present: true }))), is(item.pinSmall!, true)) }), trouble))),
  '4x2': spread(4, apart(6, quiet('Services', 13, 'medium'), when(count(totals, 13), trouble)), row(12, ...mark(40), lines(0, words(f('words'), 19, 'medium'), ...detail)), bars),
}, {}, palette)
export default preview(base, { reports: { kuma: calm.overview }, ...clock })
