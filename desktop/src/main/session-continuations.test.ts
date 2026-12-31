import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SessionListItem } from '../shared/ipc-contracts'
import { collapseSessionContinuations } from './session-continuations'

function row(sessionId: string, headerId: string | undefined, mtime: number, continuationOf: string | null = null): SessionListItem {
  return {
    path: `/sessions/p/${sessionId}.jsonl`,
    name: 'REL: Publish CastIron CLI and desktop releases',
    preview: null,
    sessionId,
    piSessionId: headerId,
    continuationOf,
    lastModified: mtime,
    messageCount: 1,
    projectPath: '/p',
    projectName: 'p',
  }
}

test('a continuation chain lists as one row: the copy with the newest activity', () => {
  // The original is still being written; the clones are stale copies OMP made
  // when another live process held the file.
  const original = row('t1_a', 'a', 500)
  const clones = [row('t2_b', 'b', 300, 'a'), row('t3_c', 'c', 400, 'b')]
  const other = row('t0_z', 'z', 100)
  assert.deepEqual(
    collapseSessionContinuations([other, original, ...clones]).map((entry) => entry.sessionId),
    ['t0_z', 't1_a'],
  )
})

test('when the conversation moved on in the clone, the newest clone replaces the original', () => {
  const original = row('t1_a', 'a', 100)
  const clone = row('t2_b', 'b', 300, 'a')
  assert.deepEqual(
    collapseSessionContinuations([clone, original]).map((entry) => entry.sessionId),
    ['t2_b'],
  )
})

test('forks (no continuationOf) and unrelated sessions are untouched', () => {
  // A fork gets its own header id and no continuationOf, so it stays listed.
  const original = row('t1_a', 'a', 100)
  const fork = row('t2_f', 'f', 50, null)
  const unrelated = row('t3_u', 'u', 80)
  assert.deepEqual(
    collapseSessionContinuations([original, fork, unrelated]).map((entry) => entry.sessionId),
    ['t1_a', 't2_f', 't3_u'],
  )
})

test('a clone whose ancestor is not listed stays as its own row, and ties keep the first row', () => {
  const orphan = row('t2_b', 'b', 300, 'missing')
  const first = row('t4_c', 'c', 200)
  const tie = row('t5_d', 'd', 200, 'c')
  assert.deepEqual(
    collapseSessionContinuations([orphan, first, tie]).map((entry) => entry.sessionId),
    ['t2_b', 't4_c'],
  )
})
