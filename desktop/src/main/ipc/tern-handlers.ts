import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/ipc-contracts'
import { assertTrustedSender, isString } from './validation'
import type { IpcContext } from './context'

export function registerTernHandlers(ctx: IpcContext): void {
  const { workspaceManager, ternService, broadcast } = ctx
  ternService.subscribe((status) => broadcast(IPC_CHANNELS.EVENT_TERN_STATUS, status))

  function workspace(id: unknown): { name: string; path: string } {
    if (!isString(id)) throw new Error('workspaceId must be a string')
    const project = workspaceManager.getWorkspaces().find((item) => item.id === id)
    if (!project) throw new Error('Unknown terminal workspace')
    return project
  }

  ipcMain.handle(IPC_CHANNELS.TERN_STATUS, (event) => {
    assertTrustedSender(event)
    return ternService.status()
  })

  ipcMain.handle(IPC_CHANNELS.TERN_RESTART, (event) => {
    assertTrustedSender(event)
    return ternService.restart()
  })

  ipcMain.handle(IPC_CHANNELS.TERN_SHOW_WORKSPACE, async (event, id: unknown) => {
    assertTrustedSender(event)
    const project = workspace(id)
    await ternService.showWorkspace(project.name, project.path)
  })

  ipcMain.handle(IPC_CHANNELS.TERN_SHOW_WORKSPACE_AGENT, async (event, id: unknown, sessionPath: unknown) => {
    assertTrustedSender(event)
    const project = workspace(id)
    const path = isString(sessionPath) && sessionPath.length > 0 ? sessionPath : undefined
    await ternService.showWorkspaceAgent(project.name, project.path, path)
  })

  ipcMain.handle(IPC_CHANNELS.TERN_NEW_AGENT_TAB, async (event, id: unknown) => {
    assertTrustedSender(event)
    const project = workspace(id)
    await ternService.newAgentTab(project.name, project.path)
  })

  ipcMain.handle(IPC_CHANNELS.TERN_NEW_TERMINAL_TAB, async (event, id: unknown) => {
    assertTrustedSender(event)
    const project = workspace(id)
    await ternService.newTerminalTab(project.name, project.path)
  })

  ipcMain.handle(IPC_CHANNELS.TERN_CAPTURE, async (event, id: unknown, onScreen: unknown) => {
    assertTrustedSender(event)
    const project = workspace(id)
    return ternService.capture(project.name, project.path, onScreen === true)
  })
}
