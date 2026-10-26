import { describe, expect, it } from 'vitest'
import {
    PRESET_CATALOG,
    applyPreset,
    getAvailablePresets,
    recommendPreset,
    type ModelRole,
    type PresetAnswers,
    type PresetHardware,
} from '../presets'
import { getModelSuggestions, getProviderOptions } from '@/utils/modelProviderOptions'

const ROLES: ModelRole[] = ['vision', 'clip', 'ocr', 'embedding', 'translator', 'chat']

const capableMac: PresetHardware = {
    platform: 'darwin',
    ramGb: 32,
    ollamaAvailable: false,
}

const localPrivacy: PresetAnswers = {
    privacy: 'local_only',
    availableApiKeys: [],
    purpose: 'personal',
}

describe('guided wizard presets', () => {
    it('defines exactly five top-level use-case presets and maps every model role', () => {
        expect(PRESET_CATALOG).toHaveLength(5)
        expect(PRESET_CATALOG.map(preset => preset.id)).toEqual([
            'local-built-in',
            'local-ollama',
            'hybrid',
            'gemini-free',
            'openai-paid',
        ])

        for (const preset of PRESET_CATALOG) {
            expect(Object.keys(preset.roles).sort()).toEqual([...ROLES].sort())
        }
    })

    it('uses the config type names returned to the wizard, including translator', () => {
        const configs = applyPreset('local-built-in', {
            answers: localPrivacy,
            hardware: capableMac,
        })

        expect(configs.map(config => config.type)).toEqual(ROLES)
    })

    it('filters built-in local mode out of the Windows preset choices', () => {
        const windowsPresets = getAvailablePresets('win32')
        expect(windowsPresets.map(preset => preset.id)).not.toContain('local-built-in')
        expect(windowsPresets).toHaveLength(4)

        for (const preset of windowsPresets) {
            const configs = applyPreset(preset.id, {
                hardware: { platform: 'win32', ramGb: 16, ollamaAvailable: true },
                answers: { ...localPrivacy, purpose: 'mixed' },
                chatPlacement: 'local',
            })
            expect(configs).toHaveLength(6)
            expect(configs.every(config => config.mode === 'remote')).toBe(true)
        }
    })

    it('offers one hybrid preset with an explicit local or cloud chat placement fork', () => {
        const hybrid = PRESET_CATALOG.find(preset => preset.id === 'hybrid')
        expect(hybrid?.chatPlacementOptions).toEqual(['cloud', 'local'])

        const localChat = applyPreset('hybrid', {
            hardware: capableMac,
            answers: { ...localPrivacy, privacy: 'derived_text_cloud' },
            chatPlacement: 'local',
        })
        const cloudChat = applyPreset('hybrid', {
            hardware: capableMac,
            answers: {
                privacy: 'derived_text_cloud',
                availableApiKeys: ['openai'],
                purpose: 'personal',
            },
            chatPlacement: 'cloud',
        })

        expect(localChat.find(config => config.type === 'chat')).toMatchObject({ mode: 'local' })
        expect(cloudChat.find(config => config.type === 'chat')).toMatchObject({
            mode: 'remote',
            model_provider: 'openai',
        })
        expect(hybrid?.textEgressWarning).toBe(true)
    })

    it('keeps OCR local for document and screenshot use in the hybrid preset', () => {
        const configs = applyPreset('hybrid', {
            hardware: capableMac,
            answers: {
                privacy: 'derived_text_cloud',
                availableApiKeys: ['openai'],
                purpose: 'documents',
            },
            chatPlacement: 'cloud',
        })

        expect(configs.find(config => config.type === 'ocr')).toMatchObject({ mode: 'local' })
        expect(configs.find(config => config.type === 'vision')?.mode).toBe('local')
        expect(configs.find(config => config.type === 'clip')?.mode).toBe('local')
    })

    it('leaves hybrid cloud roles unconfigured when the user has no compatible API key', () => {
        const configs = applyPreset('hybrid', {
            hardware: capableMac,
            answers: {
                privacy: 'derived_text_cloud',
                availableApiKeys: [],
                purpose: 'mixed',
            },
        })

        for (const type of ['embedding', 'translator', 'chat']) {
            expect(configs.find(config => config.type === type)).toMatchObject({
                mode: 'remote',
                model_name: '',
                api_key: '',
            })
            expect(configs.find(config => config.type === type)?.model_provider).toBeUndefined()
        }
    })

    it('maps local-only answers without API keys to a full local preset', () => {
        const result = recommendPreset(localPrivacy, capableMac)
        expect(result.presetId).toBe('local-built-in')
        expect(result.reason).toBe('privacy')

        const configs = applyPreset(result.presetId!, { answers: localPrivacy, hardware: capableMac })
        expect(configs).toHaveLength(6)
        expect(configs.every(config => config.mode === 'local' && !config.api_key)).toBe(true)
    })

    it('maps cloud-friendly answers with no key to the free Gemini path without inventing a key', () => {
        const answers: PresetAnswers = {
            privacy: 'cloud_ok',
            availableApiKeys: [],
            purpose: 'mixed',
        }
        const result = recommendPreset(answers, capableMac)
        expect(result.presetId).toBe('gemini-free')

        const configs = applyPreset(result.presetId!, { answers, hardware: capableMac })
        expect(configs).toHaveLength(6)
        expect(configs.every(config => config.mode === 'remote' && config.model_provider === 'google_genai')).toBe(true)
        expect(configs.every(config => config.api_key === '')).toBe(true)
    })

    it('uses current Gemini defaults and suggestions for every supported role', () => {
        const configs = applyPreset('gemini-free', {
            answers: { privacy: 'cloud_ok', availableApiKeys: ['google_genai'], purpose: 'mixed' },
            hardware: capableMac,
        })
        const languageModelRoles = ['vision', 'clip', 'ocr', 'translator', 'chat']

        for (const role of languageModelRoles) {
            expect(configs.find(config => config.type === role)).toMatchObject({
                model_provider: 'google_genai',
                model_name: 'gemini-3.5-flash-lite',
            })
            expect(getModelSuggestions('google_genai', role)).toContain('gemini-3.6-flash')
            expect(getProviderOptions(role).some(provider => provider.value === 'google_genai')).toBe(true)
        }
        expect(configs.find(config => config.type === 'embedding')).toMatchObject({
            model_provider: 'google_genai',
            model_name: 'gemini-embedding-001',
        })
        expect(getModelSuggestions('google_genai', 'embedding')).toContain('gemini-embedding-001')
        expect(getModelSuggestions('google_genai', 'chat')).not.toContain('gemini-2.0-flash')
    })

    it('preserves a saved API key when the preset keeps the same provider', () => {
        const configs = applyPreset('hybrid', {
            answers: {
                privacy: 'derived_text_cloud',
                availableApiKeys: ['openai'],
                purpose: 'personal',
            },
            hardware: capableMac,
            existingConfigs: [{
                type: 'chat',
                mode: 'remote',
                model_name: 'gpt-4o-mini',
                model_provider: 'openai',
                api_key: 'sk-existing-user-key',
            }],
        })

        expect(configs.find(config => config.type === 'chat')?.api_key).toBe('sk-existing-user-key')
    })

    it('clears a saved API key when the preset changes its provider', () => {
        const configs = applyPreset('gemini-free', {
            answers: { privacy: 'cloud_ok', availableApiKeys: [], purpose: 'mixed' },
            hardware: capableMac,
            existingConfigs: [{
                type: 'chat',
                mode: 'remote',
                model_name: 'gpt-4o-mini',
                model_provider: 'openai',
                api_key: 'sk-must-not-cross-providers',
            }],
        })

        expect(configs.find(config => config.type === 'chat')).toMatchObject({
            model_provider: 'google_genai',
            api_key: '',
        })
    })

    it('does not let low local RAM block a cloud recommendation', () => {
        const result = recommendPreset({
            privacy: 'cloud_ok',
            availableApiKeys: [],
            purpose: 'personal',
        }, {
            platform: 'linux',
            ramGb: 8,
            ollamaAvailable: false,
        })

        expect(result.presetId).toBe('gemini-free')
    })

    it('recommends Ollama for Windows local-only answers when Ollama is available', () => {
        const result = recommendPreset(localPrivacy, {
            platform: 'win32',
            ramGb: 32,
            ollamaAvailable: true,
        })
        expect(result.presetId).toBe('local-ollama')

        const configs = applyPreset(result.presetId!, {
            answers: localPrivacy,
            hardware: { platform: 'win32', ramGb: 32, ollamaAvailable: true },
        })
        expect(configs.every(config => config.mode === 'remote' && config.model_provider === 'ollama')).toBe(true)
    })

    it('does not recommend the hybrid preset on Windows without Ollama for its local roles', () => {
        const result = recommendPreset({
            privacy: 'derived_text_cloud',
            availableApiKeys: ['openai'],
            purpose: 'personal',
        }, {
            platform: 'win32',
            ramGb: 32,
            ollamaAvailable: false,
        })

        expect(result).toMatchObject({ presetId: null, reason: 'platform-constraint' })
    })

    it('does not offer a reduced preset for weak full-privacy machines without Ollama', () => {
        const result = recommendPreset(localPrivacy, {
            platform: 'linux',
            ramGb: 8,
            ollamaAvailable: false,
        })
        expect(result.presetId).toBeNull()
        expect(result.guidance).toBe('remote-ollama-server')
        expect(PRESET_CATALOG).toHaveLength(5)
    })
})
