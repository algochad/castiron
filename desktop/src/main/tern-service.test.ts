import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeTempDir } from '../shared/temp-dir.test-helper'
import {
  findWorkspaceAgentBlock,
  findWorkspaceBlock,
  findWorkspaceSession,
  isAgentBlock,
  parseNewTabBlock,
  parseServeAddress,
  parseTernAgentState,
  parseTernState,
  resolveTernWebAssets,
  tailLines,
  ternServeArgs,
  TernService,
  TernUnavailableError,
  type TernCommandResult,
  type TernHost,
  type TernServeProcess,
} from './tern-service'

const ADDRESS = JSON.stringify({ listening: '127.0.0.1:8377', url: 'http://127.0.0.1:8377/?token=secret' })
const READY_URL = 'http://127.0.0.1:8377/?token=secret'

class FakeServe implements TernServeProcess {
  private readonly lineListeners: ((line: string) => void)[] = []
  private readonly exitListeners: ((code: number | null, stderr: string) => void)[] = []
  killed = false

  onLine(listener: (line: string) => void): void {
    this.lineListeners.push(listener)
  }

  onExit(listener: (code: number | null, stderr: string) => void): void {
    this.exitListeners.push(listener)
  }

  kill(): void {
    this.killed = true
    this.exit(0)
  }

  line(line: string): void {
    for (const listener of this.lineListeners) listener(line)
  }

  exit(code: number | null, stderr = ''): void {
    for (const listener of this.exitListeners) listener(code, stderr)
  }
}

function ok(stdout = ''): TernCommandResult {
  return { code: 0, stdout, stderr: '' }
}

function fakeHost(options: { binary?: string | null; agentCommand?: string; answer?: (args: readonly string[]) => TernCommandResult } = {}) {
  const calls: string[][] = []
  const serves: FakeServe[] = []
  const host: TernHost = {
    findBinary: () => (options.binary === undefined ? '/usr/bin/tern' : options.binary),
    startServe: () => {
      const serve = new FakeServe()
      serves.push(serve)
      return serve
    },
    run: async (_binary, args) => {
      calls.push([...args])
      return options.answer?.(args) ?? ok()
    },
    agentCommand: () => options.agentCommand ?? '/usr/local/bin/castiron',
  }
  return { host, calls, serves }
}

/** A service whose server has printed its address. */
function readyService(answer?: (args: readonly string[]) => TernCommandResult) {
  const fake = fakeHost({ answer })
  const service = new TernService(fake.host)
  assert.deepEqual(service.status(), { state: 'starting' })
  fake.serves[0].line(ADDRESS)
  assert.deepEqual(service.status(), { state: 'ready', url: READY_URL })
  return { ...fake, service }
}

const INSPECT = JSON.stringify({
  sessions: [
    { id: 4, name: 'Default', tabs: [{ blocks: [{ id: 5, cwd: '/home/user', exited: null }] }] },
    {
      id: 6,
      name: 'demo',
      tabs: [
        {
          blocks: [
            { id: 8, cwd: '/w/demo/src', exited: null },
            { id: 9, cwd: '/w/demo', exited: 0 },
          ],
        },
      ],
    },
    { id: 9, name: 'empty', tabs: [{ blocks: [{ id: 10, cwd: '/w/empty', exited: 0 }] }] },
    { id: 7, name: 'other', tabs: [{ blocks: [{ id: 11, cwd: '/w/other', exited: null }] }] },
  ],
})

test('the first status call starts the server, which is ready once it prints its loopback address', () => {
  const { service, serves } = readyService()
  assert.equal(serves.length, 1)
  service.stop()
  assert.equal(serves[0].killed, true)
})

test('a missing binary is reported, and looking again finds it', () => {
  const { host, serves } = fakeHost({ binary: null })
  const service = new TernService(host)
  assert.equal(service.isInstalled(), false)
  assert.deepEqual(service.status(), { state: 'missing' })
  assert.equal(serves.length, 0)
})

test('a server that exits before its address fails, and a restart starts another', () => {
  const { host, serves } = fakeHost()
  const service = new TernService(host)
  const seen: string[] = []
  service.subscribe((status) => seen.push(status.state))
  service.status()
  serves[0].exit(3, 'address in use\n')
  assert.deepEqual(service.status(), { state: 'failed', message: 'Tern’s web server exited with code 3: address in use' })
  assert.deepEqual(seen, ['starting', 'failed'])
  service.restart()
  assert.equal(serves.length, 2)
  serves[1].line(ADDRESS)
  assert.deepEqual(service.status(), { state: 'ready', url: READY_URL })
  service.stop()
})

test('a server that stops after it was ready is reported as failed', () => {
  const { service, serves } = readyService()
  serves[0].exit(0)
  assert.deepEqual(service.status(), { state: 'failed', message: 'Tern’s web server stopped' })
})

test('nothing starts after stop', () => {
  const { host, serves } = fakeHost()
  const service = new TernService(host)
  service.stop()
  assert.deepEqual(service.status(), { state: 'missing' })
  assert.equal(serves.length, 0)
})

test('parseServeAddress takes only the loopback address the line names', () => {
  assert.equal(parseServeAddress(ADDRESS), READY_URL)
  assert.equal(parseServeAddress('tern web serve: open http://127.0.0.1:8377/'), null)
  assert.equal(parseServeAddress(JSON.stringify({ listening: '127.0.0.1:8377', url: 'https://127.0.0.1:8377/' })), null)
  assert.equal(parseServeAddress(JSON.stringify({ listening: '127.0.0.1:8377', url: 'http://10.0.0.5:8377/' })), null)
  assert.equal(parseServeAddress(JSON.stringify({ listening: '127.0.0.1:8377', url: 'http://localhost:8377/' })), null)
  assert.equal(parseServeAddress(JSON.stringify({ listening: '127.0.0.1:9999', url: 'http://127.0.0.1:8377/' })), null)
  assert.equal(parseServeAddress('null'), null)
})

test('tailLines keeps the last lines and drops the blank rows below the prompt', () => {
  assert.equal(tailLines('a\nb\n\n\n', 5), 'a\nb')
  assert.equal(tailLines('1\n2\n3\n4', 2), '3\n4')
  assert.equal(tailLines('\n \n', 5), '')
  assert.equal(tailLines('a\r\nb\r\n', 5), 'a\nb')
  assert.equal(tailLines('x', 0), '')
})

test('parseTernState reads every session and its live panes, and parseNewTabBlock the created block', () => {
  const state = parseTernState(INSPECT)
  assert.deepEqual(state.sessions.map((session) => [session.id, session.name]), [[4, 'Default'], [6, 'demo'], [9, 'empty'], [7, 'other']])
  assert.deepEqual(state.sessions[1].tabs[0].blocks, [
    { id: 8, cwd: '/w/demo/src', exited: null },
    { id: 9, cwd: '/w/demo', exited: 0 },
  ])
  assert.deepEqual(parseTernState('{"sessions":[]}'), { sessions: [] })
  assert.equal(parseNewTabBlock('{"session":4,"tab":17179869185,"block":17179869186}'), 17179869186)
  assert.throws(() => parseNewTabBlock('{}'), /did not report/)
})

test('the workspace session is found by name, and its pane by where it runs', () => {
  const state = parseTernState(INSPECT)
  assert.equal(findWorkspaceSession(state, 'demo')?.id, 6)
  assert.equal(findWorkspaceSession(state, 'gone'), null)
  assert.equal(findWorkspaceBlock(state, 'demo', '/w/demo'), 8)
  assert.equal(findWorkspaceBlock(state, 'demo', '/w/demo/src'), 8)
  assert.equal(findWorkspaceBlock(state, 'demo', '/w/other'), null)
  assert.equal(findWorkspaceBlock(state, 'other', '/w/demo'), null)
  assert.equal(findWorkspaceBlock(state, 'empty', '/w/empty'), null)
  assert.equal(findWorkspaceBlock(state, 'gone', '/w/demo'), null)
})

test('showWorkspace shows the workspace pane that already exists', async () => {
  const { service, calls } = readyService((args) => (args[0] === 'inspect' ? ok(INSPECT) : ok()))
  await service.showWorkspace('demo', '/w/demo')
  assert.deepEqual(calls, [['daemon', '--login'], ['inspect', '--json'], ['focus', '8']])
  service.stop()
})

test('showWorkspace opens a session named after a new workspace, with a shell in its folder', async () => {
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok(INSPECT)
    if (args[0] === 'new') return ok('{"session":12,"tab":13,"block":14}')
    return ok()
  })
  await service.showWorkspace('fresh', '/w/fresh')
  assert.deepEqual(calls, [
    ['daemon', '--login'],
    ['inspect', '--json'],
    ['new', 'session', 'fresh', '--cwd', '/w/fresh', '--json'],
    ['focus', '14'],
  ])
  service.stop()
})

test('showWorkspace gives a workspace whose shell exited a fresh tab in its session', async () => {
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok(INSPECT)
    if (args[0] === 'new') return ok('{"session":9,"tab":15,"block":16}')
    return ok()
  })
  await service.showWorkspace('empty', '/w/empty')
  assert.deepEqual(calls, [
    ['daemon', '--login'],
    ['inspect', '--json'],
    ['new', 'tab', '9', '--no-agent', '--cwd', '/w/empty', '--json'],
    ['rename', '16', 'empty'],
    ['focus', '16'],
  ])
  service.stop()
})

test('two workspaces shown at once run their commands one after the other', async () => {
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok(INSPECT)
    if (args[0] === 'new') return ok('{"block":21}')
    return ok()
  })
  await Promise.all([service.showWorkspace('one', '/w/one'), service.showWorkspace('two', '/w/two')])
  assert.deepEqual(calls.map((args) => args[0]), ['daemon', 'inspect', 'new', 'focus', 'inspect', 'new', 'focus'])
  service.stop()
})

test('the daemon is started once', async () => {
  const { service, calls } = readyService((args) => (args[0] === 'inspect' ? ok(INSPECT) : ok()))
  await service.showWorkspace('demo', '/w/demo')
  await service.showWorkspace('demo', '/w/demo')
  assert.deepEqual(calls.filter((args) => args[0] === 'daemon'), [['daemon', '--login']])
  service.stop()
})

test('showWorkspace refuses when Tern is missing', async () => {
  const { host } = fakeHost({ binary: null })
  const service = new TernService(host)
  await assert.rejects(service.showWorkspace('demo', '/w/demo'), (error: unknown) => {
    assert.ok(error instanceof TernUnavailableError)
    assert.deepEqual(error.status, { state: 'missing' })
    return true
  })
})

test('an agent block is found by its command, title or omp session file, never by exit', () => {
  const agentInspect = JSON.stringify({
    sessions: [{
      id: 6,
      name: 'demo',
      tabs: [
        { blocks: [
          { id: 8, cwd: '/w/demo', exited: null, title: 'bash', command: null, omp_session_file: null },
          { id: 9, cwd: '/w/demo', exited: null, title: 'CastIron omp', command: '/usr/local/bin/castiron', omp_session_file: null },
          { id: 10, cwd: '/w/demo', exited: 0, title: 'omp', command: 'omp', omp_session_file: null },
          { id: 11, cwd: '/w/demo', exited: null, title: 'Resume', command: 'omp --resume /s/old.json', omp_session_file: null },
        ] },
      ],
    }],
  })
  const sessions = parseTernAgentState(agentInspect)
  assert.equal(sessions[0].blocks.length, 4)
  assert.equal(isAgentBlock(sessions[0].blocks[0]), false)
  assert.equal(isAgentBlock(sessions[0].blocks[1]), true)
  assert.equal(findWorkspaceAgentBlock(sessions, 'demo', '/w/demo'), 9)
  assert.equal(findWorkspaceAgentBlock(sessions, 'demo', '/w/other'), null)
  assert.equal(findWorkspaceAgentBlock(sessions, 'demo', '/w/demo', '/s/old.json'), 11)
  assert.equal(findWorkspaceAgentBlock(sessions, 'demo', '/w/demo', '/s/missing.json'), null)
  assert.equal(findWorkspaceAgentBlock(sessions, 'gone', '/w/demo'), null)
})

test('showWorkspaceAgent opens a CastIron agent tab in a new workspace session', async () => {
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok('{"sessions":[]}')
    if (args[0] === 'new') return ok('{"session":3,"tab":4,"block":5}')
    return ok()
  })
  await service.showWorkspaceAgent('fresh', '/w/fresh')
  assert.deepEqual(calls, [
    ['daemon', '--login'],
    ['inspect', '--json'],
    ['new', 'session', 'fresh', '--cwd', '/w/fresh', '--json', '--', '/usr/local/bin/castiron'],
    ['focus', '5'],
  ])
  service.stop()
})

test('showWorkspaceAgent focuses an existing agent tab and resumes a session path in a new tab', async () => {
  const agentInspect = JSON.stringify({
    sessions: [{
      id: 6,
      name: 'demo',
      tabs: [{ blocks: [{ id: 9, cwd: '/w/demo', exited: null, title: 'CastIron omp', command: '/usr/local/bin/castiron', omp_session_file: null }] }],
    }],
  })
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok(agentInspect)
    if (args[0] === 'new') return ok('{"block":12}')
    return ok()
  })
  await service.showWorkspaceAgent('demo', '/w/demo')
  assert.deepEqual(calls.slice(-1), [['focus', '9']])
  calls.length = 0
  await service.showWorkspaceAgent('demo', '/w/demo', '/s/abc.json')
  assert.deepEqual(calls, [
    ['inspect', '--json'],
    ['new', 'tab', '6', '--cwd', '/w/demo', '--json', '--', '/usr/local/bin/castiron', '--resume', '/s/abc.json'],
    ['focus', '12'],
  ])
  service.stop()
})

test('newAgentTab always opens another tab and newTerminalTab opens a shell tab', async () => {
  const agentInspect = JSON.stringify({
    sessions: [{ id: 6, name: 'demo', tabs: [{ blocks: [{ id: 9, cwd: '/w/demo', exited: null, title: 'CastIron omp', command: 'castiron', omp_session_file: null }] }] }],
  })
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok(agentInspect)
    if (args[0] === 'new') return ok('{"block":15}')
    return ok()
  })
  await service.newAgentTab('demo', '/w/demo')
  await service.newTerminalTab('demo', '/w/demo')
  assert.deepEqual(calls, [
    ['daemon', '--login'],
    ['inspect', '--json'],
    ['new', 'tab', '6', '--cwd', '/w/demo', '--json', '--', '/usr/local/bin/castiron'],
    ['focus', '15'],
    ['inspect', '--json'],
    ['new', 'tab', '6', '--no-agent', '--cwd', '/w/demo', '--json'],
    ['focus', '15'],
  ])
  service.stop()
})

test('a failing command rejects with what Tern said', async () => {
  const { service } = readyService((args) => (args[0] === 'daemon' ? ok() : { code: 1, stdout: '', stderr: 'no session daemon\n' }))
  await assert.rejects(service.showWorkspace('demo', '/w/demo'), /tern inspect failed: no session daemon/)
  service.stop()
})

test('capture reads the pane on screen', async () => {
  const { service, calls } = readyService((args) => (args[0] === 'capture' ? ok('one\ntwo\n\n') : ok()))
  assert.equal(await service.capture('demo', '/w/demo', true), 'one\ntwo')
  assert.deepEqual(calls, [['daemon', '--login'], ['capture', '@focused', '--scrollback', '--surfaces']])
  service.stop()
})

test('capture reads the workspace pane while the panel is hidden', async () => {
  const { service, calls } = readyService((args) => (args[0] === 'inspect' ? ok(INSPECT) : ok('out')))
  assert.equal(await service.capture('demo', '/w/demo', false), 'out')
  assert.deepEqual(calls, [['daemon', '--login'], ['inspect', '--json'], ['capture', '8', '--scrollback', '--surfaces']])
  service.stop()
})

test('capture is empty when the workspace has no pane, when Tern fails, and when Tern is missing', async () => {
  const hidden = readyService((args) => (args[0] === 'inspect' ? ok(INSPECT) : ok('out')))
  assert.equal(await hidden.service.capture('gone', '/w/gone', false), '')
  assert.deepEqual(hidden.calls, [['daemon', '--login'], ['inspect', '--json']])
  hidden.service.stop()

  const failing = readyService(() => ({ code: 1, stdout: '', stderr: 'not a terminal' }))
  assert.equal(await failing.service.capture('demo', '/w/demo', true), '')
  failing.service.stop()

  const { host } = fakeHost({ binary: null })
  assert.equal(await new TernService(host).capture('demo', '/w/demo', true), '')
})

test('openTerminalEditor opens a tab in the workspace session, and shows it', async () => {
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok(INSPECT)
    if (args[0] === 'new') return ok('{"block":31}')
    return ok()
  })
  await service.openTerminalEditor('demo', '/w/demo', 'nvim', ['+7', '/w/demo/a.ts'])
  assert.deepEqual(calls, [
    ['daemon', '--login'],
    ['inspect', '--json'],
    ['new', 'tab', '6', '--cwd', '/w/demo', '--json', '--', 'nvim', '+7', '/w/demo/a.ts'],
    ['focus', '31'],
  ])
  service.stop()
})

test('openTerminalEditor starts the session when the workspace has none yet', async () => {
  const { service, calls } = readyService((args) => {
    if (args[0] === 'inspect') return ok(INSPECT)
    if (args[0] === 'new') return ok('{"block":32}')
    return ok()
  })
  await service.openTerminalEditor('notes', '/w/notes', 'vim', ['/w/notes/todo.txt'])
  assert.deepEqual(calls, [
    ['daemon', '--login'],
    ['inspect', '--json'],
    ['new', 'session', 'notes', '--cwd', '/w/notes', '--json', '--', 'vim', '/w/notes/todo.txt'],
    ['focus', '32'],
  ])
  service.stop()
})

test('the patched web client is served when it is installed, and the stock client otherwise', () => {
  const home = makeTempDir('pi-tern-assets-')
  assert.equal(resolveTernWebAssets(home), null)
  assert.deepEqual(ternServeArgs(null), ['web', 'serve', '--listen', '127.0.0.1:0'])
  const dir = join(home, '.local', 'share', 'castiron', 'tern-web')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), '<!doctype html>')
  assert.equal(resolveTernWebAssets(home), dir)
  assert.deepEqual(ternServeArgs(dir), ['web', 'serve', '--listen', '127.0.0.1:0', '--assets', dir])
})
