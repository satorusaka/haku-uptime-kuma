import { concat, defineComplication, iconWhen, input, setting, textSetting } from 'haku-sdk/widgets'
import { overview } from './capabilities.ts'
import { calm } from './samples.ts'

const kuma = input('kuma', overview.name)
const settings = { label: textSetting('Name', 'Uptime Kuma') }
const name = setting(settings, 'label')
const state = kuma.field('state')

const services = defineComplication({
  key: 'satorusaka.kuma.services-reading', release: '1.0.0', title: 'Services', shape: 'inline', inputs: [kuma], settings,
  content: {
    icon: iconWhen([{ field: state, equals: 'down' }], 'error', iconWhen([{ field: state, equals: 'slow' }], 'warning', 'monitor_heart')),
    text: kuma.field('short'), label: name, spoken: concat(name, ': ', kuma.field('short')), short: name,
  },
  preview: { settings: { label: 'Uptime Kuma' }, reports: { kuma: calm.overview } },
})

export const complications = [services]
