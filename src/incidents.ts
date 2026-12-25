import { fitList, input, layoutPriority, level, modify, padding, paint, preview, stack, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { incidentRows } from './capabilities.ts'
import { ago, apart, column, is, palette, quiet, row, stateDot, summary, wide, words } from './parts.ts'
import type { Item } from './parts.ts'
import { calm, clock } from './samples.ts'

const kuma = input('kuma', 'satorusaka.kuma.incidents.v1')
const f = (field: string) => kuma.field(field)
const head = apart(6, quiet('Incidents', 13, 'medium'), ...summary({ up: f('up'), total: f('total') }, { field: f('down'), equals: 0 }, { field: f('down'), above: 0 }))

const small = { level: 'tertiary', typography: { size: 11 } } as const
const line = (item: Item): WidgetNode => {
  const [ongoing, over] = [is(item.ongoing!, true), is(item.ongoing!, false)]
  return row(6, when(stateDot('bad', 'Down'), ongoing), when(stateDot('good', 'Up again'), over),
    wide(stack({ axis: 'vertical', align: 'start', gap: 0 }, words(item.name!, 13, 'medium'), quiet(item.reason!, 11))),
    modify(stack({ axis: 'vertical', align: 'end', gap: 0 },
      when(paint(ago(item.at!, 12, 'medium', 'primary'), 'bad'), ongoing), when(words(item.lasted!, 12, 'medium'), over),
      when(value(item.at!, { format: 'relativeTime', ...small }), is(item.recent!, true)), when(value(item.at!, { format: 'day', ...small }), is(item.recent!, false))), layoutPriority(1)))
}
/** The newest that fit whole. */
const list = (air: number) => fitList(f('items'), {
  limit: incidentRows, key: item => item.id!, remainder: false, empty: level(words('No incidents', 13), 'tertiary'),
  row: item => modify(line(item), padding({ horizontal: 0, vertical: air })),
})

const base = widget('satorusaka.kuma.incidents', '1.0.1', 'Incidents', [kuma], {
  '4x2': column(6, head, list(0.5)),
  '4x3..4x4': column(8, head, list(2.5)),
}, {}, palette)
export default preview(base, { reports: { kuma: calm.incidents }, ...clock })
