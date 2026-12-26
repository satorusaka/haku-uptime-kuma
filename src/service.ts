import { bleed, chart, fit, input, itemsTime, modify, plot, preview, stack, verticalFade, when, widget } from 'haku-sdk/widgets'
import { ago, apart, baseline, checkBars, dot, is, lines, milliseconds, not, palette, quiet, row, spread, toned, words } from './parts.ts'
import { calm, clock } from './samples.ts'

const service = input('service', 'satorusaka.kuma.service.v1')
const f = (field: string) => service.field(field)
const [up, away] = [is(f('state'), 'up'), not(f('state'), 'up')]
const bars = (height: number) => checkBars(slot => f(`checks.b${slot}`), height)
const title = (size: number) => row(7, ...dot(f('state'), 8), words(f('name'), size, 'medium'))
const since = (size: number) => when(quietAgo(size), { field: f('since'), present: true })
const quietAgo = (size: number) => ago(f('since'), size)
const says = (size: number) => toned(f('state'), () => words(f('words'), size, 'medium'))
const share = (label: string, field: string) => row(4, quiet(label, 12), words(f(field), 12, 'medium'))

/** The last day's response times. The line breaks where the service didn't answer. */
const day = chart({ sources: { pings: f('pings') }, summary: 'extrema', scales: { x: itemsTime(), y: fit(undefined, { padding: 'auto' }) }, paints: { wash: verticalFade('good', { light: .25, dark: .3 }, 0) } } as never,
  plot.area('pings', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break', curve: 'monotone' } as never), plot.line('pings', 'at', 'value', { paint: 'good', gaps: 'break', curve: 'monotone', endDot: true } as never))

const base = widget('satorusaka.kuma.service', '1.0.1', 'One service', [service], {
  '2x1': spread(4, apart(6, title(13), since(11)), bars(20)),
  '2x2': spread(4, title(13), when(milliseconds(f('ping'), 34), up), when(baseline(6, ...says(22), since(12)), away), modify(day, bleed('horizontal'), bleed('bottom'))),
  '4x2': spread(6, apart(8, title(14), row(12, share('24 h', 'day'), share('30 days', 'month'))),
    stack({ axis: 'horizontal', align: 'end', gap: 14, fill: true }, lines(2, when(milliseconds(f('ping'), 34), up), when(baseline(6, ...says(18), since(13)), away), when(quiet(f('reason'), 12), not(f('reason'), ''))), day), bars(12)),
}, {}, palette)
export default preview(base, { reports: { service: calm.service }, ...clock })
