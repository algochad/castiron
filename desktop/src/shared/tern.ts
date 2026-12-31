/**
 * Tern (https://stencil.so/tern) is the terminal CastIron Desktop embeds. Its
 * daemon keeps the panes alive between windows; `tern web serve` serves a web
 * client that draws them, which the renderer shows in a <webview>.
 */

/**
 * The <webview> partition of the Tern web client. In memory only (no `persist:`
 * prefix), so the token in its address ends with the app. Main hardens it in
 * main/tern-guest.ts.
 */
export const TERN_PARTITION = 'tern'

/** What the renderer needs to know about Tern. */
export type TernStatus =
  | { state: 'starting' }
  | { state: 'ready'; url: string }
  /** The `tern` command is not installed. */
  | { state: 'missing' }
  | { state: 'failed'; message: string }
  /** No terminal in this session: an SSH workspace's client cannot reach the host's Tern. */
  | { state: 'unavailable' }
