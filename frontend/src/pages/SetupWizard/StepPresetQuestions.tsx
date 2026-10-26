import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ApiKeyProvider, PresetAnswers, PrivacyPreference, UsagePurpose } from './presets'

export type GuidedSetupAnswers = PresetAnswers & {
    providerSelection: 'selected' | 'none' | 'later'
}

const API_KEY_PROVIDERS: Array<{ id: ApiKeyProvider; labelKey: string }> = [
    { id: 'openai', labelKey: 'wizard.presetQuestions.providers.openai' },
    { id: 'google_genai', labelKey: 'wizard.presetQuestions.providers.google' },
    { id: 'anthropic', labelKey: 'wizard.presetQuestions.providers.anthropic' },
    { id: 'deepl', labelKey: 'wizard.presetQuestions.providers.deepl' },
]

export function StepPresetQuestions({
    onContinue,
    onBack,
    initialAnswers,
}: {
    onContinue: (answers: GuidedSetupAnswers) => void
    onBack: () => void
    initialAnswers?: GuidedSetupAnswers | null
}) {
    const { t } = useTranslation()
    const [privacy, setPrivacy] = useState<PrivacyPreference | ''>(initialAnswers?.privacy ?? '')
    const [purpose, setPurpose] = useState<UsagePurpose | ''>(initialAnswers?.purpose ?? '')
    const [availableApiKeys, setAvailableApiKeys] = useState<ApiKeyProvider[]>(initialAnswers?.availableApiKeys ?? [])
    const [providerSelection, setProviderSelection] = useState<GuidedSetupAnswers['providerSelection']>(initialAnswers?.providerSelection ?? 'later')

    const toggleProvider = (provider: ApiKeyProvider, checked: boolean) => {
        const selected = new Set(availableApiKeys)
        if (checked) selected.add(provider)
        else selected.delete(provider)
        setAvailableApiKeys([...selected])
        setProviderSelection(selected.size > 0 ? 'selected' : 'none')
    }

    const chooseNoProviders = (choice: 'none' | 'later') => {
        setProviderSelection(choice)
        setAvailableApiKeys([])
    }

    const choosePrivacy = (value: PrivacyPreference) => {
        setPrivacy(value)
        if (value === 'local_only') {
            setAvailableApiKeys([])
            setProviderSelection('none')
        }
    }

    const canContinue = privacy !== '' && purpose !== ''

    return (
        <div className="wizard-step wizard-guided-questions">
            <h1>{t('wizard.presetQuestions.title')}</h1>
            <p className="wizard-subtitle">{t('wizard.presetQuestions.subtitle')}</p>

            <fieldset className="wizard-question">
                <legend>{t('wizard.presetQuestions.privacyTitle')}</legend>
                <label className="wizard-choice">
                    <input type="radio" name="privacy" value="local_only" checked={privacy === 'local_only'} onChange={() => choosePrivacy('local_only')} />
                    <span>{t('wizard.presetQuestions.privacy.local')}</span>
                </label>
                <label className="wizard-choice">
                    <input type="radio" name="privacy" value="derived_text_cloud" checked={privacy === 'derived_text_cloud'} onChange={() => choosePrivacy('derived_text_cloud')} />
                    <span>{t('wizard.presetQuestions.privacy.derivedText')}</span>
                </label>
                <label className="wizard-choice">
                    <input type="radio" name="privacy" value="cloud_ok" checked={privacy === 'cloud_ok'} onChange={() => choosePrivacy('cloud_ok')} />
                    <span>{t('wizard.presetQuestions.privacy.cloud')}</span>
                </label>
            </fieldset>

            {(privacy === 'derived_text_cloud' || privacy === 'cloud_ok') && <fieldset className="wizard-question">
                <legend>{t('wizard.presetQuestions.providersTitle')}</legend>
                <p className="wizard-question__hint">{t('wizard.presetQuestions.providersHint')}</p>
                {API_KEY_PROVIDERS.map(provider => (
                    <label className="wizard-choice" key={provider.id}>
                        <input
                            type="checkbox"
                            checked={availableApiKeys.includes(provider.id)}
                            onChange={event => toggleProvider(provider.id, event.currentTarget.checked)}
                        />
                        <span>{t(provider.labelKey)}</span>
                    </label>
                ))}
                <div className="wizard-provider-later">
                    <button type="button" className={`wizard-choice-button${providerSelection === 'none' ? ' wizard-choice-button--selected' : ''}`} aria-pressed={providerSelection === 'none'} onClick={() => chooseNoProviders('none')}>
                        {t('wizard.presetQuestions.providers.none')}
                    </button>
                    <button type="button" className={`wizard-choice-button${providerSelection === 'later' ? ' wizard-choice-button--selected' : ''}`} aria-pressed={providerSelection === 'later'} onClick={() => chooseNoProviders('later')}>
                        {t('wizard.presetQuestions.providers.later')}
                    </button>
                </div>
            </fieldset>}

            <fieldset className="wizard-question">
                <legend>{t('wizard.presetQuestions.purposeTitle')}</legend>
                {(['personal', 'documents', 'work', 'mixed'] as const).map(value => (
                    <label className="wizard-choice" key={value}>
                        <input type="radio" name="purpose" value={value} checked={purpose === value} onChange={() => setPurpose(value)} />
                        <span>{t(`wizard.presetQuestions.purpose.${value}`)}</span>
                    </label>
                ))}
            </fieldset>

            <div className="wizard-actions">
                <button className="wizard-btn wizard-btn--secondary" onClick={onBack}>{t('wizard.presetQuestions.back')}</button>
                <button
                    className="wizard-btn wizard-btn--primary"
                    disabled={!canContinue}
                    onClick={() => {
                        if (privacy && purpose) onContinue({ privacy, purpose, availableApiKeys, providerSelection })
                    }}
                >
                    {t('wizard.presetQuestions.continue')}
                </button>
            </div>
        </div>
    )
}
