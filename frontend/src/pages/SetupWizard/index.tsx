import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StepLanguage } from './StepLanguage'
import { StepWelcome } from './StepWelcome'
import { StepInstallDeps } from './StepInstallDeps'
import { StepInitDb } from './StepInitDb'
import { StepModelConfig } from './StepModelConfig'
import { StepDownloading } from './StepDownloading'
import { StepDone } from './StepDone'
import { StepPresetQuestions, type GuidedSetupAnswers } from './StepPresetQuestions'
import { StepHardwareConfirm } from './StepHardwareConfirm'
import { StepPresetChoice } from './StepPresetChoice'
import { StepFolderWorkflow, type FolderWorkflowDraft } from './StepFolderWorkflow'
import type { SetupHardwareSnapshot } from '@/types/electron'
import type { HybridChatPlacement, PresetId } from './presets'
import { MODELS } from './models'
import { isLocalOllamaUrl } from '@/utils/modelProviderOptions'
import icon from '../../assets/icon.png'
import './SetupWizard.css'

type Step = 'paused' | 'language' | 'welcome' | 'questions' | 'hardware' | 'preset' | 'install-deps' | 'init-db' | 'model-config' | 'folders' | 'downloading' | 'done'

const STEP_ORDER: Step[] = ['language', 'welcome', 'hardware', 'questions', 'preset', 'install-deps', 'init-db', 'model-config', 'downloading', 'folders', 'done']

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

// DB type 'translator' maps to models.ts id 'translation'
function dbTypeToModelId(dbType: string): string {
    if (dbType === 'translator') return 'translation'
    return dbType
}

interface Props {
    onComplete: () => void
}

const CHECKPOINT_KEY = 'photorag.setup.local-checkpoint'

function readLocalCheckpoint(): GuidedSetupAnswers | null {
    try {
        const raw = localStorage.getItem(CHECKPOINT_KEY)
        if (!raw) return null
        const saved = JSON.parse(raw)
        if (saved?.privacy !== 'local_only' && saved?.privacy !== 'derived_text_cloud') return null
        const availableApiKeys = ['openai', 'google_genai', 'anthropic', 'deepl'] as const
        const keys = saved.privacy === 'derived_text_cloud' && Array.isArray(saved.availableApiKeys)
            ? availableApiKeys.filter(key => saved.availableApiKeys.includes(key)) : []
        return {
            privacy: saved.privacy,
            availableApiKeys: keys,
            providerSelection: keys.length ? 'selected' : saved.providerSelection === 'none' ? 'none' : 'later',
        }
    } catch {
        return null
    }
}

export function SetupWizard({ onComplete }: Props) {
    const { t, i18n } = useTranslation()
    const [checkpoint, setCheckpoint] = useState(readLocalCheckpoint)
    const [step, setStep] = useState<Step>(checkpoint ? 'hardware' : 'language')
    const [checkpointError, setCheckpointError] = useState(false)
    const [localModelIds, setLocalModelIds] = useState<Set<string>>(new Set())
    const [savedModelNames, setSavedModelNames] = useState<Record<string, string>>({})
    const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set())
    const [ollamaModels, setOllamaModels] = useState<Array<{ name: string; url?: string }>>([])
    const [selectedLanguage, setSelectedLanguage] = useState(i18n.language ?? 'en')
    const [guidedAnswers, setGuidedAnswers] = useState<GuidedSetupAnswers | null>(checkpoint)
    const [ollamaImageStatus, setOllamaImageStatus] = useState<'ready' | 'failed' | null>(null)
    const [hardware, setHardware] = useState<SetupHardwareSnapshot | null>(null)
    const [selectedPresetId, setSelectedPresetId] = useState<PresetId | null>(null)
    const [hybridChatPlacement, setHybridChatPlacement] = useState<HybridChatPlacement | null>(null)
    const [databaseReady, setDatabaseReady] = useState(false)
    const [folderWorkflowDraft, setFolderWorkflowDraft] = useState<FolderWorkflowDraft | undefined>()

    const advance = (to: Step) => setStep(to)

    const pauseSetup = () => {
        if (!guidedAnswers || guidedAnswers.privacy === 'cloud_ok') return
        try {
            localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(guidedAnswers))
            setCheckpoint(guidedAnswers)
            setCheckpointError(false)
            advance('paused')
        } catch {
            setCheckpointError(true)
        }
    }

    const currentIndex = STEP_ORDER.indexOf(step)

    // Legacy mode stubs only apply to roles that are configured remotely.
    const skippedModels = MODELS
        .filter(m => !localModelIds.has(m.id))
        .map(m => m.id)

    const handleModelConfigDone = (configs: ModelConfig[]) => {
        const localIds = new Set(
            configs
                .filter(c => c.mode === 'local')
                .map(c => dbTypeToModelId(c.type))
        )
        setLocalModelIds(localIds)
        // Built-in chat loads on first use. It is not needed to process photos.
        const downloadable = new Set(MODELS.filter(m => m.id !== 'chat' && localIds.has(m.id)).map(m => m.id))
        setSelectedModels(downloadable)
        setSavedModelNames(Object.fromEntries(configs
            .filter(config => config.mode === 'local' && ['vision', 'embedding', 'translator', 'chat'].includes(config.type))
            .map(config => [dbTypeToModelId(config.type), config.model_name])))
        const ollama = configs
            .filter(c => c.type !== 'chat' && c.mode === 'remote' && c.model_provider === 'ollama' && c.model_name.trim() && isLocalOllamaUrl(c.url))
            .map(c => ({ name: c.model_name.trim(), url: c.url }))
        setOllamaModels(ollama)

        advance(downloadable.size || ollama.length ? 'downloading' : 'folders')
    }

    const handleFoldersDone = () => {
        advance('done')
    }

    return (
        <div className={(step === 'folders' || step === 'model-config' || step === 'preset' || step === 'questions') ? 'wizard-container wizard-container--bounded' : 'wizard-container'} data-selected-preset={selectedPresetId ?? undefined}>
            <div className="wizard-logo">
                <img src={icon} alt="PhotoRAG" className="wizard-logo__img" />
                <span className="wizard-logo__name">PhotoRAG</span>
            </div>
            <div className="wizard-stepper">
                {STEP_ORDER.map((s, i) => (
                    <div
                        key={s}
                        className={[
                            'wizard-stepper__dot',
                            i < currentIndex ? 'wizard-stepper__dot--done' : '',
                            i === currentIndex ? 'wizard-stepper__dot--active' : '',
                        ].join(' ')}
                        title={t(`wizard.steps.${s}`)}
                    />
                ))}
            </div>

            <div className="wizard-content">
                {checkpointError && <p role="alert">{t('wizard.presetSelection.checkpointError')}</p>}
                {step === 'paused' && (
                    <div className="wizard-step">
                        <h1>{t('wizard.presetSelection.setupPaused')}</h1>
                        <p>{t('wizard.presetSelection.setupPausedBody')}</p>
                        <button type="button" className="wizard-btn wizard-btn--primary" onClick={() => advance('hardware')}>
                            {t('wizard.presetSelection.resumeSetup')}
                        </button>
                    </div>
                )}
                {step === 'language' && (
                    <StepLanguage onContinue={(lang) => { setSelectedLanguage(lang); advance('welcome') }} />
                )}
                {step === 'welcome' && (
                    <StepWelcome onContinue={() => advance('hardware')} />
                )}
                {step === 'questions' && (
                    <StepPresetQuestions
                        initialAnswers={guidedAnswers}
                        localPhotosBlocked={!!guidedAnswers && hardware?.platform === 'win32' && (!hardware.ollamaAvailable || ollamaImageStatus === 'failed')}
                        onRetryLocal={() => advance('preset')}
                        onContinue={(answers) => { setGuidedAnswers(answers); advance('preset') }}
                        onBack={() => advance('hardware')}
                    />
                )}
                {step === 'hardware' && (
                    <StepHardwareConfirm
                        privacyPreference={null}
                        onConfirm={(detectedHardware) => { setHardware(detectedHardware); setOllamaImageStatus(null); advance(checkpoint ? 'preset' : 'questions') }}
                        onBack={() => advance('welcome')}
                    />
                )}
                {step === 'preset' && guidedAnswers && hardware && (
                    <StepPresetChoice
                        onPause={pauseSetup}
                        ollamaImageReady={ollamaImageStatus === 'ready'}
                        onCheckOllamaImage={async () => {
                            const result = await window.electronAPI.checkSetupOllamaImage()
                            setOllamaImageStatus(result)
                            return result
                        }}
                        onHardwareRecheck={async () => {
                            setOllamaImageStatus(null)
                            setHardware(await window.electronAPI.getSetupHardware())
                        }}
                        answers={guidedAnswers}
                        hardware={hardware}
                        chatPlacement={hybridChatPlacement}
                        onChatPlacementChange={setHybridChatPlacement}
                        onSelect={(presetId, chatPlacement) => {
                            setSelectedPresetId(presetId)
                            setHybridChatPlacement(presetId === 'hybrid' ? chatPlacement ?? null : null)
                            advance(databaseReady ? 'model-config' : 'install-deps')
                        }}
                        onBack={() => advance('questions')}
                    />
                )}
                {step === 'install-deps' && (
                    <StepInstallDeps onDone={() => advance('init-db')} />
                )}
                {step === 'init-db' && (
                    <StepInitDb onDone={() => { setDatabaseReady(true); advance('model-config') }} />
                )}
                {step === 'model-config' && (
                    <StepModelConfig
                        compact
                        onDone={handleModelConfigDone}
                        selectedPresetId={selectedPresetId}
                        guidedAnswers={guidedAnswers}
                        hardware={hardware}
                        chatPlacement={hybridChatPlacement ?? undefined}
                    />
                )}
                {step === 'folders' && (
                    <StepFolderWorkflow
                        initialDraft={folderWorkflowDraft}
                        onDraftChange={setFolderWorkflowDraft}
                        onContinue={handleFoldersDone}
                        onBack={() => advance('preset')}
                    />
                )}
                {step === 'downloading' && (
                    <StepDownloading
                        selectedModels={selectedModels}
                        savedModelNames={savedModelNames}
                        ollamaModels={ollamaModels}
                        onDone={() => advance('folders')}
                        onBack={() => advance('preset')}
                    />
                )}
                {step === 'done' && (
                    <StepDone
                        skippedModels={skippedModels}
                        selectedLanguage={selectedLanguage}
                        onComplete={() => {
                            try { localStorage.removeItem(CHECKPOINT_KEY) } catch { /* Setup is already complete. */ }
                            onComplete()
                        }}
                    />
                )}
            </div>
        </div>
    )
}
