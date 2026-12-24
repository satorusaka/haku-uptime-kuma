import { input, layoutPriority, modify, paint, preview, stack, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { incidentRows } from './capabilities.ts'
import { ago, apart, column, is, palette, quiet, row, scrolling, stateDot, summary, wide, words } from './parts.ts'
import type { Item } from './parts.ts'
import { calm, clock } from './samples.ts'

const kuma = input('kuma', 'satorusaka.kuma.incidents.v1')
const f = (field: string) => kuma.field(field)
const head = apart(6, quiet('Incidents', 13, 'medium'), ...summary({ up: f('up'), total: f('total') }, { field: f('down'), equals: 0 }, { field: f('down'), above: 0 }))

const small = { level: 'tertiary', typography: { size: 11 } } as const
const line = (item: Item): WidgetNode => {
  const [ongoing, over] = [is(item.ongoing!, true), is(item.ongoing!, false)]
  return row(9, when(stateDot('bad', 'Down'), ongoing), when(stateDot('good', 'Up again'), over),
    wide(stack({ axis: 'vertical', align: 'start', gap: 0 }, words(item.name!, 13, 'medium'), quiet(item.reason!, 11))),
    modify(stack({ axis: 'vertical', align: 'end', gap: 0 },
      when(paint(ago(item.at!, 12, 'medium', 'primary'), 'bad'), ongoing), when(words(item.lasted!, 12, 'medium'), over),
      when(value(item.at!, { format: 'relativeTime', ...small }), is(item.recent!, true)), when(value(item.at!, { format: 'day', ...small }), is(item.recent!, false))), layoutPriority(1)))
}
const list = (air: number) => scrolling(f('items'), { limit: incidentRows, air, empty: 'No incidents', noun: { one: 'incident', other: 'incidents' }, row: line })

const base = widget('satorusaka.kuma.incidents', '1.0.0', 'Incidents', [kuma], {
  '4x2': column(6, head, list(3)),
  '4x3..4x4': column(8, head, list(6)),
}, {}, palette)
export default preview(base, { reports: { kuma: calm.incidents }, ...clock })
