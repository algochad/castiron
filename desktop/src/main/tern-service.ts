import { spawn, type ChildProcess } from 'node:child_process'
import { accessSync, constants, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join, sep } from 'node:path'
import type { TernStatus } from '../shared/tern'
import { appLog } from './app-log'

const LOG_SCOPE = 'tern'
/** How long a `tern` command may take before it is killed. */
const COMMAND_TIMEOUT_MS = 15_000
/** How long `tern web serve` may take to print the address it listens on. */
const SERVE_START_TIMEOUT_MS = 20_000
/** Lines of a pane's output an attachment keeps. */
export const TERN_CAPTURE_LINES = 150
/** The most output a capture reads; older output is dropped. */
const CAPTURE_MAX_BYTES = 4 * 1024 * 1024
/** The most of a failed command's error text kept for the message. */
const ERROR_TEXT_LIMIT = 400

export interface TernCommandResult {
  code: number
  stdout: string
  stderr: string
}

/** The `tern web serve` process main owns for as long as the app runs. */
export interface TernServeProcess {
  /** Every complete line the process writes to stdout. */
  onLine(listener: (line: string) => void): void
  /** The process ended; `stderr` is the tail of what it wrote there. */
  onExit(listener: (code: number | null, stderr: string) => void): void
  kill(): void
}

/** Everything the service needs from the machine, so its rules test without Tern. */
export interface TernHost {
  findBinary(): string | null
  startServe(binary: string): TernServeProcess
  run(binary: string, args: readonly string[], maxBytes?: number): Promise<TernCommandResult>
  /** The agent command new CastIron tabs run; defaults to the installed CastIron CLI. */
  agentCommand?(): string
}

/** One block (pane) of a tab, as `tern inspect --json` reports it. */
export interface TernBlock {
  id: number
  cwd: string
  /** The exit status once the pane's program ended; null while it runs. */
  exited: number | null
}

export interface TernTab {
  name: string
  blocks: TernBlock[]
}

export interface TernSession {
  id: number
  name: string
  tabs: TernTab[]
}

export interface TernState {
  sessions: TernSession[]
}

/** One block of a Tern tab, with what the CastIron center view needs to find an agent tab. */
export interface TernAgentBlock {
  id: number
  cwd: string
  exited: number | null
  title: string
  command: string | null
  ompSessionFile: string | null
}

export interface TernAgentSession {
  id: number
  name: string
  blocks: TernAgentBlock[]
}

/** Raw `tern inspect --json` fields the agent-tab lookup reads. */
interface TernAgentInspectJson {
  sessions?: {
    id?: number
    name?: string
    tabs?: {
      blocks?: {
        id?: number
        cwd?: string
        exited?: number | null
        title?: string
        command?: string | null
        omp_session_file?: string | null
      }[]
    }[]
  }[]
}

/** The sessions and their blocks as `tern inspect --json` reports them, for agent-tab lookup. */
export function parseTernAgentState(stdout: string): TernAgentSession[] {
  const parsed = JSON.parse(stdout) as TernAgentInspectJson | null
  const sessions: TernAgentSession[] = []
  for (const session of parsed?.sessions ?? []) {
    if (typeof session.id !== 'number' || !Number.isSafeInteger(session.id)) continue
    const blocks: TernAgentBlock[] = []
    for (const tab of session.tabs ?? []) {
      for (const block of tab.blocks ?? []) {
        if (typeof block.id !== 'number' || !Number.isSafeInteger(block.id)) continue
        blocks.push({
          id: block.id,
          cwd: typeof block.cwd === 'string' ? block.cwd : '',
          exited: typeof block.exited === 'number' ? block.exited : null,
          title: typeof block.title === 'string' ? block.title : '',
          command: typeof block.command === 'string' ? block.command : null,
          ompSessionFile: typeof block.omp_session_file === 'string' ? block.omp_session_file : null,
        })
      }
    }
    sessions.push({ id: session.id, name: typeof session.name === 'string' ? session.name : '', blocks })
  }
  return sessions
}

/** Whether `block` runs CastIron/omp as an agent tab (native omp or a launched command). */
export function isAgentBlock(block: Pick<TernAgentBlock, 'title' | 'command' | 'ompSessionFile'>): boolean {
  const command = block.command?.trim() ?? ''
  if (/(^|[/\\])(castiron|omp)(\s|$)/.test(command)) return true
  if (block.ompSessionFile !== null) return true
  return /\bomp\b|castiron/i.test(block.title)
}

/**
 * The live agent block of the workspace's session for `path`, optionally one
 * resuming `sessionPath`. Matching prefers the session file an omp block
 * reported; a resumed tab also carries the path in its command line.
 */
export function findWorkspaceAgentBlock(
  sessions: readonly TernAgentSession[],
  name: string,
  path: string,
  sessionPath?: string,
): number | null {
  const session = sessions.find((candidate) => candidate.name === name)
  if (!session) return null
  for (const block of session.blocks) {
    if (block.exited !== null || !isAgentBlock(block)) continue
    if (!isWithin(block.cwd, path)) continue
    if (sessionPath !== undefined) {
      const matchesSession = block.ompSessionFile === sessionPath || (block.command?.includes(sessionPath) ?? false)
      if (!matchesSession) continue
    }
    return block.id
  }
  return null
}

/** Tern is not usable: not installed, or its web server failed. */
export class TernUnavailableError extends Error {
  constructor(readonly status: TernStatus) {
    super(status.state === 'missing' ? 'Tern is not installed' : status.state === 'failed' ? status.message : 'Tern is not ready')
    this.name = 'TernUnavailableError'
  }
}

/**
 * The client address `tern web serve` prints as its first stdout line
 * (`{"listening":"127.0.0.1:PORT","url":"http://127.0.0.1:PORT/?token=…"}`),
 * or null for any other line. Only a loopback address the line itself names is
 * accepted, so nothing but this machine's own Tern is ever loaded.
 */
export function parseServeAddress(line: string): string | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const { listening, url } = parsed as { listening?: unknown; url?: unknown }
  if (typeof listening !== 'string' || typeof url !== 'string') return null
  let address: URL
  try {
    address = new URL(url)
  } catch {
    return null
  }
  if (address.protocol !== 'http:' || address.hostname !== '127.0.0.1' || address.port === '') return null
  return listening === `${address.hostname}:${address.port}` ? address.href : null
}

/** The last `maxLines` lines of `text`, without the blank lines below the prompt. */
export function tailLines(text: string, maxLines: number): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let end = lines.length
  while (end > 0 && lines[end - 1].trim() === '') end -= 1
  return lines.slice(Math.max(0, end - maxLines), end).join('\n').trimEnd()
}

/** What `tern inspect --json` prints, as far as it is read here. */
interface TernInspectJson {
  sessions?: {
    id?: number
    name?: string
    tabs?: { blocks?: { id?: number; cwd?: string; exited?: number | null }[] }[]
  }[]
}

/** The sessions, tabs and panes `tern inspect --json` reports. */
export function parseTernState(stdout: string): TernState {
  const parsed = JSON.parse(stdout) as TernInspectJson | null
  const sessions: TernSession[] = []
  for (const session of parsed?.sessions ?? []) {
    if (typeof session.id !== 'number' || !Number.isSafeInteger(session.id)) continue
    const tabs: TernTab[] = []
    for (const tab of session.tabs ?? []) {
      const blocks: TernBlock[] = []
      for (const block of tab.blocks ?? []) {
        if (typeof block.id !== 'number' || !Number.isSafeInteger(block.id)) continue
        blocks.push({
          id: block.id,
          cwd: typeof block.cwd === 'string' ? block.cwd : '',
          exited: typeof block.exited === 'number' ? block.exited : null,
        })
      }
      tabs.push({ name: '', blocks })
    }
    sessions.push({ id: session.id, name: typeof session.name === 'string' ? session.name : '', tabs })
  }
  return { sessions }
}

/** The block `tern new tab --json` created. */
export function parseNewTabBlock(stdout: string): number {
  const parsed: unknown = JSON.parse(stdout)
  const block = typeof parsed === 'object' && parsed !== null ? (parsed as { block?: unknown }).block : undefined
  if (typeof block !== 'number' || !Number.isSafeInteger(block)) throw new Error('Tern did not report the new tab')
  return block
}

function isWithin(cwd: string, root: string): boolean {
  return cwd === root || cwd.startsWith(root.endsWith(sep) ? root : root + sep)
}

/** The workspace's Tern session: the one named `name`. */
export function findWorkspaceSession(state: TernState, name: string): TernSession | null {
  return state.sessions.find((session) => session.name === name) ?? null
}

/**
 * The live pane of the workspace's session that runs in `path`, or null. A
 * session is matched by its name and its pane by where it runs, never by a
 * remembered id: ids repeat after the daemon restarts, and the pane behind one
 * is then a stranger's.
 */
export function findWorkspaceBlock(state: TernState, name: string, path: string): number | null {
  const session = findWorkspaceSession(state, name)
  if (!session) return null
  for (const tab of session.tabs) {
    const block = tab.blocks.find((candidate) => candidate.exited === null && isWithin(candidate.cwd, path))
    if (block) return block.id
  }
  return null
}

function errorText(result: TernCommandResult): string {
  const text = result.stderr.trim() || result.stdout.trim()
  return text.length > ERROR_TEXT_LIMIT ? `${text.slice(0, ERROR_TEXT_LIMIT)}…` : text
}

/**
 * Tern for the app: one `tern web serve` the renderer embeds, and the pane of
 * every workspace inside the daemon that server exposes.
 */
export class TernService {
  private current: TernStatus = { state: 'missing' }
  private binary: string | null = null
  private readonly agentCommand: () => string
  private serve: TernServeProcess | null = null
  private started = false
  private stopped = false
  private daemonStarted = false
  private startTimer: NodeJS.Timeout | null = null
  private readonly listeners = new Set<(status: TernStatus) => void>()
  private waiters: { resolve: (url: string) => void; reject: (error: Error) => void }[] = []
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly host: TernHost) {
    this.agentCommand = host.agentCommand ?? (() => resolveAgentCommand())
  }

  /** Tern's state. The first call starts it. */
  status(): TernStatus {
    if (!this.started && !this.stopped) this.start()
    return this.current
  }

  /** Look for Tern again after it was missing or its server failed. */
  restart(): TernStatus {
    this.stopped = false
    this.started = false
    this.daemonStarted = false
    return this.start()
  }

  subscribe(listener: (status: TernStatus) => void): void {
    this.listeners.add(listener)
  }

  /** End the web server. The daemon and its panes keep running. */
  stop(): void {
    this.stopped = true
    this.clearStartTimer()
    this.serve?.kill()
    this.serve = null
    this.settle()
  }

  /** Whether a `tern` command exists, without starting anything. */
  isInstalled(): boolean {
    return this.host.findBinary() !== null
  }

  /**
   * Show the workspace in the embedded client: its Tern session, named after
   * the workspace, with a shell in `path`. The session is created on first
   * use, so a pane keeps its scrollback and programs across app restarts.
   */
  async showWorkspace(name: string, path: string): Promise<void> {
    await this.whenReady()
    await this.enqueue(async () => {
      await this.ensureDaemon()
      const state = parseTernState((await this.command(['inspect', '--json'])).stdout)
      const existing = findWorkspaceBlock(state, name, path)
      if (existing !== null) {
        await this.focus(existing)
        return
      }
      const session = findWorkspaceSession(state, name)
      let block: number
      if (session) {
        // The session is there but its shell is gone: a fresh tab in it.
        block = parseNewTabBlock((await this.command(['new', 'tab', String(session.id), '--no-agent', '--cwd', path, '--json'])).stdout)
        await this.command(['rename', String(block), name])
      } else {
        block = parseNewTabBlock((await this.command(['new', 'session', name, '--cwd', path, '--json'])).stdout)
      }
      await this.focus(block)
    })
  }

  /**
   * Show the workspace's CastIron agent tab in the embedded client: its Tern
   * session (named after the workspace) with a CastIron agent block in `path`.
   * An existing live agent block is focused; `sessionPath` opens that session
   * with `--resume` (or focuses the tab already showing it). One agent per
   * workspace session is kept unless `newAgentTab` asks for another.
   */
  async showWorkspaceAgent(name: string, path: string, sessionPath?: string): Promise<void> {
    await this.whenReady()
    await this.enqueue(async () => {
      await this.ensureDaemon()
      const state = parseTernAgentState((await this.command(['inspect', '--json'])).stdout)
      const existing = findWorkspaceAgentBlock(state, name, path, sessionPath)
      if (existing !== null) {
        await this.focus(existing)
        return
      }
      const args = sessionPath === undefined ? [] : ['--resume', sessionPath]
      const block = await this.openAgentTab(state, name, path, args)
      await this.focus(block)
    })
  }

  /** Open another CastIron agent session tab in the workspace's Tern session. */
  async newAgentTab(name: string, path: string): Promise<void> {
    await this.whenReady()
    await this.enqueue(async () => {
      await this.ensureDaemon()
      const state = parseTernAgentState((await this.command(['inspect', '--json'])).stdout)
      const block = await this.openAgentTab(state, name, path, [])
      await this.focus(block)
    })
  }

  /** Open a terminal tab in the workspace's Tern session. */
  async newTerminalTab(name: string, path: string): Promise<void> {
    await this.whenReady()
    await this.enqueue(async () => {
      await this.ensureDaemon()
      const session = await this.workspaceSession(name, path)
      const result = await this.command(['new', 'tab', String(session.id), '--no-agent', '--cwd', path, '--json'])
      await this.focus(parseNewTabBlock(result.stdout))
    })
  }

  /** Create an agent tab in the workspace's Tern session, creating the session when needed. */
  private async openAgentTab(
    state: readonly TernAgentSession[],
    name: string,
    path: string,
    args: readonly string[],
  ): Promise<number> {
    const session = state.find((candidate) => candidate.name === name)
    const launch = ['--cwd', path, '--json', '--', this.agentCommand(), ...args]
    if (session) {
      const result = await this.command(['new', 'tab', String(session.id), ...launch])
      return parseNewTabBlock(result.stdout)
    }
    const result = await this.command(['new', 'session', name, ...launch])
    return parseNewTabBlock(result.stdout)
  }

  /** The workspace's Tern session, created with a shell in `path` when it has none. */
  private async workspaceSession(name: string, path: string): Promise<{ id: number }> {
    const state = parseTernState((await this.command(['inspect', '--json'])).stdout)
    const existing = findWorkspaceSession(state, name)
    if (existing) return existing
    const result = await this.command(['new', 'session', name, '--cwd', path, '--json'])
    const parsed = JSON.parse(result.stdout) as { session?: unknown }
    if (typeof parsed.session !== 'number' || !Number.isSafeInteger(parsed.session)) {
      throw new Error('Tern did not report the new session')
    }
    return { id: parsed.session }
  }

  /**
   * The recent output of the pane on screen in the embedded client, or of the
   * workspace's own pane when the panel is hidden. Empty when there is none to
   * attach: no pane, Tern not ready, or a pane that is not a terminal.
   */
  async capture(name: string, path: string, onScreen: boolean): Promise<string> {
    try {
      await this.whenReady()
      const block = await this.enqueue(async () => {
        await this.ensureDaemon()
        if (!onScreen) {
          const state = parseTernState((await this.command(['inspect', '--json'])).stdout)
          return findWorkspaceBlock(state, name, path)
        }
        return '@focused'
      })
      if (block === null) return ''
      const args = ['capture', String(block), '--scrollback', '--surfaces']
      return tailLines((await this.command(args, CAPTURE_MAX_BYTES)).stdout, TERN_CAPTURE_LINES)
    } catch (error) {
      appLog.warn(LOG_SCOPE, 'Could not read the Tern pane', error)
      return ''
    }
  }

  /**
   * Open `executable` with `args` in a new tab of the session named
   * `sessionName`, created for it when there is none. The tab closes when the
   * editor exits.
   */
  async openTerminalEditor(sessionName: string, dir: string, executable: string, args: readonly string[]): Promise<void> {
    await this.whenReady()
    await this.enqueue(async () => {
      await this.ensureDaemon()
      const state = parseTernState((await this.command(['inspect', '--json'])).stdout)
      const session = findWorkspaceSession(state, sessionName)
      const launch = ['--cwd', dir, '--json', '--', executable, ...args]
      const result = session
        ? await this.command(['new', 'tab', String(session.id), ...launch])
        : await this.command(['new', 'session', sessionName, ...launch])
      await this.focus(parseNewTabBlock(result.stdout))
    })
  }

  /** Show a pane in the embedded client; without a client it is a no-op that still succeeds. */
  private async focus(block: number): Promise<void> {
    await this.command(['focus', String(block)])
  }

  private start(): TernStatus {
    if (this.serve) return this.current
    this.started = true
    this.binary = this.host.findBinary()
    if (this.binary === null) {
      this.set({ state: 'missing' })
      return this.current
    }
    const serve = this.host.startServe(this.binary)
    this.serve = serve
    let ready = false
    this.set({ state: 'starting' })
    serve.onLine((line) => {
      const url = parseServeAddress(line)
      if (!url || ready || this.serve !== serve) return
      ready = true
      this.clearStartTimer()
      this.set({ state: 'ready', url })
    })
    serve.onExit((code, stderr) => {
      if (this.serve !== serve) return
      this.serve = null
      this.clearStartTimer()
      if (this.stopped) return
      const detail = stderr.trim()
      this.set({
        state: 'failed',
        message: ready
          ? 'Tern’s web server stopped'
          : `Tern’s web server exited${code === null ? '' : ` with code ${code}`}${detail ? `: ${detail.slice(-ERROR_TEXT_LIMIT)}` : ''}`,
      })
    })
    this.startTimer = setTimeout(() => {
      if (this.serve !== serve || ready) return
      appLog.warn(LOG_SCOPE, 'Tern’s web server did not report an address')
      serve.kill()
    }, SERVE_START_TIMEOUT_MS)
    return this.current
  }

  private set(status: TernStatus): void {
    this.current = status
    if (status.state !== 'starting') this.settle()
    for (const listener of this.listeners) listener(status)
  }

  /** Resolve or reject everything waiting for a ready Tern. */
  private settle(): void {
    const waiters = this.waiters
    this.waiters = []
    for (const waiter of waiters) {
      if (this.current.state === 'ready') waiter.resolve(this.current.url)
      else waiter.reject(new TernUnavailableError(this.current))
    }
  }

  private clearStartTimer(): void {
    if (this.startTimer === null) return
    clearTimeout(this.startTimer)
    this.startTimer = null
  }

  private whenReady(): Promise<string> {
    const current = this.status()
    if (current.state === 'ready') return Promise.resolve(current.url)
    if (current.state !== 'starting') return Promise.reject(new TernUnavailableError(current))
    const { promise, resolve, reject } = Promise.withResolvers<string>()
    this.waiters.push({ resolve, reject })
    return promise
  }

  /**
   * Tern's commands talk to its session daemon, which only a window or a
   * client starts. `--login` starts it in the background unless it runs.
   */
  private async ensureDaemon(): Promise<void> {
    if (this.daemonStarted) return
    await this.command(['daemon', '--login'])
    this.daemonStarted = true
  }

  /** One daemon command at a time, so two panels cannot race a tab into existence twice. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.catch(() => {})
    return run
  }

  private async command(args: readonly string[], maxBytes?: number): Promise<TernCommandResult> {
    const binary = this.binary
    if (binary === null) throw new TernUnavailableError({ state: 'missing' })
    const result = await this.host.run(binary, args, maxBytes)
    if (result.code !== 0) throw new Error(`tern ${args[0]} failed: ${errorText(result)}`)
    return result
  }
}

function isExecutable(path: string): boolean {
  try {
    accessSync(path, process.platform === 'win32' ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** The CastIron CLI an agent tab runs: the fork binary first, then omp, then pi. */
export function resolveAgentCommand(env: NodeJS.ProcessEnv = process.env): string {
  const names: string[] = []
  const dirs = [...(env.PATH ?? '').split(delimiter).filter(Boolean), join(homedir(), '.local', 'bin')]
  for (const name of ['castiron', 'omp', 'pi']) {
    for (const dir of dirs) {
      const candidate = join(dir, name)
      if (isExecutable(candidate)) return candidate
    }
    names.push(name)
  }
  return names[0]
}

/** The `tern` command on PATH, or in ~/.local/bin where its Linux installer links it. */
export function findTernBinary(env: NodeJS.ProcessEnv = process.env): string | null {
  const name = process.platform === 'win32' ? 'tern.exe' : 'tern'
  const dirs = [...(env.PATH ?? '').split(delimiter).filter(Boolean), join(homedir(), '.local', 'bin')]
  for (const dir of dirs) {
    const candidate = join(dir, name)
    if (isExecutable(candidate)) return candidate
  }
  return null
}

/**
 * The patched web client (castiron's Tern fork) installed beside the CLI, when
 * it is there: `tern web serve --assets` serves it, with the theme bundle its
 * Omarchy sync writes beside it. Without it Tern serves its stock client.
 */
export function resolveTernWebAssets(home = homedir()): string | null {
  const dir = join(home, '.local', 'share', 'castiron', 'tern-web')
  return existsSync(join(dir, 'index.html')) ? dir : null
}

/** The arguments `tern web serve` starts with. */
export function ternServeArgs(assets: string | null = resolveTernWebAssets()): string[] {
  return ['web', 'serve', '--listen', '127.0.0.1:0', ...(assets ? ['--assets', assets] : [])]
}

function startServe(binary: string, env: NodeJS.ProcessEnv): TernServeProcess {
  const child = spawn(binary, ternServeArgs(), {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env,
  })
  return {
    onLine: (listener) => {
      let pending = ''
      child.stdout?.setEncoding('utf8')
      child.stdout?.on('data', (chunk: string) => {
        pending += chunk
        const lines = pending.split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) listener(line)
      })
    },
    onExit: (listener) => {
      let stderr = ''
      child.stderr?.setEncoding('utf8')
      child.stderr?.on('data', (chunk: string) => {
        stderr = `${stderr}${chunk}`.slice(-ERROR_TEXT_LIMIT * 4)
      })
      child.once('close', (code) => listener(code, stderr))
    },
    kill: () => {
      child.kill()
    },
  }
}

function runTern(binary: string, args: readonly string[], env: NodeJS.ProcessEnv, maxBytes = 1024 * 1024): Promise<TernCommandResult> {
  const { promise, resolve, reject } = Promise.withResolvers<TernCommandResult>()
  let child: ChildProcess
  try {
    child = spawn(binary, [...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env })
  } catch (error) {
    reject(error instanceof Error ? error : new Error(String(error)))
    return promise
  }
  let stdout = ''
  let stderr = ''
  // Only the tail is kept: a capture wants the recent output, and a command's answer is far smaller than the cap.
  const append = (current: string, chunk: string): string => {
    const next = current + chunk
    return next.length > maxBytes ? next.slice(next.length - maxBytes) : next
  }
  child.stdout?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    stdout = append(stdout, chunk)
  })
  child.stderr?.setEncoding('utf8')
  child.stderr?.on('data', (chunk: string) => {
    stderr = append(stderr, chunk)
  })
  const timer = setTimeout(() => child.kill(), COMMAND_TIMEOUT_MS)
  child.once('error', (error) => {
    clearTimeout(timer)
    reject(error)
  })
  child.once('close', (code) => {
    clearTimeout(timer)
    resolve({ code: code ?? 1, stdout, stderr })
  })
  return promise
}

/** For a process that must not start Tern: the SSH helper, whose client cannot reach its loopback address. */
export const NO_TERN_HOST: TernHost = {
  findBinary: () => null,
  startServe: () => {
    throw new Error('Tern cannot start in this process')
  },
  run: async () => ({ code: 1, stdout: '', stderr: 'Tern is not available in this process' }),
}

/** Tern as this machine has it. */
export function createTernHost(env: NodeJS.ProcessEnv = process.env): TernHost {
  return {
    findBinary: () => findTernBinary(env),
    startServe: (binary) => startServe(binary, env),
    run: (binary, args, maxBytes) => runTern(binary, args, env, maxBytes),
  }
}
