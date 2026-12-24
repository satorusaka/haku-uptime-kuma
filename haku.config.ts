import { defineExtension } from 'haku-sdk/extension'
import { incidents, overview, service } from './src/capabilities.ts'
import headline from './src/headline.ts'
import heartbeats from './src/heartbeats.ts'
import incidentsWidget from './src/incidents.ts'
import serviceWidget from './src/service.ts'

export default defineExtension({
  id: 'satorusaka.kuma',
  title: 'Uptime Kuma',
  description: 'Which of your services are up, how they have been doing and what went wrong, from your own Uptime Kuma.',
  icon: 'monitor_heart',
  repository: 'satorusaka/haku-uptime-kuma',
  version: '1.0.0',
  haku: '0.2.0',
  widgets: [heartbeats, headline, serviceWidget, incidentsWidget],
  capabilities: [overview, service, incidents],
  settings: [
    { key: 'address', label: 'Uptime Kuma address', type: 'address' },
    { key: 'username', label: 'User name (version 2)', required: false },
    { key: 'password', label: 'Password (version 2)', secret: true, required: false },
    { key: 'apiKey', label: 'API key (version 3)', secret: true, required: false },
  ],
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 60,
    live: 'used',
    local: [{ setting: 'address', protocols: ['http', 'https', 'ws', 'wss'], purpose: 'Reads your services from Uptime Kuma' }],
    sendTo: { password: ['local:address'], apiKey: ['local:address'] },
    history: [{ kind: 'sample', windows: ['6h', '24h', '7d'], resolutions: ['raw', 'hour'], maxItems: 400 }],
  },
})
