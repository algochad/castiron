import type { SessionListItem } from '../shared/ipc-contracts'

/**
 * Collapses OMP continuation clones in the session list.
 *
 * When another live omp process holds a session file, OMP copies the
 * conversation into a sibling whose header names the old session id in
 * `continuationOf` and keeps writing there (`session-manager.ts`,
 * "open-elsewhere"). Every copy in that chain is the same conversation — the
 * user saw one session — so the list shows one row per chain: the copy with
 * the newest activity. Ties keep the earlier row, so a just-moved-to clone
 * takes the stale original's place. Forks never set `continuationOf` and are
 * left alone.
 *
 * Only links between entries present in `entries` can be followed; a clone
 * whose ancestor is not in the listing stays as its own row.
 */
export function collapseSessionContinuations(entries: readonly SessionListItem[]): SessionListItem[] {
  const byHeaderId = new Map<string, SessionListItem>()
  for (const entry of entries) {
    if (entry.piSessionId) byHeaderId.set(entry.piSessionId, entry)
  }
  const parent = new Map<SessionListItem, SessionListItem>()
  const rootOf = (entry: SessionListItem): SessionListItem => {
    let root = entry
    for (let next = parent.get(root); next !== undefined && next !== root; next = parent.get(root)) root = next
    return root
  }
  for (const entry of entries) {
    const ancestor = entry.continuationOf ? byHeaderId.get(entry.continuationOf) : undefined
    if (!ancestor || ancestor === entry) continue
    const from = rootOf(entry)
    const to = rootOf(ancestor)
    if (from !== to) parent.set(from, to)
  }
  const newest = new Map<SessionListItem, SessionListItem>()
  for (const entry of entries) {
    const root = rootOf(entry)
    const kept = newest.get(root)
    if (!kept || entry.lastModified > kept.lastModified) newest.set(root, entry)
  }
  const keep = new Set(newest.values())
  return entries.filter((entry) => keep.has(entry))
}
