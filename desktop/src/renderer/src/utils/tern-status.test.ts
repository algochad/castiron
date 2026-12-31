import assert from 'node:assert/strict'
import { test } from 'node:test'
import { t } from '../../../shared/i18n'
import type { TernStatus } from '../../../shared/tern'
import { ternAgentStatus, ternStatusLabel } from './tern-status'

test('maps Tern states onto the agent lifecycle', () => {
  const cases: [TernStatus, string][] = [
    [{ state: 'ready', url: 'http://127.0.0.1:1/' }, 'running'],
    [{ state: 'starting' }, 'starting'],
    [{ state: 'missing' }, 'error'],
    [{ state: 'failed', message: 'port in use' }, 'error'],
    [{ state: 'unavailable' }, 'stopped'],
  ]
  for (const [status, expected] of cases) {
    assert.equal(ternAgentStatus(status), expected, status.state)
  }
})

test('labels each Tern state for the sidebar footer', () => {
  assert.equal(ternStatusLabel({ state: 'ready', url: 'http://127.0.0.1:1/' }, 'OMP', t), 'OMP ready')
  assert.equal(ternStatusLabel({ state: 'starting' }, 'OMP', t), 'OMP starting')
  assert.equal(ternStatusLabel({ state: 'missing' }, 'OMP', t), 'Tern not installed')
  assert.equal(ternStatusLabel({ state: 'failed', message: 'x' }, 'OMP', t), 'OMP error')
  assert.equal(ternStatusLabel({ state: 'unavailable' }, 'OMP', t), 'Tern unavailable')
})
