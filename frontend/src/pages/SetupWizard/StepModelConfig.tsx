import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ServerIcon, CloudIcon } from '@heroicons/react/24/outline'
import { PrivacyWarning } from '@/components/ui/PrivacyWarning'
import { applyWindowsRemoteModelDefaults, isWindowsAppPlatform } from '@/utils/windowsModelDefaults'
import { changeProcessingMode, changeProvider, getModelSuggestions, getProviderOptions, isLocalOllamaUrl, providerRequiresApiKey } from '@/utils/modelProviderOptions'
import { OllamaHelpDialog } from '@/components/ui/OllamaHelpDialog'
import { GeminiHelpDialog } from '@/components/ui/GeminiHelpDialog'
import { applyPreset, type ApiKeyProvider, type HybridChatPlacement, type PresetId } from './presets'
import type { GuidedSetupAnswers } from './StepPresetQuestions'
import type { GeminiKeyValidationStatus, SetupHardwareSnapshot } from '@/types/electron'

interface ModelConfig {
    id: number
    type: string
    mode: 'local' | 'remote'
    model_name: string
    url?: string
    api_key?: string
    model_provider?: string
    similarity_limit?: number
}

const PREFERRED_ORDER = ['vision', 'clip', 'ocr', 'embedding', 'translator', 'chat']

interface Props {
    compact?: boolean
    onDone: (configs: ModelConfig[]) => void
    selectedPresetId?: PresetId | null
    guidedAnswers?: GuidedSetupAnswers | null
    hardware?: SetupHardwareSnapshot | null
    chatPlacement?: HybridChatPlacement
    initialConfigs?: ModelConfig[] | null
}

const NLLB_CLOUD_PROVIDERS: ApiKeyProvider[] = ['openai', 'google_genai', 'anthropic', 'deepl']
const GEMINI_RESULT_KEYS: Record<GeminiKeyValidationStatus, string> = {
    valid: 'geminiKeyValid',
    payment_required: 'geminiKeyPaymentRequired',
    rate_limited: 'geminiKeyRateLimited',
    unauthorized: 'geminiKeyUnauthorized',
    forbidden: 'geminiKeyForbidden',
    request_failed: 'geminiKeyRequestFailed',
    network_error: 'geminiKeyNetworkError',
}

export function StepModelConfig({ compact = false, onDone, selectedPresetId, guidedAnswers, hardware, chatPlacement, initialConfigs }: Props) {
    const { t } = useTranslation()
    const isWindowsSetup = isWindowsAppPlatform()
    const [configs, setConfigs] = useState<ModelConfig[]>([])
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [helpOpen, setHelpOpen] = useState(false)
    const [geminiHelpOpen, setGeminiHelpOpen] = useState(false)
    const [geminiValidation, setGeminiValidation] = useState<GeminiKeyValidationStatus | 'checking' | null>(null)
    const geminiValidationRequest = useRef(0)

    const MODEL_LABELS: Record<string, string> = {
        vision:     t('wizard.stepModelConfig.labelVision'),
        clip:       t('wizard.stepModelConfig.labelClip'),
        ocr:        t('wizard.stepModelConfig.labelOcr'),
        embedding:  t('wizard.stepModelConfig.labelEmbedding'),
        translator: t('wizard.stepModelConfig.labelTranslator'),
        chat:       t('wizard.stepModelConfig.labelChat'),
    }

    const geminiConfigs = configs.filter(config => config.mode === 'remote' && config.model_provider === 'google_genai')
    const geminiApiKey = geminiConfigs[0]?.api_key ?? ''
    const geminiKeysDiffer = new Set(geminiConfigs.map(config => config.api_key?.trim() ?? '')).size > 1

    useEffect(() => {
        if (initialConfigs) {
            setConfigs(initialConfigs)
            setLoading(false)
            return
        }

        let active = true
        window.electronAPI.getModelConfigs()
            .then(data => {
                const sorted = [...data].sort((a, b) => {
                    const ia = PREFERRED_ORDER.indexOf(a.type)
                    const ib = PREFERRED_ORDER.indexOf(b.type)
                    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib)
                })
                const sortedConfigs = sorted as ModelConfig[]
                const guidedPreset = selectedPresetId && guidedAnswers && hardware
                    ? {
                        id: selectedPresetId,
                        options: {
                            answers: guidedAnswers,
                            hardware,
                            chatPlacement,
                            existingConfigs: sortedConfigs,
                        },
                    }
                    : null
                const presetConfigs = guidedPreset
                    ? applyPreset(guidedPreset.id, guidedPreset.options) as ModelConfig[]
                    : sortedConfigs
                const nextConfigs = isWindowsSetup && !guidedPreset
                    ? applyWindowsRemoteModelDefaults(presetConfigs)
                    : presetConfigs
                if (!active) return
                setConfigs(nextConfigs)
                setLoading(false)
            })
            .catch(e => { if (active) { setError(String(e)); setLoading(false) } })
        return () => { active = false }
    }, [initialConfigs, selectedPresetId, guidedAnswers, hardware, chatPlacement, isWindowsSetup])

    const handleChange = (type: string, field: keyof ModelConfig, value: string) => {
        if (field === 'api_key' || field === 'model_provider') {
            geminiValidationRequest.current += 1
            setGeminiValidation(null)
        }
        setConfigs(prev => prev.map(c => {
            if (c.type !== type) return c
            if (field === 'mode') return changeProcessingMode(c, value)
            if (field === 'model_provider') return changeProvider(c, value)
            if (field === 'similarity_limit') {
                const num = parseFloat(value)
                return { ...c, similarity_limit: isNaN(num) ? undefined : num }
            }
            return { ...c, [field]: value }
        }))
    }

    const checkGeminiKey = async (apiKey: string) => {
        if (!apiKey.trim()) return
        const requestId = ++geminiValidationRequest.current
        setGeminiValidation('checking')
        try {
            const result = await window.electronAPI.validateGeminiApiKey(apiKey)
            if (geminiValidationRequest.current === requestId) setGeminiValidation(result.status)
        } catch {
            if (geminiValidationRequest.current === requestId) setGeminiValidation('network_error')
        }
    }

    const updateGeminiApiKey = (apiKey: string) => {
        geminiValidationRequest.current += 1
        setGeminiValidation(null)
        setConfigs(prev => prev.map(config =>
            config.mode === 'remote' && config.model_provider === 'google_genai'
                ? { ...config, api_key: apiKey }
                : config,
        ))
    }

    const replaceTranslator = (provider: ApiKeyProvider | 'ollama') => {
        setConfigs(prev => prev.map(config => {
            if (config.type !== 'translator') return config
            if (provider === 'ollama') {
                return {
                    ...config,
                    mode: 'remote',
                    model_provider: 'ollama',
                    model_name: getModelSuggestions('ollama', 'translator')[0] ?? '',
                    url: 'http://localhost:11434',
                    api_key: '',
                }
            }
            const next = changeProvider(config, provider)
            return {
                ...next,
                mode: 'remote',
                model_provider: provider,
                model_name: getModelSuggestions(provider, 'translator')[0] ?? (provider === 'deepl' ? 'deepl' : ''),
            }
        }))
    }

    const hasRemoteOcr = configs.some(config =>
        config.type === 'ocr' && config.mode === 'remote' &&
        !(config.model_provider === 'ollama' && isLocalOllamaUrl(config.url)),
    )
    const showEgressWarning = selectedPresetId === 'hybrid' || (!!guidedAnswers && hasRemoteOcr)
    const remoteImageRoles = configs
        .filter(config => ['vision', 'clip', 'ocr'].includes(config.type))
        .filter(config => config.mode === 'remote' && !(config.model_provider === 'ollama' && isLocalOllamaUrl(config.url)))
        .map(config => config.type)
    const egressFingerprint = [showEgressWarning, ...configs
        .filter(config => config.mode === 'remote' && !(config.model_provider === 'ollama' && isLocalOllamaUrl(config.url)))
        .map(config => `${config.type}:${config.model_provider ?? ''}:${config.url ?? ''}`)
        .sort(),
    ].join('|')
    const [acknowledgedEgressFingerprint, setAcknowledgedEgressFingerprint] = useState<string | null>(null)
    const egressAcknowledged = showEgressWarning && acknowledgedEgressFingerprint === egressFingerprint

    const translator = configs.find(config => config.type === 'translator')
    const isLocalNllb = translator?.mode === 'local' && /nllb/i.test(translator.model_name)
    const replacementProviders = (guidedAnswers?.privacy === 'local_only' ? [] : guidedAnswers?.availableApiKeys ?? []).filter(
        (provider): provider is ApiKeyProvider => NLLB_CLOUD_PROVIDERS.includes(provider),
    )

    const providersNeedingKeys = [...new Set(configs
        .filter(config => config.mode === 'remote' && config.model_provider && providerRequiresApiKey(config.model_provider))
        .map(config => config.model_provider!))]
    const manualAction = showEgressWarning || isLocalNllb || providersNeedingKeys.length > 0 ||
        configs.some(config => config.mode === 'remote' && !config.model_name.trim())
    const autoSaveStarted = useRef(false)
    const licenseNotice = (
        <div className="wizard-notice wizard-notice--warning" role="note">
            <p>{t('wizard.stepModelConfig.nllbLicenseNotice')}</p>
            <div className="wizard-model-replacements">
                {replacementProviders.map(provider => (
                    <button
                        key={provider}
                        className="wizard-btn wizard-btn--secondary"
                        type="button"
                        onClick={() => replaceTranslator(provider)}
                    >
                        {t('wizard.stepModelConfig.useCloudProvider', { provider: provider === 'google_genai' ? 'Google Gemini' : provider === 'deepl' ? 'DeepL' : provider === 'anthropic' ? 'Anthropic' : 'OpenAI' })}
                    </button>
                ))}
                {hardware?.ollamaAvailable && (
                    <button className="wizard-btn wizard-btn--secondary" type="button" onClick={() => replaceTranslator('ollama')}>
                        {t('wizard.stepModelConfig.useLocalOllama')}
                    </button>
                )}
            </div>
            {replacementProviders.length === 0 && !hardware?.ollamaAvailable && (
                <p>{t('wizard.stepModelConfig.nllbManualChoice')}</p>
            )}
        </div>
    )

    const handleContinue = async () => {
        if (configs.some(c => c.mode === 'remote' && c.model_provider === 'ollama' && !c.model_name.trim())) {
            setError(t('wizard.stepModelConfig.ollamaModelRequired'))
            return
        }
        if (showEgressWarning && !egressAcknowledged) return
        setError(null)
        setSaving(true)
        try {
            const configsToSave = configs.map(config => config.model_provider === 'google_genai'
                ? { ...config, api_key: config.api_key?.trim() ?? '' }
                : config,
            )
            await window.electronAPI.saveModelConfigs(configsToSave)
            onDone(configsToSave)
        } catch (e) {
            setError(String(e))
            setSaving(false)
        }
    }

    useEffect(() => {
        if (!compact || loading || error || manualAction || configs.length === 0 || autoSaveStarted.current) return
        autoSaveStarted.current = true
        void handleContinue()
    })

    if (loading) {
        return (
            <div className="wizard-step wizard-step--wide">
                <div className="wizard-spinner" />
                <p>{t('wizard.stepModelConfig.loadingModels')}</p>
            </div>
        )
    }

    return (
        <div className="wizard-step wizard-step--wide">
            <div className={compact ? "wizard-model-setup__body" : undefined}>
            <h2>{t(compact ? 'wizard.stepModelConfig.preparationTitle' : 'wizard.stepModelConfig.title')}</h2>
            {!compact && <p className="wizard-subtitle">{t('wizard.stepModelConfig.subtitle')}</p>}

            {!compact && isWindowsSetup && (
                <p className="wizard-notice wizard-notice--info">
                    {t('wizard.stepModelConfig.windowsRemoteOnlyNotice')}
                </p>
            )}


            {geminiConfigs.length > 0 && (
                <section className="wizard-gemini-key-panel" aria-labelledby="wizard-gemini-key-title">
                    <div>
                        <h3 id="wizard-gemini-key-title">{t('wizard.stepModelConfig.geminiPanelTitle')}</h3>
                        <p>{t('wizard.stepModelConfig.geminiPanelDescription')}</p>
                        {geminiKeysDiffer && <p className="model-field__hint" role="note">{t('wizard.stepModelConfig.geminiKeysDiffer')}</p>}
                    </div>
                    <div className="model-field">
                        <label className="model-field__label" htmlFor="wizard-gemini-api-key">{t('wizard.stepModelConfig.apiKeyRequired')}</label>
                        <input
                            id="wizard-gemini-api-key"
                            className="model-field__input"
                            type="password"
                            autoComplete="new-password"
                            value={geminiApiKey}
                            onChange={event => updateGeminiApiKey(event.target.value)}
                            placeholder={t('wizard.stepModelConfig.geminiApiKeyPlaceholder')}
                        />
                        <p className="model-field__hint">
                            <button type="button" className="help-article__link help-article__link-button" onClick={() => setGeminiHelpOpen(true)}>
                                {t('wizard.stepModelConfig.geminiHelpLink')}
                            </button>
                        </p>
                        {geminiApiKey.trim() ? (
                            <button
                                type="button"
                                className="wizard-btn wizard-btn--secondary"
                                disabled={geminiValidation === 'checking'}
                                onClick={() => void checkGeminiKey(geminiApiKey)}
                            >
                                {geminiValidation === 'checking'
                                    ? t('wizard.stepModelConfig.geminiCheckingKey')
                                    : t('wizard.stepModelConfig.geminiCheckKey')}
                            </button>
                        ) : (
                            <p className="model-field__hint" role="note">{t('wizard.stepModelConfig.geminiKeyNotConfigured')}</p>
                        )}
                        {geminiApiKey.trim() && <p className="model-field__hint">{t('wizard.stepModelConfig.geminiCheckKeyDisclosure')}</p>}
                        {geminiValidation && geminiValidation !== 'checking' && (
                            <p className="model-field__hint" role="status" aria-live="polite">
                                {t(`wizard.stepModelConfig.${GEMINI_RESULT_KEYS[geminiValidation]}`)}
                            </p>
                        )}
                    </div>
                </section>
            )}
            {compact && providersNeedingKeys.filter(provider => provider !== 'google_genai').map(provider => (
                <label className="model-field" key={provider}>
                    {t('wizard.stepModelConfig.providerKey', { provider: provider === 'openai' ? 'OpenAI' : provider === 'deepl' ? 'DeepL' : 'Anthropic' })}
                    <input className="model-field__input" type="password" autoComplete="new-password"
                        value={configs.find(config => config.model_provider === provider)?.api_key ?? ''}
                        onChange={event => {
                            const apiKey = event.target.value
                            setConfigs(previous => previous.map(config => config.model_provider === provider
                                ? { ...config, api_key: apiKey } : config))
                        }}
                    />
                </label>
            ))}
            {compact && providersNeedingKeys.some(provider => provider !== 'google_genai') &&
                <p>{t('wizard.stepModelConfig.deferProviderKey')}</p>}
            {compact && isLocalNllb && licenseNotice}
            <div className="wizard-model-config-layout">
            {!compact && <div className="wizard-model-config-list">
                {configs.map(config => (
                    <div key={config.id} className="model-card">
                        <div className="model-card__header">
                            <h2 className="model-card__title">
                                {config.mode === 'local' || config.model_provider === 'ollama'
                                    ? <ServerIcon className="model-card__icon model-card__icon--local" />
                                    : <CloudIcon  className="model-card__icon model-card__icon--remote" />
                                }
                                {MODEL_LABELS[config.type] ?? config.type}
                            </h2>
                            <span className={`model-card__badge model-card__badge--${config.mode === 'local' || config.model_provider === 'ollama' ? 'local' : 'remote'}`}>
                                {config.mode === 'local' ? t('wizard.stepModelConfig.localMode')
                                    : config.model_provider === 'ollama' ? t('wizard.stepModelConfig.ollamaMode')
                                    : t('wizard.stepModelConfig.remoteMode')}
                            </span>
                        </div>

                        <div className="model-card__form">
                            <div className="model-field">
                                <label className="model-field__label" htmlFor={`model-${config.type}-mode`}>{t('wizard.stepModelConfig.processingMode')}</label>
                                <select
                                    id={`model-${config.type}-mode`}
                                    className="model-field__select"
                                    value={config.mode === 'remote' && config.model_provider === 'ollama' ? 'ollama' : config.mode}
                                    onChange={e => handleChange(config.type, 'mode', e.target.value)}
                                >
                                    {!isWindowsSetup && (
                                        <option value="local">{t('wizard.stepModelConfig.localMode')}</option>
                                    )}
                                    <option value="remote">{t('wizard.stepModelConfig.remoteMode')}</option>
                                    <option value="ollama">{t('wizard.stepModelConfig.ollamaMode')}</option>
                                </select>
                            </div>

                            {config.mode === 'remote' && (
                                <div className="model-field">
                                    <label className="model-field__label" htmlFor={`model-${config.type}-provider`}>{t('wizard.stepModelConfig.provider')}</label>
                                    <select
                                        id={`model-${config.type}-provider`}
                                        className="model-field__select"
                                        value={config.model_provider || ''}
                                        onChange={e => handleChange(config.type, 'model_provider', e.target.value)}
                                    >
                                        <option value="">{t('wizard.stepModelConfig.autoDetect')}</option>
                                        {getProviderOptions(config.type).map(provider => (
                                            <option key={provider.value} value={provider.value}>{provider.label}</option>
                                        ))}
                                    </select>
                                    {config.model_provider === 'ollama' && (
                                        <p className="model-field__hint">
                                            {t(isLocalOllamaUrl(config.url) ? 'wizard.stepModelConfig.ollamaHint' : 'wizard.stepModelConfig.ollamaRemoteHint')}{' '}
                                            <button type="button" className="help-article__link help-article__link-button" onClick={() => setHelpOpen(true)}>
                                                {t('wizard.stepModelConfig.ollamaHelpLink')}
                                            </button>
                                        </p>
                                    )}
                                    {config.type === 'clip' && (
                                        <p className="model-field__hint">
                                            {t('wizard.stepModelConfig.remoteClipHint')}
                                        </p>
                                    )}
                                    {config.model_provider === 'deepl' && (
                                        <p className="model-field__hint">{t('wizard.stepModelConfig.deepLHint')}</p>
                                    )}
                                </div>
                            )}

                            <div className="model-field">
                                <label className="model-field__label" htmlFor={`model-${config.type}-name`}>{t('wizard.stepModelConfig.modelName')}</label>
                                <input
                                    id={`model-${config.type}-name`}
                                    className="model-field__input"
                                    value={config.model_name}
                                    onChange={e => handleChange(config.type, 'model_name', e.target.value)}
                                    placeholder={config.mode === 'local'
                                        ? t('wizard.stepModelConfig.localPlaceholder')
                                        : config.model_provider === 'ollama'
                                            ? getModelSuggestions('ollama', config.type)[0] ?? ''
                                        : t('wizard.stepModelConfig.remotePlaceholder')
                                    }
                                />
                                {config.mode === 'remote' && config.model_provider && (() => {
                                    const suggestions = getModelSuggestions(config.model_provider, config.type)
                                    if (!suggestions.length) return null
                                    return (
                                        <div className="model-suggestions">
                                            <span className="model-suggestions__label">{t('wizard.stepModelConfig.suggestions')}</span>
                                            {suggestions.map(name => (
                                                <button
                                                    key={name}
                                                    className="model-suggestions__chip"
                                                    type="button"
                                                    onClick={() => handleChange(config.type, 'model_name', name)}
                                                >
                                                    {name}
                                                </button>
                                            ))}
                                        </div>
                                    )
                                })()}
                            </div>

                            {config.mode === 'remote' && (
                                <div className="model-card__remote">
                                    <div className="model-field">
                                        <label className="model-field__label" htmlFor={`model-${config.type}-url`}>
                                            {config.model_provider === 'ollama'
                                                ? t('wizard.stepModelConfig.ollamaUrl')
                                                : t('wizard.stepModelConfig.baseUrl')}
                                        </label>
                                        <input
                                            id={`model-${config.type}-url`}
                                            className="model-field__input"
                                            value={config.url || ''}
                                            onChange={e => handleChange(config.type, 'url', e.target.value)}
                                            placeholder={config.model_provider === 'ollama' ? 'http://localhost:11434' : 'https://api.openai.com/v1'}
                                        />
                                    </div>

                                    {providerRequiresApiKey(config.model_provider) && config.model_provider !== 'google_genai' && (
                                        <div className="model-field">
                                            <label className="model-field__label" htmlFor={`model-${config.type}-api-key`}>{t('wizard.stepModelConfig.apiKeyRequired')}</label>
                                            <input
                                                id={`model-${config.type}-api-key`}
                                                className="model-field__input"
                                                type="password"
                                                value={config.api_key || ''}
                                                onChange={e => handleChange(config.type, 'api_key', e.target.value)}
                                                placeholder="sk-…"
                                            />
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {config.type === 'embedding' && (
                            <div className="model-field">
                                <label className="model-field__label" htmlFor={`model-${config.type}-similarity`}>{t('wizard.stepModelConfig.similarityThreshold')}</label>
                                <input
                                    id={`model-${config.type}-similarity`}
                                    className="model-field__input"
                                    type="number"
                                    step="0.01"
                                    min="0.1"
                                    max="2.0"
                                    value={config.similarity_limit ?? ''}
                                    onChange={e => handleChange(config.type, 'similarity_limit', e.target.value)}
                                    placeholder="auto (scaled by dimension)"
                                />
                                <p className="model-field__hint">
                                    {t('wizard.stepModelConfig.similarityHint')}
                                </p>
                            </div>
                        )}
                        {config.type === 'translator' && isLocalNllb && (
                            licenseNotice
                        )}
                    </div>
                ))}
            </div>}
            {showEgressWarning && (
                <section className="wizard-notice wizard-notice--warning wizard-egress-warning" aria-labelledby="wizard-egress-warning-title">
                    <h3 id="wizard-egress-warning-title">{t('wizard.stepModelConfig.egressWarningTitle')}</h3>
                    <p>{t('wizard.stepModelConfig.egressWarningIntro')}</p>
                    <ul>
                        <li>{t('wizard.stepModelConfig.egressSceneDescriptions')}</li>
                        <li>{t('wizard.stepModelConfig.egressTags')}</li>
                        <li>{t('wizard.stepModelConfig.egressOcrText')}</li>
                        <li>{t('wizard.stepModelConfig.egressCaptureDates')}</li>
                        <li>{t('wizard.stepModelConfig.egressGpsCoordinates')}</li>
                        <li>{t('wizard.stepModelConfig.egressFilePaths')}</li>
                    </ul>
                    {hasRemoteOcr
                        ? <p>{t('wizard.stepModelConfig.remoteOcrImageNotice')}</p>
                        : remoteImageRoles.length > 0
                            ? <p>{t('wizard.stepModelConfig.remotePhotoImageNotice')}</p>
                            : <p>{t('wizard.stepModelConfig.photoPixelsStayLocal')}</p>}
                    <label className="wizard-choice">
                        <input
                            type="checkbox"
                            checked={egressAcknowledged}
                            onChange={event => setAcknowledgedEgressFingerprint(event.currentTarget.checked ? egressFingerprint : null)}
                        />
                        <span>{t('wizard.stepModelConfig.egressAcknowledgement')}</span>
                    </label>
                </section>
            )}
            {!compact && <PrivacyWarning />}
            </div>

            </div>
            {error && <div className="models-page__error wizard-model-setup__error" role="alert">{error}</div>}
            {(!compact || manualAction || error) && <div className={compact ? "wizard-actions wizard-model-setup__actions" : "wizard-actions"}>
                <button
                    className="wizard-btn wizard-btn--primary"
                    onClick={handleContinue}
                    disabled={configs.length === 0 || saving || (showEgressWarning && !egressAcknowledged)}
                >
                    {saving ? t('wizard.stepModelConfig.saving') : t('wizard.stepModelConfig.continueButton')}
                </button>
            </div>}
            {helpOpen && <OllamaHelpDialog onClose={() => setHelpOpen(false)} />}
            {geminiHelpOpen && <GeminiHelpDialog onClose={() => setGeminiHelpOpen(false)} />}
        </div>
    )
}
