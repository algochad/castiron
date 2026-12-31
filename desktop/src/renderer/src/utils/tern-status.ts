import type { Translate } from '../../../shared/i18n'
import type { PiProcessStatus } from '../../../shared/ipc-contracts'
import type { TernStatus } from '../../../shared/tern'

/**
 * The embedded Tern client runs the agent now, so its state stands in for the
 * engine process the status surfaces used to read: ready is running, a failed
 * or missing client is an error, and an unavailable one reads as stopped.
 */
export function ternAgentStatus(status: TernStatus): PiProcessStatus {
  switch (status.state) {
    case 'ready':
      return 'running'
    case 'starting':
      return 'starting'
    case 'missing':
    case 'failed':
      return 'error'
    case 'unavailable':
      return 'stopped'
  }
}

/** The footer line for Tern's state; ready reads as the agent being up. */
export function ternStatusLabel(status: TernStatus, agent: string, t: Translate): string {
  switch (status.state) {
    case 'ready':
      return t('statusBar.ternReady', { agent })
    case 'starting':
      return t('statusBar.piStarting', { agent })
    case 'missing':
      return t('statusBar.ternMissing')
    case 'failed':
      return t('statusBar.piError', { agent })
    case 'unavailable':
      return t('statusBar.ternUnavailable')
  }
}
