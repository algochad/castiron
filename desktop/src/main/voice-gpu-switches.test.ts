import assert from 'node:assert/strict'
import { test } from 'node:test'
import { writeFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { applyTernGpuSwitches, applyVoiceGpuSwitches, readVoiceDeviceSync } from './voice-gpu-switches'
import { makeTempDir } from '../shared/temp-dir.test-helper'

async function settingsFile(content: string): Promise<string> {
  const dir = makeTempDir('pi-voice-switches-')
  const path = join(dir, 'settings.json')
  await writeFile(path, content)
  return path
}

function recordingCommandLine(): { switches: string[]; appendSwitch(name: string, value?: string): void } {
  const switches: string[] = []
  return {
    switches,
    appendSwitch(name, value) {
      switches.push(value === undefined ? name : `${name}=${value}`)
    },
  }
}

test('readVoiceDeviceSync reads a saved device', async () => {
  assert.equal(readVoiceDeviceSync(await settingsFile('{"voiceDevice":"cpu"}')), 'cpu')
})

test('readVoiceDeviceSync falls back to auto for a missing file, bad JSON or an unknown value', async () => {
  assert.equal(readVoiceDeviceSync(join(tmpdir(), 'no-such-dir', 'settings.json')), 'auto')
  assert.equal(readVoiceDeviceSync(await settingsFile('{not json')), 'auto')
  assert.equal(readVoiceDeviceSync(await settingsFile('{"voiceDevice":"npu"}')), 'auto')
})

test('Linux with auto gets the WebGPU and Vulkan switches', () => {
  const commandLine = recordingCommandLine()
  applyVoiceGpuSwitches(commandLine, 'linux', 'auto')
  assert.deepEqual(commandLine.switches, ['enable-unsafe-webgpu', 'enable-features=Vulkan'])
})

test('Linux with cpu gets no switches from voice', () => {
  const commandLine = recordingCommandLine()
  applyVoiceGpuSwitches(commandLine, 'linux', 'cpu')
  assert.deepEqual(commandLine.switches, [])
})

test('Tern turns WebGPU on for every Linux run, whatever the voice device is', () => {
  const commandLine = recordingCommandLine()
  applyTernGpuSwitches(commandLine, 'linux')
  assert.deepEqual(commandLine.switches, ['enable-unsafe-webgpu', 'enable-features=Vulkan'])
})

test('Windows and macOS get no switches', () => {
  const commandLine = recordingCommandLine()
  applyTernGpuSwitches(commandLine, 'win32')
  applyTernGpuSwitches(commandLine, 'darwin')
  applyVoiceGpuSwitches(commandLine, 'win32', 'gpu')
  assert.deepEqual(commandLine.switches, [])
})
