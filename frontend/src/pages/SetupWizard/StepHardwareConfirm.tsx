import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { MINIMUM_COMFORTABLE_RAM_GB, type PrivacyPreference } from './presets'
import type { SetupHardwareSnapshot } from '@/types/electron'

function platformLabelKey(platform: string): string {
    switch (platform) {
        case 'darwin': return 'wizard.hardware.platform.darwin'
        case 'win32': return 'wizard.hardware.platform.win32'
        case 'linux': return 'wizard.hardware.platform.linux'
        default: return 'wizard.hardware.platform.unknown'
    }
}

export function StepHardwareConfirm({ onConfirm, onBack, privacyPreference }: {
    onConfirm: (hardware: SetupHardwareSnapshot) => void
    onBack: () => void
    privacyPreference: PrivacyPreference | null
}) {
    const { t } = useTranslation()
    const [hardware, setHardware] = useState<SetupHardwareSnapshot | null>(null)
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        let active = true
        setHardware(null)
        setError('')
        window.electronAPI.getSetupHardware().then(snapshot => {
            if (active) setHardware(snapshot)
        }).catch(() => {
            if (active) setError(t('wizard.hardware.error'))
        })
        return () => { active = false }
    }, [attempt, t])

    const formatMemory = () => {
        if (hardware?.ramGb == null) return t('wizard.hardware.unknown')
        return `${hardware.ramGb} GB`
    }

    return (
        <div className="wizard-step wizard-hardware-confirm">
            <h1>{t('wizard.hardware.title')}</h1>
            <p className="wizard-subtitle">{t('wizard.hardware.subtitle')}</p>
            {error && <p className="wizard-error" role="alert">{error}</p>}
            {!hardware && !error && <p role="status">{t('wizard.hardware.detecting')}</p>}
            {hardware && (
                <dl className="wizard-hardware-list">
                    <div><dt>{t('wizard.hardware.platformLabel')}</dt><dd>{t(platformLabelKey(hardware.platform))}</dd></div>
                    <div><dt>{t('wizard.hardware.memory')}</dt><dd>{formatMemory()}</dd></div>
                    <div><dt>{t('wizard.hardware.graphics')}</dt><dd>{hardware.gpu || t('wizard.hardware.notDetected')}</dd></div>
                    <div>
                        <dt>{t('wizard.hardware.ollama')}</dt>
                        <dd>
                            {hardware.ollamaAvailable
                                ? t('wizard.hardware.ollamaDetected', { count: hardware.ollamaModels.length })
                                : t('wizard.hardware.ollamaNotDetected')}
                        </dd>
                    </div>
                </dl>
            )}
            {hardware && privacyPreference === 'local_only' && hardware.ramGb !== null && hardware.ramGb < MINIMUM_COMFORTABLE_RAM_GB && (
                <div className="wizard-notice wizard-notice--warning">
                    <p>{t('wizard.hardware.lowRamLocalNotice')}</p>
                    <Link className="wizard-inline-link" to="/help/local-ollama">
                        {t('wizard.hardware.learnOllama')}
                    </Link>
                </div>
            )}
            <p className="wizard-hardware-note">{t('wizard.hardware.confirmHint')}</p>
            <div className="wizard-actions">
                <button className="wizard-btn wizard-btn--secondary" onClick={onBack}>{t('wizard.hardware.back')}</button>
                <button className="wizard-btn wizard-btn--secondary" onClick={() => setAttempt(value => value + 1)} disabled={!hardware && !error}>
                    {t('wizard.hardware.retry')}
                </button>
                <button className="wizard-btn wizard-btn--primary" disabled={!hardware} onClick={() => hardware && onConfirm(hardware)}>
                    {t('wizard.hardware.confirm')}
                </button>
            </div>
        </div>
    )
}
