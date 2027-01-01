import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// `haku verify` checks that the release matches the source and that Haku accepts it. These are the promises to the Owner.
const { widgets, complications, connection, runtime } = JSON.parse(await readFile(new URL('../haku-extension.json', import.meta.url), 'utf8'))

test('the release has four widgets, and asks for everything it needs when it is added', () => {
  assert.deepEqual(widgets.map(({ path }: { path: string }) => path).sort(), ['headline', 'heartbeats', 'incidents', 'service'].map(name => `release/satorusaka.kuma.${name}.widget.json`))
  // Studio asks only for required settings when an integration is added, and only for those of the chosen version.
  type Setting = { key: string; secret?: boolean; required?: boolean; visibleWhen?: { key: string; equals: string } }
  assert.deepEqual(connection.settings.map(({ key, secret = false, required = true, visibleWhen }: Setting) => [key, secret, required, visibleWhen?.equals]),
    [['address', false, true, undefined], ['version', false, true, undefined], ['username', false, true, '2'], ['password', true, true, '2'], ['key', true, true, '3']])
})

test('the module reaches only Uptime Kuma, which alone gets the secrets, and changes nothing', () => {
  assert.deepEqual(runtime.network ?? [], [])
  assert.deepEqual(runtime.local.map(({ setting }: { setting: string }) => setting), ['address'])
  assert.deepEqual(runtime.sendTo, { password: ['local:address'], key: ['local:address'] })
  assert.ok(!runtime.actions)
})

test('the release has one reading for full pages', () => {
  assert.deepEqual(complications.map(({ path }: { path: string }) => path).sort(), ['services'].map(name => `release/satorusaka.kuma.${name}-reading.complication.json`))
})
