import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface Props {
    onDone: () => void
}

interface InstallProgress {
    line: string
    percent: number
    phase?: string
    installedCount?: number
    totalCount?: number
    latestInstalled?: string
    latestPackage?: string
}

export function StepInstallDeps({ onDone }: Props) {
    const { t } = useTranslation()
    const [attempt, setAttempt] = useState(0)
    const [progress, setProgress] = useState(0)
    const [logLine, setLogLine] = useState('')
    const [installProgress, setInstallProgress] = useState<InstallProgress | null>(null)
    const [lastActivity, setLastActivity] = useState('')
    const [error, setError] = useState<string | null>(null)
    const installation = useRef<Promise<void> | null>(null)

    useEffect(() => {
        const unsubscribe = window.electronAPI.onInstallDepsProgress((data) => {
            setProgress(data.percent)
            setLogLine(data.line)
            setInstallProgress(data)
            setLastActivity(new Date().toLocaleTimeString())
        })
        return () => { unsubscribe?.() }
    }, [])

    const isInstallingPackages = installProgress?.phase === 'installing-packages'

    useEffect(() => {
        let active = true
        installation.current ??= window.electronAPI.installDeps()
        installation.current.then(
            () => { if (active) onDone() },
            (reason: unknown) => { if (active) setError(String(reason)) },
        )
        return () => { active = false }
    }, [attempt, onDone])

    const retry = () => {
        installation.current = null
        setProgress(0)
        setLogLine('')
        setLastActivity('')
        setInstallProgress(null)
        setError(null)
        setAttempt(value => value + 1)
    }

    return (
        <div className="wizard-step">
            <h2>{t('wizard.stepInstallDeps.title')}</h2>
            <p>{t('wizard.stepInstallDeps.subtitle')}</p>

            {!error && (
                <div className="wizard-progress-wrap">
                    <div
                        role="progressbar"
                        aria-valuenow={progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className={`wizard-progressbar${isInstallingPackages ? ' wizard-progressbar--active' : ''}`}
                    >
                        <div
                            className={`wizard-progressbar__fill${isInstallingPackages ? ' wizard-progressbar__fill--active' : ''}`}
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                    {logLine && <p className="wizard-log">{logLine}</p>}
                    {isInstallingPackages && (
                        <div className="wizard-progress-detail wizard-progress-detail--active" aria-live="polite">
                            <p className="wizard-progress-detail__status">{t('wizard.stepInstallDeps.installingPackagesActive')}</p>
                            <p>
                                {t('wizard.stepInstallDeps.installingPackages', {
                                    installed: installProgress.installedCount ?? 0,
                                    total: installProgress.totalCount ?? '?',
                                })}
                            </p>
                            {(installProgress.latestInstalled || installProgress.latestPackage) && (
                                <p>{t('wizard.stepInstallDeps.latestInstalled', { packageName: installProgress.latestInstalled ?? installProgress.latestPackage })}</p>
                            )}
                            {lastActivity && (
                                <p>{t('wizard.stepInstallDeps.lastActivity', { time: lastActivity })}</p>
                            )}
                            <p>{t('wizard.stepInstallDeps.installingPackagesHint')}</p>
                        </div>
                    )}
                </div>
            )}

            {error && (
                <div className="wizard-error">
                    <p>{t('wizard.stepInstallDeps.errorMessage', { error })}</p>
                    <button
                        className="wizard-btn wizard-btn--primary"
                        onClick={retry}
                    >
                        {t('wizard.stepInstallDeps.retryButton')}
                    </button>
                </div>
            )}
        </div>
    )
}
