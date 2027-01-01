import { defineExtension } from 'haku-sdk/extension'
import { incidents, overview, service } from './src/capabilities.ts'
import { complications } from './src/complications.ts'
import headline from './src/headline.ts'
import heartbeats from './src/heartbeats.ts'
import incidentsWidget from './src/incidents.ts'
import serviceWidget from './src/service.ts'

export default defineExtension({
  id: 'satorusaka.kuma',
  title: 'Uptime Kuma',
  description: 'Which of your services are up, how they have been doing and what went wrong, from your own Uptime Kuma.',
  icon: 'monitor_heart',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku-uptime-kuma',
  version: '1.3.0',
  haku: '0.4.0',
  widgets: [heartbeats, headline, serviceWidget, incidentsWidget],
  complications,
  capabilities: [overview, service, incidents],
  settings: [
    { key: 'address', label: 'Uptime Kuma address', type: 'address' },
    { key: 'version', label: 'Version', type: 'choice', options: [{ value: '2', label: 'Version 2' }, { value: '3', label: 'Version 3 (beta)' }] },
    { key: 'username', label: 'User name', visibleWhen: { key: 'version', equals: '2' } },
    { key: 'password', label: 'Password', secret: true, visibleWhen: { key: 'version', equals: '2' } },
    { key: 'key', label: 'API key', help: 'Turn on API and MCP in Uptime Kuma’s General settings, then add a key.', secret: true, visibleWhen: { key: 'version', equals: '3' } },
  ],
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 60,
    live: 'used',
    local: [{ setting: 'address', protocols: ['http', 'https', 'ws', 'wss'], purpose: 'Reads your services from Uptime Kuma' }],
    sendTo: { password: ['local:address'], key: ['local:address'] },
    history: [{ kind: 'sample', windows: ['6h', '24h', '7d'], resolutions: ['raw', 'hour'], maxItems: 400 }],
  },
})
