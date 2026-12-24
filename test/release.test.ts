import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// `haku verify` checks that the release matches the source and that Haku accepts it. These are the promises to the Owner.
const { widgets, connection, runtime } = JSON.parse(await readFile(new URL('../haku-extension.json', import.meta.url), 'utf8'))

test('the release has four widgets, and asks for an address and either sign-in', () => {
  assert.deepEqual(widgets.map(({ path }: { path: string }) => path).sort(), ['headline', 'heartbeats', 'incidents', 'service'].map(name => `release/satorusaka.kuma.${name}.widget.json`))
  assert.deepEqual(connection.settings.map(({ key, secret = false, required = true }: { key: string; secret?: boolean; required?: boolean }) => [key, secret, required]),
    [['address', false, true], ['username', false, false], ['password', true, false], ['apiKey', true, false]])
})

test('the module reaches only Uptime Kuma, which alone gets the secrets, and changes nothing', () => {
  assert.deepEqual(runtime.network ?? [], [])
  assert.deepEqual(runtime.local.map(({ setting }: { setting: string }) => setting), ['address'])
  assert.deepEqual(runtime.sendTo, { password: ['local:address'], apiKey: ['local:address'] })
  assert.ok(!runtime.actions)
})
