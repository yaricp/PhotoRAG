import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { OllamaHelpDialog } from '@/components/ui/OllamaHelpDialog'
import type { SetupHardwareSnapshot } from '@/types/electron'
import type { GuidedSetupAnswers } from './StepPresetQuestions'
import { getAvailablePresets, isPresetUsableOnHardware, recommendPreset, type HybridChatPlacement, type PresetDefinition, type PresetId } from './presets'

function presetPlacementKey(preset: PresetDefinition): string {
    if (preset.id === 'hybrid') return 'wizard.presetSelection.placement.hybrid'
    if (preset.id === 'local-ollama') return 'wizard.presetSelection.placement.ollama'
    if (preset.textEgressWarning) return 'wizard.presetSelection.placement.cloud'
    return 'wizard.presetSelection.placement.local'
}

export function StepPresetChoice({
    answers,
    hardware,
    onSelect,
    onBack,
    chatPlacement,
    onChatPlacementChange,
}: {
    answers: GuidedSetupAnswers
    hardware: SetupHardwareSnapshot
    onSelect: (presetId: PresetId, chatPlacement?: HybridChatPlacement) => void
    onBack: () => void
    chatPlacement?: HybridChatPlacement | null
    onChatPlacementChange?: (chatPlacement: HybridChatPlacement) => void
}) {
    const { t } = useTranslation()
    const [helpOpen, setHelpOpen] = useState(false)
    const [uncontrolledChatPlacement, setUncontrolledChatPlacement] = useState<HybridChatPlacement | null>(null)
    const hybridChatPlacement = chatPlacement ?? uncontrolledChatPlacement
    const selectChatPlacement = (value: HybridChatPlacement) => {
        setUncontrolledChatPlacement(value)
        onChatPlacementChange?.(value)
    }
    const recommendation = useMemo(() => recommendPreset(answers, hardware), [answers, hardware])
    const presets = getAvailablePresets(hardware.platform)
    const recommended = presets.find(preset => preset.id === recommendation.presetId)
    const windowsLocalUnavailable = answers.privacy === 'local_only' && hardware.platform === 'win32' && !hardware.ollamaAvailable
    const comparisonPresets = recommended ? presets.filter(preset => preset.id !== recommended.id) : presets
    const guidanceKey = recommendation.guidance ?? 'no-match'

    const selectButton = (preset: PresetDefinition, primary = false) => (
        <button
            type="button"
            className={`wizard-btn ${primary ? 'wizard-btn--primary' : 'wizard-btn--secondary'}`}
            disabled={!isPresetUsableOnHardware(preset, hardware) || (preset.id === 'hybrid' && hybridChatPlacement === null)}
            onClick={() => onSelect(preset.id, preset.id === 'hybrid' ? hybridChatPlacement ?? undefined : undefined)}
        >
            {t('wizard.presetSelection.choose', { name: t(preset.titleKey) })}
        </button>
    )

    const hybridChatChoice = (preset: PresetDefinition) => preset.id === 'hybrid' ? (
        <fieldset className="wizard-question wizard-hybrid-chat-choice">
            <legend>{t('wizard.presetSelection.hybridChatTitle')}</legend>
            <label className="wizard-choice">
                <input
                    type="radio"
                    name="hybrid-chat-placement"
                    value="local"
                    checked={hybridChatPlacement === 'local'}
                    onChange={() => selectChatPlacement('local')}
                />
                <span>{t('wizard.presetSelection.hybridChatLocal')}</span>
            </label>
            <label className="wizard-choice">
                <input
                    type="radio"
                    name="hybrid-chat-placement"
                    value="cloud"
                    checked={hybridChatPlacement === 'cloud'}
                    onChange={() => selectChatPlacement('cloud')}
                />
                <span>{t('wizard.presetSelection.hybridChatCloud')}</span>
            </label>
        </fieldset>
    ) : null

    return (
        <div className="wizard-step wizard-preset-choice">
            <h1>{t('wizard.presetSelection.title')}</h1>
            <p className="wizard-subtitle">{t('wizard.presetSelection.subtitle')}</p>

            {windowsLocalUnavailable && (
                <div className="wizard-notice wizard-notice--warning">
                    <p>{t('wizard.presetSelection.windowsLocalNotice')}</p>
                    <button type="button" className="wizard-inline-link" onClick={() => setHelpOpen(true)}>
                        {t('wizard.presetSelection.installOllama')}
                    </button>
                </div>
            )}
            {recommended ? (
                <section className="wizard-recommended-card" aria-label={t('wizard.presetSelection.recommendation')}>
                    <p className="wizard-recommended-card__eyebrow">{t('wizard.presetSelection.recommendation')}</p>
                    <h2>{t(recommended.titleKey)}</h2>
                    <p>{t(recommended.descriptionKey)}</p>
                    {recommended.warningKey && <p className="wizard-notice wizard-notice--warning" role="note">{t(recommended.warningKey)}</p>}
                    <p className="wizard-preset-placement">{t(presetPlacementKey(recommended))}</p>
                    {hybridChatChoice(recommended)}
                    {selectButton(recommended, true)}
                </section>
            ) : (
                <section className="wizard-recommended-card wizard-recommended-card--empty" aria-label={t('wizard.presetSelection.recommendation')}>
                    <p className="wizard-recommended-card__eyebrow">{t('wizard.presetSelection.recommendation')}</p>
                    <p>{t(`wizard.presetSelection.guidance.${guidanceKey}`)}</p>
                    <p className="wizard-preset-placement">{t('wizard.presetSelection.cloudChoiceNote')}</p>
                </section>
            )}

            <details className="wizard-preset-comparison">
                <summary>{t('wizard.presetSelection.compare')}</summary>
                <div className="wizard-preset-comparison__list">
                    {comparisonPresets.map(preset => {
                        const usable = isPresetUsableOnHardware(preset, hardware)
                        const hybridNeedsOllama = preset.id === 'hybrid' && hardware.platform === 'win32' && !hardware.ollamaAvailable
                        const needsOllama = !hardware.ollamaAvailable && (preset.requiresOllama || hybridNeedsOllama)
                        const needsMoreRam = !usable && preset.minimumRamGb !== undefined && (hardware.ramGb === null || hardware.ramGb < preset.minimumRamGb)
                        return (
                            <article className="wizard-preset-option" key={preset.id}>
                                <div>
                                    <h3>{t(preset.titleKey)}</h3>
                                    <p>{t(preset.descriptionKey)}</p>
                                    {preset.warningKey && <p className="wizard-notice wizard-notice--warning" role="note">{t(preset.warningKey)}</p>}
                                    <p className="wizard-preset-placement">{t(presetPlacementKey(preset))}</p>
                                    {needsOllama && hybridNeedsOllama
                                        ? <p>{t('wizard.presetSelection.hybridOllamaRequired')}</p>
                                        : needsOllama && <p>{t('wizard.presetSelection.ollamaRequired')}</p>}
                                    {needsMoreRam && <p>{t('wizard.presetSelection.ramRequired', { ram: preset.minimumRamGb })}</p>}
                                    {hybridChatChoice(preset)}
                                </div>
                                <div className="wizard-preset-option__actions">
                                    {selectButton(preset)}
                                    {needsOllama && <button type="button" className="wizard-btn wizard-btn--secondary" onClick={() => setHelpOpen(true)}>
                                        {t('wizard.presetSelection.installOllama')}
                                    </button>}
                                </div>
                            </article>
                        )
                    })}
                </div>
            </details>

            <div className="wizard-actions">
                <button className="wizard-btn wizard-btn--secondary" onClick={onBack}>{t('wizard.presetSelection.back')}</button>
            </div>
            {helpOpen && <OllamaHelpDialog onClose={() => setHelpOpen(false)} />}
        </div>
    )
}
