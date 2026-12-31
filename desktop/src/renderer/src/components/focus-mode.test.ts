import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runChromiumProbe } from './chromium-probe.test-helper'

test('the workspace chrome can be hidden and restored from the top bar or keyboard', async (t) => {
  const run = await runChromiumProbe(new URL('./focus-mode.test-fixture.tsx', import.meta.url), 'FocusModeProbe')
  assert.equal(run.error, undefined, `${run.error?.message}\n${run.stderr}`)
  assert.equal(run.results.length, 3, run.stderr)
  for (const scenario of run.results) {
    await t.test(scenario.name, () => assert.equal(scenario.error, undefined))
  }
  assert.equal(run.status, 0, run.stderr)
})
