export type ModelRole = 'vision' | 'clip' | 'ocr' | 'embedding' | 'translator' | 'chat'
export type PresetId = 'local-built-in' | 'local-ollama' | 'hybrid' | 'gemini-free' | 'openai-paid'
export type PrivacyPreference = 'local_only' | 'derived_text_cloud' | 'cloud_ok'
export type ApiKeyProvider = 'openai' | 'google_genai' | 'anthropic' | 'deepl'
export type HybridChatPlacement = 'local' | 'cloud'
export type SupportedPlatform = 'darwin' | 'linux' | 'win32'

export interface PresetAnswers {
    privacy: PrivacyPreference
    availableApiKeys: ApiKeyProvider[]
}

export interface PresetHardware {
    platform: string
    ramGb: number | null
    ollamaAvailable: boolean
    ollamaModels?: readonly string[]
}

export interface PresetModelConfig {
    id: number
    type: string
    mode: 'local' | 'remote'
    model_name: string
    model_provider?: string
    url: string
    api_key: string
    similarity_limit?: number
}

type Placement = 'built-in' | 'ollama' | 'cloud'
type PresetRole = {
    placement: Placement
    modelName?: string
    provider?: string
    modelsByProvider?: Partial<Record<ApiKeyProvider, string>>
}

export interface PresetDefinition {
    id: PresetId
    titleKey: string
    descriptionKey: string
    warningKey?: string
    platforms: readonly SupportedPlatform[]
    recommendedFor: readonly PrivacyPreference[]
    recommendationPriority: number
    preferredApiKey?: ApiKeyProvider
    minimumRamGb?: number
    requiresOllama?: boolean
    textEgressWarning: boolean
    chatPlacementOptions?: readonly HybridChatPlacement[]
    roles: Readonly<Record<ModelRole, Readonly<PresetRole>>>
}

export const MINIMUM_COMFORTABLE_RAM_GB = 16

const ALL_PLATFORMS: readonly SupportedPlatform[] = ['darwin', 'linux', 'win32']
const DESKTOP_PLATFORMS: readonly SupportedPlatform[] = ['darwin', 'linux']
const LOCAL_ROLES: readonly ModelRole[] = ['vision', 'clip', 'ocr', 'embedding', 'translator', 'chat']

const BUILT_IN_MODELS: Record<ModelRole, string> = {
    vision: 'Qwen/Qwen2-VL-2B-Instruct',
    clip: 'ViT-B-32',
    ocr: 'easyocr',
    embedding: 'nomic-ai/nomic-embed-text-v1.5',
    translator: 'facebook/nllb-200-distilled-600M',
    chat: 'Qwen/Qwen3-1.7B',
}

const OLLAMA_MODELS: Record<ModelRole, string> = {
    vision: 'qwen3-vl:2b-instruct',
    clip: 'qwen3-vl:2b-instruct',
    ocr: 'qwen3-vl:2b-instruct',
    embedding: 'nomic-embed-text',
    translator: 'qwen3-vl:2b-instruct',
    chat: 'qwen3-vl:2b-instruct',
}

const OPENAI_MODELS: Record<ModelRole, string> = {
    vision: 'gpt-4o-mini',
    clip: 'gpt-4o-mini',
    ocr: 'gpt-4o-mini',
    embedding: 'text-embedding-3-small',
    translator: 'gpt-4o-mini',
    chat: 'gpt-4o-mini',
}

const GEMINI_MODELS: Record<ModelRole, string> = {
    vision: 'gemini-3.5-flash-lite',
    clip: 'gemini-3.5-flash-lite',
    ocr: 'gemini-3.5-flash-lite',
    embedding: 'gemini-embedding-001',
    translator: 'gemini-3.5-flash-lite',
    chat: 'gemini-3.5-flash-lite',
}

const localRoles = (): Record<ModelRole, PresetRole> => Object.fromEntries(
    LOCAL_ROLES.map(role => [role, { placement: 'built-in', modelName: BUILT_IN_MODELS[role] }]),
) as Record<ModelRole, PresetRole>

const ollamaRoles = (): Record<ModelRole, PresetRole> => Object.fromEntries(
    LOCAL_ROLES.map(role => [role, { placement: 'ollama', provider: 'ollama', modelName: OLLAMA_MODELS[role] }]),
) as Record<ModelRole, PresetRole>

const cloudRoles = (provider: 'openai' | 'google_genai', models: Record<ModelRole, string>): Record<ModelRole, PresetRole> => Object.fromEntries(
    LOCAL_ROLES.map(role => [role, { placement: 'cloud', provider, modelName: models[role] }]),
) as Record<ModelRole, PresetRole>

/**
 * Keep the offered use cases as data. The hybrid chat choice is a fork on one
 * preset, rather than a sixth top-level entry.
 */
export const PRESET_CATALOG: readonly PresetDefinition[] = [
    {
        id: 'local-built-in',
        titleKey: 'wizard.presets.localBuiltIn.title',
        descriptionKey: 'wizard.presets.localBuiltIn.description',
        platforms: DESKTOP_PLATFORMS,
        recommendedFor: ['local_only'],
        recommendationPriority: 1,
        minimumRamGb: MINIMUM_COMFORTABLE_RAM_GB,
        textEgressWarning: false,
        roles: localRoles(),
    },
    {
        id: 'local-ollama',
        titleKey: 'wizard.presets.localOllama.title',
        descriptionKey: 'wizard.presets.localOllama.description',
        platforms: ALL_PLATFORMS,
        recommendedFor: ['local_only'],
        recommendationPriority: 2,
        minimumRamGb: MINIMUM_COMFORTABLE_RAM_GB,
        requiresOllama: true,
        textEgressWarning: false,
        roles: ollamaRoles(),
    },
    {
        id: 'hybrid',
        titleKey: 'wizard.presets.hybrid.title',
        descriptionKey: 'wizard.presets.hybrid.description',
        platforms: ALL_PLATFORMS,
        recommendedFor: ['derived_text_cloud'],
        recommendationPriority: 1,
        textEgressWarning: true,
        chatPlacementOptions: ['cloud', 'local'],
        roles: {
            vision: { placement: 'built-in', modelName: BUILT_IN_MODELS.vision },
            clip: { placement: 'built-in', modelName: BUILT_IN_MODELS.clip },
            ocr: { placement: 'built-in', modelName: BUILT_IN_MODELS.ocr },
            embedding: {
                placement: 'cloud',
                modelsByProvider: {
                    openai: OPENAI_MODELS.embedding,
                    google_genai: GEMINI_MODELS.embedding,
                },
            },
            translator: {
                placement: 'cloud',
                modelsByProvider: {
                    openai: OPENAI_MODELS.translator,
                    google_genai: GEMINI_MODELS.translator,
                    anthropic: 'claude-3-5-haiku-20241022',
                    deepl: 'deepl',
                },
            },
            chat: {
                placement: 'cloud',
                modelsByProvider: {
                    openai: OPENAI_MODELS.chat,
                    google_genai: GEMINI_MODELS.chat,
                    anthropic: 'claude-3-5-haiku-20241022',
                },
            },
        },
    },
    {
        id: 'gemini-free',
        titleKey: 'wizard.presets.geminiFree.title',
        descriptionKey: 'wizard.presets.geminiFree.description',
        warningKey: 'wizard.presetSelection.geminiFreeDataWarning',
        platforms: ALL_PLATFORMS,
        recommendedFor: ['cloud_ok'],
        recommendationPriority: 1,
        preferredApiKey: 'google_genai',
        textEgressWarning: true,
        roles: cloudRoles('google_genai', GEMINI_MODELS),
    },
    {
        id: 'openai-paid',
        titleKey: 'wizard.presets.openaiPaid.title',
        descriptionKey: 'wizard.presets.openaiPaid.description',
        platforms: ALL_PLATFORMS,
        recommendedFor: ['cloud_ok'],
        recommendationPriority: 2,
        preferredApiKey: 'openai',
        textEgressWarning: true,
        roles: cloudRoles('openai', OPENAI_MODELS),
    },
]

const ROLE_TO_CONFIG_TYPE: Record<ModelRole, string> = {
    vision: 'vision',
    clip: 'clip',
    ocr: 'ocr',
    embedding: 'embedding',
    // The model-config API and review form use "translator". The download
    // picker separately maps it to the `translation` asset id.
    translator: 'translator',
    chat: 'chat',
}

const PROVIDER_ROLE_SUPPORT: Record<ApiKeyProvider, readonly ModelRole[]> = {
    openai: LOCAL_ROLES,
    google_genai: LOCAL_ROLES,
    anthropic: ['vision', 'clip', 'ocr', 'translator', 'chat'],
    deepl: ['translator'],
}

const PROVIDER_PRIORITY: readonly ApiKeyProvider[] = ['openai', 'google_genai', 'anthropic', 'deepl']

function supportedPlatform(platform: string): SupportedPlatform | null {
    if (platform === 'win32' || platform === 'windows') return 'win32'
    if (platform === 'darwin' || platform === 'mac' || platform === 'macos') return 'darwin'
    if (platform === 'linux') return 'linux'
    return null
}

function isWindows(platform: string): boolean {
    return supportedPlatform(platform) === 'win32'
}

export function getAvailablePresets(platform: string): PresetDefinition[] {
    const normalizedPlatform = supportedPlatform(platform)
    if (!normalizedPlatform) return []
    return PRESET_CATALOG.filter(preset => preset.platforms.includes(normalizedPlatform))
}

/** Return whether a preset can actually run on this build and machine. */
export function isPresetUsableOnHardware(preset: PresetDefinition, hardware: PresetHardware): boolean {
    const platform = supportedPlatform(hardware.platform)
    if (!platform || !preset.platforms.includes(platform)) return false

    // Windows has no built-in local runtime. The hybrid preset has local
    // image roles, so Ollama is required there to avoid blank local configs.
    const hybridNeedsWindowsOllama = preset.id === 'hybrid' && platform === 'win32' && !hardware.ollamaAvailable
    if ((preset.requiresOllama || hybridNeedsWindowsOllama) && !hardware.ollamaAvailable) return false

    if (preset.minimumRamGb !== undefined && (hardware.ramGb === null || hardware.ramGb < preset.minimumRamGb)) {
        return false
    }

    return true
}

export interface PresetRecommendation {
    presetId: PresetId | null
    reason: 'privacy' | 'available-provider' | 'free-tier-default' | 'platform-constraint' | 'hardware-constraint'
    guidance?: 'install-ollama' | 'remote-ollama-server' | 'unknown-ram'
}

function hardwareSupportsPreset(preset: PresetDefinition, answers: PresetAnswers, hardware: PresetHardware): boolean {
    return isPresetUsableOnHardware(preset, hardware) && preset.recommendedFor.includes(answers.privacy)
}

function hasCachedOllamaModel(hardware: PresetHardware, modelName: string): boolean {
    const canonical = (name: string) => name.replace(/:latest$/, '')
    return hardware.ollamaAvailable &&
        (hardware.ollamaModels?.some(name => canonical(name) === canonical(modelName)) ?? false)
}

export function recommendPreset(answers: PresetAnswers, hardware: PresetHardware): PresetRecommendation {
    const eligible = PRESET_CATALOG.filter(preset => hardwareSupportsPreset(preset, answers, hardware))

    if (answers.privacy === 'local_only') {
        // No reliable comparison with the built-in cache is available yet.
        const runningOllama = eligible.find(preset => preset.id === 'local-ollama')
        if (runningOllama) return { presetId: runningOllama.id, reason: 'privacy' }

        const recommended = eligible.sort((left, right) => left.recommendationPriority - right.recommendationPriority)[0]
        if (recommended) return { presetId: recommended.id, reason: 'privacy' }

        if (hardware.ramGb === null) {
            return { presetId: null, reason: 'hardware-constraint', guidance: 'unknown-ram' }
        }
        if (hardware.ramGb < MINIMUM_COMFORTABLE_RAM_GB) {
            return { presetId: null, reason: 'hardware-constraint', guidance: 'remote-ollama-server' }
        }
        if (isWindows(hardware.platform) && !hardware.ollamaAvailable) {
            return { presetId: null, reason: 'platform-constraint', guidance: 'install-ollama' }
        }
        return { presetId: null, reason: 'platform-constraint', guidance: 'remote-ollama-server' }
    }

    const preferred = eligible.find(preset =>
        preset.preferredApiKey && answers.availableApiKeys.includes(preset.preferredApiKey),
    )
    if (preferred) return { presetId: preferred.id, reason: 'available-provider' }

    const recommended = eligible.sort((left, right) => left.recommendationPriority - right.recommendationPriority)[0]
    if (recommended) return { presetId: recommended.id, reason: 'free-tier-default' }
    return { presetId: null, reason: 'platform-constraint' }
}

export interface ApplyPresetOptions {
    answers: PresetAnswers
    hardware: PresetHardware
    chatPlacement?: HybridChatPlacement
    existingConfigs?: ReadonlyArray<Partial<PresetModelConfig> & Pick<PresetModelConfig, 'type'>>
}

function providerForHybridRole(role: ModelRole, keys: readonly ApiKeyProvider[]): ApiKeyProvider | undefined {
    return PROVIDER_PRIORITY.find(provider =>
        keys.includes(provider) && PROVIDER_ROLE_SUPPORT[provider].includes(role),
    )
}

function presetForRole(
    preset: PresetDefinition,
    role: ModelRole,
    options: ApplyPresetOptions,
): Pick<PresetModelConfig, 'mode' | 'model_name' | 'model_provider' | 'url'> {
    const definition = preset.roles[role]
    let placement = definition.placement
    let provider = definition.provider
    let modelName = definition.modelName ?? ''

    if (preset.id === 'hybrid' && role === 'chat' && (options.chatPlacement ?? 'cloud') === 'local') {
        placement = 'built-in'
        modelName = BUILT_IN_MODELS.chat
    }

    if (placement === 'cloud' && definition.modelsByProvider) {
        const selectedProvider = providerForHybridRole(role, options.answers.availableApiKeys)
        provider = selectedProvider
        modelName = selectedProvider ? definition.modelsByProvider[selectedProvider] ?? '' : ''
    }

    // Windows never receives `mode: local`. Local built-in roles are routed
    // through Ollama when available and left explicitly unconfigured otherwise.
    if (placement === 'built-in' && preset.id === 'hybrid' &&
        hasCachedOllamaModel(options.hardware, OLLAMA_MODELS[role])) {
        placement = 'ollama'
        modelName = OLLAMA_MODELS[role]
    }
    if (placement === 'built-in' && isWindows(options.hardware.platform)) {
        return options.hardware.ollamaAvailable
            ? { mode: 'remote', model_name: OLLAMA_MODELS[role], model_provider: 'ollama', url: 'http://localhost:11434' }
            : { mode: 'remote', model_name: '', model_provider: undefined, url: '' }
    }

    if (placement === 'built-in') {
        return { mode: 'local', model_name: modelName, model_provider: undefined, url: '' }
    }
    if (placement === 'ollama') {
        return { mode: 'remote', model_name: modelName, model_provider: provider ?? 'ollama', url: 'http://localhost:11434' }
    }
    return { mode: 'remote', model_name: modelName, model_provider: provider, url: '' }
}

export function applyPreset(presetId: PresetId, options: ApplyPresetOptions): PresetModelConfig[] {
    const preset = PRESET_CATALOG.find(candidate => candidate.id === presetId)
    if (!preset) throw new Error(`Unknown preset: ${presetId}`)

    return LOCAL_ROLES.map((role, index) => {
        const type = ROLE_TO_CONFIG_TYPE[role]
        const existing = options.existingConfigs?.find(config => config.type === type)
        const roleConfig = presetForRole(preset, role, options)
        const requiresKey = ['openai', 'google_genai', 'anthropic', 'deepl'].includes(roleConfig.model_provider ?? '')
        const apiKey = requiresKey && existing?.model_provider === roleConfig.model_provider
            ? existing.api_key ?? ''
            : ''
        return {
            ...existing,
            id: existing?.id ?? index + 1,
            type,
            ...roleConfig,
            api_key: apiKey,
        }
    })
}
