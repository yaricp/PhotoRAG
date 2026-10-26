import { app } from 'electron'
import { totalmem } from 'os'

const BYTES_PER_GIGABYTE = 1024 ** 3
const OLLAMA_PROBE_TIMEOUT_MS = 1200
const OLLAMA_TAGS_URL = 'http://127.0.0.1:11434/api/tags'

export interface SetupHardwareSnapshot {
    platform: string
    ramGb: number | null
    gpu: string | null
    ollamaAvailable: boolean
    ollamaModels: string[]
}

function gpuLabelFromInfo(info: unknown): string | null {
    if (typeof info !== 'object' || info === null) return null
    const data = info as Record<string, unknown>
    const devices = Array.isArray(data.gpuDevice) ? data.gpuDevice : []
    const names = devices.flatMap(device => {
        if (typeof device !== 'object' || device === null) return []
        const values = device as Record<string, unknown>
        const candidate = values.deviceString ?? values.modelName ?? values.description ?? values.name
        return typeof candidate === 'string' && candidate.trim() ? [candidate.trim()] : []
    })

    if (names.length) return [...new Set(names)].join(', ')
    return devices.length ? 'GPU detected' : null
}

async function detectGpu(): Promise<string | null> {
    try {
        return gpuLabelFromInfo(await app.getGPUInfo('complete'))
    } catch {
        return null
    }
}

async function probeLocalOllama(): Promise<{ available: boolean; models: string[] }> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), OLLAMA_PROBE_TIMEOUT_MS)

    try {
        const response = await fetch(OLLAMA_TAGS_URL, { signal: controller.signal })
        if (!response.ok) return { available: false, models: [] }

        const payload: unknown = await response.json()
        if (typeof payload !== 'object' || payload === null || !Array.isArray((payload as { models?: unknown }).models)) {
            return { available: true, models: [] }
        }
        const models = (payload as { models: unknown[] }).models.flatMap(model => {
            if (typeof model !== 'object' || model === null) return []
            const name = (model as { name?: unknown }).name
            return typeof name === 'string' && name.trim() ? [name.trim()] : []
        })
        return { available: true, models: [...new Set(models)] }
    } catch {
        return { available: false, models: [] }
    } finally {
        clearTimeout(timeout)
    }
}

/** Detect only machine facts in the main process; the renderer cannot submit overrides. */
export async function detectSetupHardware(): Promise<SetupHardwareSnapshot> {
    const [gpu, ollama] = await Promise.all([detectGpu(), probeLocalOllama()])
    const memory = totalmem()

    return {
        platform: process.platform,
        ramGb: Number.isFinite(memory) && memory > 0
            ? Math.round((memory / BYTES_PER_GIGABYTE) * 10) / 10
            : null,
        gpu,
        ollamaAvailable: ollama.available,
        ollamaModels: ollama.models,
    }
}
