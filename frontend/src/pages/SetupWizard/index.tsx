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

type Step = 'language' | 'welcome' | 'questions' | 'hardware' | 'preset' | 'install-deps' | 'init-db' | 'model-config' | 'folders' | 'downloading' | 'done'

const STEP_ORDER: Step[] = ['language', 'welcome', 'questions', 'hardware', 'preset', 'install-deps', 'init-db', 'model-config', 'folders', 'downloading', 'done']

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

export function SetupWizard({ onComplete }: Props) {
    const { t, i18n } = useTranslation()
    const [step, setStep] = useState<Step>('language')
    const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set())
    const [ollamaModels, setOllamaModels] = useState<Array<{ name: string; url?: string }>>([])
    const [selectedLanguage, setSelectedLanguage] = useState(i18n.language ?? 'en')
    const [guidedAnswers, setGuidedAnswers] = useState<GuidedSetupAnswers | null>(null)
    const [hardware, setHardware] = useState<SetupHardwareSnapshot | null>(null)
    const [selectedPresetId, setSelectedPresetId] = useState<PresetId | null>(null)
    const [hybridChatPlacement, setHybridChatPlacement] = useState<HybridChatPlacement | null>(null)
    const [reviewConfigs, setReviewConfigs] = useState<ModelConfig[] | null>(null)
    const [folderWorkflowDraft, setFolderWorkflowDraft] = useState<FolderWorkflowDraft | undefined>()

    const advance = (to: Step) => setStep(to)

    const currentIndex = STEP_ORDER.indexOf(step)

    // Models not selected for local download → written as *_MODE=remote in .env
    const skippedModels = MODELS
        .filter(m => !selectedModels.has(m.id))
        .map(m => m.id)

    const handleModelConfigDone = (configs: ModelConfig[]) => {
        setReviewConfigs(configs)
        const localIds = new Set(
            configs
                .filter(c => c.mode === 'local')
                .map(c => dbTypeToModelId(c.type))
        )
        // Downloadable = models that exist in the MODELS download list AND are local
        const downloadable = new Set(MODELS.filter(m => localIds.has(m.id)).map(m => m.id))
        setSelectedModels(downloadable)
        const ollama = configs
            .filter(c => c.mode === 'remote' && c.model_provider === 'ollama' && c.model_name.trim() && isLocalOllamaUrl(c.url))
            .map(c => ({ name: c.model_name.trim(), url: c.url }))
        setOllamaModels(ollama)

        advance('folders')
    }

    const handleFoldersDone = () => {
        advance(selectedModels.size === 0 && ollamaModels.length === 0 ? 'done' : 'downloading')
    }

    return (
        <div className="wizard-container" data-selected-preset={selectedPresetId ?? undefined}>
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
                {step === 'language' && (
                    <StepLanguage onContinue={(lang) => { setSelectedLanguage(lang); advance('welcome') }} />
                )}
                {step === 'welcome' && (
                    <StepWelcome onContinue={() => advance('questions')} />
                )}
                {step === 'questions' && (
                    <StepPresetQuestions
                        initialAnswers={guidedAnswers}
                        onContinue={(answers) => { setGuidedAnswers(answers); advance('hardware') }}
                        onBack={() => advance('welcome')}
                    />
                )}
                {step === 'hardware' && (
                    <StepHardwareConfirm
                        privacyPreference={guidedAnswers?.privacy ?? null}
                        onConfirm={(detectedHardware) => { setHardware(detectedHardware); advance('preset') }}
                        onBack={() => advance('questions')}
                    />
                )}
                {step === 'preset' && guidedAnswers && hardware && (
                    <StepPresetChoice
                        answers={guidedAnswers}
                        hardware={hardware}
                        chatPlacement={hybridChatPlacement}
                        onChatPlacementChange={setHybridChatPlacement}
                        onSelect={(presetId, chatPlacement) => {
                            setSelectedPresetId(presetId)
                            setHybridChatPlacement(presetId === 'hybrid' ? chatPlacement ?? null : null)
                            advance('install-deps')
                        }}
                        onBack={() => advance('hardware')}
                    />
                )}
                {step === 'install-deps' && (
                    <StepInstallDeps onDone={() => advance('init-db')} />
                )}
                {step === 'init-db' && (
                    <StepInitDb onDone={() => advance('model-config')} />
                )}
                {step === 'model-config' && (
                    <StepModelConfig
                        onDone={handleModelConfigDone}
                        selectedPresetId={selectedPresetId}
                        guidedAnswers={guidedAnswers}
                        hardware={hardware}
                        chatPlacement={hybridChatPlacement ?? undefined}
                        initialConfigs={reviewConfigs}
                    />
                )}
                {step === 'folders' && (
                    <StepFolderWorkflow
                        initialDraft={folderWorkflowDraft}
                        onDraftChange={setFolderWorkflowDraft}
                        onContinue={handleFoldersDone}
                        onBack={() => advance('model-config')}
                    />
                )}
                {step === 'downloading' && (
                    <StepDownloading
                        selectedModels={selectedModels}
                        ollamaModels={ollamaModels}
                        onDone={() => advance('done')}
                        onBack={() => advance('model-config')}
                    />
                )}
                {step === 'done' && (
                    <StepDone
                        skippedModels={skippedModels}
                        selectedLanguage={selectedLanguage}
                        onComplete={onComplete}
                    />
                )}
            </div>
        </div>
    )
}
