import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it, expect, vi } from 'vitest'

const mockHandle = vi.fn()
const mockShowOpenDialog = vi.fn()
const mockGetVersion = vi.fn(() => '0.1.5-pre.9')
const mockGetGPUInfo = vi.fn()
const mockGetPath = vi.fn(() => '/mock/user-data')
const mockSpawn = vi.fn()

function successfulChild() {
    const listeners = new Map<string, (code: number) => void>()
    const child = {
        stdout: { on: vi.fn() },
        stderr: { on: vi.fn() },
        on: vi.fn((event: string, callback: (code: number) => void) => listeners.set(event, callback)),
    }
    queueMicrotask(() => listeners.get('close')?.(0))
    return child
}

vi.mock('electron', () => ({
    ipcMain: { handle: mockHandle },
    dialog: { showOpenDialog: mockShowOpenDialog },
    app: { getVersion: mockGetVersion, getGPUInfo: mockGetGPUInfo, getPath: mockGetPath },
}))
vi.mock('child_process', () => ({ default: { spawn: mockSpawn }, spawn: mockSpawn }))
vi.mock('../backend', () => ({
    locatePython: () => '/mock/venv/bin/python3',
    locateBackend: () => '/mock/backend',
    startBackend: vi.fn(),
    logToFile: vi.fn(),
    getBackendSetupIssue: () => null,
}))

describe('ipc', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.useRealTimers()
    })
    it('registers select-folder and get-backend-port handlers', async () => {
        mockHandle.mockClear()
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const channels = mockHandle.mock.calls.map((c) => c[0])
        expect(channels).toContain('select-folder')
        expect(channels).toContain('get-backend-port')
        expect(channels).toContain('app:get-version')
        expect(channels).toContain('setup:save-folders')
    })

    it('returns the version reported by Electron', async () => {
        mockHandle.mockClear()
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const versionHandler = mockHandle.mock.calls.find((c) => c[0] === 'app:get-version')?.[1]
        expect(versionHandler?.({} as any)).toBe('0.1.5-pre.9')
    })

    it('get-backend-port handler returns the port passed in', async () => {
        mockHandle.mockClear()
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(9001)
        const portHandler = mockHandle.mock.calls.find((c) => c[0] === 'get-backend-port')?.[1]
        const result = await portHandler?.({} as any)
        expect(result).toBe(9001)
    })

    it('returns main-process hardware detection for the wizard without requiring renderer input', async () => {
        mockHandle.mockClear()
        mockGetGPUInfo.mockResolvedValue({ gpuDevice: [{ deviceString: 'Mock GPU' }] })
        const mockFetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ models: [{ name: 'llama3.2:3b' }] }),
        })
        vi.stubGlobal('fetch', mockFetch)
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const hardwareHandler = mockHandle.mock.calls.find(call => call[0] === 'setup:get-hardware')?.[1]
        expect(hardwareHandler).toBeDefined()

        const snapshot = await hardwareHandler?.({} as any)
        expect(snapshot).toEqual(expect.objectContaining({
            platform: expect.any(String),
            ramGb: expect.any(Number),
            gpu: 'Mock GPU',
            ollamaAvailable: true,
            ollamaModels: ['llama3.2:3b'],
        }))
        expect(mockGetGPUInfo).toHaveBeenCalledWith('complete')
        expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:11434/api/tags', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    })

    it('bounds the Ollama probe and continues when GPU detection is unavailable', async () => {
        mockHandle.mockClear()
        mockGetGPUInfo.mockRejectedValue(new Error('GPU details unavailable'))
        vi.useFakeTimers()
        const hangingFetch = vi.fn((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
            options.signal?.addEventListener('abort', () => reject(new Error('probe timed out')))
        }))
        vi.stubGlobal('fetch', hangingFetch)
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const hardwareHandler = mockHandle.mock.calls.find(call => call[0] === 'setup:get-hardware')?.[1]
        const pendingSnapshot = hardwareHandler?.({} as any)
        await vi.advanceTimersByTimeAsync(1300)
        const snapshot = await pendingSnapshot

        expect(snapshot).toEqual(expect.objectContaining({
            gpu: null,
            ollamaAvailable: false,
            ollamaModels: [],
        }))
        expect(hangingFetch).toHaveBeenCalledTimes(1)
    })

    it('checks a Gemini API key with one minimal request and classifies provider responses', async () => {
        mockHandle.mockClear()
        const mockFetch = vi.fn()
        vi.stubGlobal('fetch', mockFetch)
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const validateKey = mockHandle.mock.calls.find(call => call[0] === 'setup:validate-gemini-key')?.[1]
        expect(validateKey).toBeDefined()

        const cases = [
            [200, 'valid'],
            [402, 'payment_required'],
            [429, 'rate_limited'],
            [401, 'unauthorized'],
            [403, 'forbidden'],
            [500, 'request_failed'],
        ] as const
        for (const [httpStatus, expectedStatus] of cases) {
            mockFetch.mockResolvedValueOnce({ ok: httpStatus === 200, status: httpStatus })
            const result = await validateKey?.({} as any, { apiKey: 'key-with-an-arbitrary-format' })
            expect(result).toEqual({ status: expectedStatus })
        }

        expect(mockFetch).toHaveBeenCalledTimes(cases.length)
        const [requestUrl, requestOptions] = mockFetch.mock.calls[0]
        expect(requestUrl).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent')
        expect(requestOptions.headers).toEqual(expect.objectContaining({ 'x-goog-api-key': 'key-with-an-arbitrary-format' }))
        expect(requestUrl).not.toContain('key-with-an-arbitrary-format')
        expect(JSON.parse(requestOptions.body)).toEqual({
            contents: [{ parts: [{ text: 'Reply with OK.' }] }],
            generationConfig: { maxOutputTokens: 8 },
        })
        expect(JSON.stringify(await validateKey?.({} as any, { apiKey: 'a-private-key' }))).not.toContain('a-private-key')
    })

    it('rejects a blank Gemini key before making a network request', async () => {
        mockHandle.mockClear()
        const mockFetch = vi.fn()
        vi.stubGlobal('fetch', mockFetch)
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const validateKey = mockHandle.mock.calls.find(call => call[0] === 'setup:validate-gemini-key')?.[1]

        await expect(validateKey?.({} as any, { apiKey: '  ' })).rejects.toThrow(/required/i)
        expect(mockFetch).not.toHaveBeenCalled()
    })

    it('select-folder returns null when dialog cancelled', async () => {
        mockHandle.mockClear()
        mockShowOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const folderHandler = mockHandle.mock.calls.find((c) => c[0] === 'select-folder')?.[1]
        const result = await folderHandler?.({} as any)
        expect(result).toBeNull()
    })

    it('select-folder returns path when dialog confirmed', async () => {
        mockHandle.mockClear()
        mockShowOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/Users/test/Photos'] })
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const folderHandler = mockHandle.mock.calls.find((c) => c[0] === 'select-folder')?.[1]
        const result = await folderHandler?.({} as any)
        expect(result).toBe('/Users/test/Photos')
    })

    it('rejects a storage folder that resolves inside the incoming folder', async () => {
        const root = await mkdtemp(join(tmpdir(), 'photorag-folders-'))
        try {
            const source = join(root, 'incoming')
            const nested = join(source, 'storage')
            const alias = join(root, 'alias')
            await mkdir(nested, { recursive: true })
            await symlink(nested, alias, 'junction')
            mockHandle.mockClear()
            mockSpawn.mockReset()
            mockSpawn.mockImplementationOnce(() => successfulChild())
            const { registerIpcHandlers } = await import('../ipc')
            registerIpcHandlers(8000)
            const saveFolders = mockHandle.mock.calls.find(call => call[0] === 'setup:save-folders')?.[1]

            await expect(saveFolders?.({}, { watchers: [{ path: source, destinationPath: alias }], scans: [] }))
                .rejects.toThrow(/separate folders/i)
            expect(mockSpawn).not.toHaveBeenCalled()
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it('runs persistence for an empty deferred choice so stale wizard selections can be cleared', async () => {
        mockHandle.mockClear()
        mockSpawn.mockReset()
        mockSpawn.mockImplementationOnce(() => successfulChild())
        const { registerIpcHandlers } = await import('../ipc')
        registerIpcHandlers(8000)
        const saveFolders = mockHandle.mock.calls.find(call => call[0] === 'setup:save-folders')?.[1]

        await expect(saveFolders?.({} as any, { watchers: [], scans: [] })).resolves.toBeUndefined()
        expect(mockSpawn).toHaveBeenCalledOnce()
        expect(mockSpawn.mock.calls[0][1]).toContain('-c')
        expect(mockSpawn.mock.calls[0][2].env.WIZARD_FOLDER_CHOICES).toBe('{"watchers":[],"scans":[]}')
    })
})
