import type { SessionListItem } from '../../../shared/ipc-contracts'

/** Recency buckets of the session list, in the order they are shown. */
export const SESSION_BUCKETS = ['pinned', 'today', 'yesterday', 'week', 'older'] as const

export type SessionBucket = (typeof SESSION_BUCKETS)[number]

export interface SessionGroup {
  bucket: SessionBucket
  sessions: SessionListItem[]
}

const DAY_MS = 86_400_000

/**
 * Split sessions into recency buckets, keeping the order they came in (callers
 * pass them newest first). Pinned sessions form their own bucket on top, so a
 * pin never drops a session into an older group.
 *
 * `now` is the local time the buckets are relative to: midnight today starts
 * "today", the day before starts "yesterday", and seven days back starts the
 * "previous 7 days" bucket.
 */
export function groupSessionsByRecency(
  sessions: readonly SessionListItem[],
  pinned: Readonly<Record<string, unknown>>,
  now: number
): SessionGroup[] {
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const today = startOfToday.getTime()
  const yesterday = today - DAY_MS
  const week = today - 7 * DAY_MS

  const buckets = Object.fromEntries(SESSION_BUCKETS.map((bucket) => [bucket, [] as SessionListItem[]])) as Record<SessionBucket, SessionListItem[]>
  for (const session of sessions) {
    const bucket: SessionBucket = session.sessionId in pinned
      ? 'pinned'
      : session.lastModified >= today
        ? 'today'
        : session.lastModified >= yesterday
          ? 'yesterday'
          : session.lastModified >= week
            ? 'week'
            : 'older'
    buckets[bucket].push(session)
  }
  return SESSION_BUCKETS
    .map((bucket) => ({ bucket, sessions: buckets[bucket] }))
    .filter((group) => group.sessions.length > 0)
}

/** Whether a session's name, first message, or project contains the query. */
export function sessionMatchesQuery(session: SessionListItem, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [session.name, session.preview, session.projectName, session.projectPath]
    .some((value) => value?.toLowerCase().includes(needle) === true)
}
