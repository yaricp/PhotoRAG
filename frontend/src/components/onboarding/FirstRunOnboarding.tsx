import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
    getFolderScanners,
    getModelConfigs,
    getPipelineRuns,
    getSettings,
    getWatchers,
    updateSetting,
} from '@/api/client'
import type { AIModelConfig, PipelineRun } from '@/types/api'
import './FirstRunOnboarding.css'

export const REPLAY_TOUR_EVENT = 'photorag:replay-onboarding-tour'

const PREVIEW_DURATION_MS = 3 * 60 * 1000
const REFRESH_INTERVAL_MS = 3000
const NO_WORK_GRACE_MS = 10_000
const PIPELINE_PAGE_SIZE = 100

type Stage = 'add-photos' | 'watcher-unavailable' | 'results-hint' | 'checking' | 'preview' | 'no-models' | 'gallery' | 'tour' | 'hidden'

const TOUR_STEPS = [
    { key: 'semanticSearch', path: '/search' },
    { key: 'gallery', path: '/' },
    { key: 'processing', path: '/processing' },
    { key: 'folders', path: '/folders' },
    { key: 'models', path: '/models' },
    { key: 'settings', path: '/settings' },
] as const

export function hasUsablePhotoModel(configs: AIModelConfig[]): boolean {
    return configs.some(config => {
        if (!['vision', 'clip'].includes(config.type) || !config.model_name.trim()) return false
        if (config.mode === 'local' || config.model_provider === 'ollama') return true
        return Boolean(config.api_key?.trim())
    })
}

function phaseOneIsUnfinished(run: PipelineRun): boolean {
    return run.tasks.some(task =>
        task.phase === 'phase_1' && (task.status === 'pending' || task.status === 'running'),
    )
}

async function getAllActiveRuns(): Promise<PipelineRun[]> {
    const firstPage = await getPipelineRuns('active', 1, PIPELINE_PAGE_SIZE)
    const pages = await Promise.all(
        Array.from({ length: Math.max(0, firstPage.pages - 1) }, (_, index) =>
            getPipelineRuns('active', index + 2, PIPELINE_PAGE_SIZE),
        ),
    )
    return [...firstPage.items, ...pages.flatMap(page => page.items)]
}

export function FirstRunOnboarding({ enabled }: { enabled: boolean }) {
    const { t } = useTranslation()
    const location = useLocation()
    const navigate = useNavigate()
    const [stage, setStage] = useState<Stage>('checking')
    const [incomingPath, setIncomingPath] = useState('')
    const [checkingWork, setCheckingWork] = useState(false)
    const [hasActivePhotos, setHasActivePhotos] = useState(false)
    const [showTourButton, setShowTourButton] = useState(false)
    const [tourIndex, setTourIndex] = useState(0)
    const [anchor, setAnchor] = useState<DOMRect | null>(null)
    const tourStep = TOUR_STEPS[tourIndex]
    const [saving, setSaving] = useState(false)
    const [saveFailed, setSaveFailed] = useState(false)
    const previewStartedAt = useRef(0)
    const previewHasWork = useRef(false)
    const cardRef = useRef<HTMLElement | null>(null)
    const focusReturnRef = useRef<HTMLElement | null>(null)
    const navigateRef = useRef(navigate)
    const finishInFlight = useRef(false)
    navigateRef.current = navigate

    const finishOnboarding = useCallback(async (hideOnFailure = false) => {
        if (finishInFlight.current) return
        finishInFlight.current = true
        if (hideOnFailure) setStage('hidden')
        setSaving(true)
        setSaveFailed(false)
        try {
            await updateSetting('onboarding_completed', 'true')
            setStage('hidden')
        } catch {
            setSaveFailed(true)
            if (hideOnFailure) setStage('hidden')
            else finishInFlight.current = false
        } finally {
            setSaving(false)
        }
    }, [])

    useEffect(() => {
        const isModal = stage === 'no-models' || stage === 'gallery'
        if (!isModal && stage !== 'tour') return
        const card = cardRef.current
        if (!card) return

        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
        focusReturnRef.current = previousFocus
        if (stage === 'tour') card.focus()
        else {
            const firstControl = card.querySelector<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')
            ;(firstControl ?? card).focus()
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (!isModal || event.key !== 'Tab') return
            const controls = Array.from(card.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
            ))
            if (controls.length === 0) {
                event.preventDefault()
                card.focus()
                return
            }
            const first = controls[0]
            const last = controls[controls.length - 1]
            if (event.shiftKey && (document.activeElement === first || !card.contains(document.activeElement))) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && (document.activeElement === last || !card.contains(document.activeElement))) {
                event.preventDefault()
                first.focus()
            }
        }
        document.addEventListener('keydown', handleKeyDown)
        return () => {
            document.removeEventListener('keydown', handleKeyDown)
            if (focusReturnRef.current?.isConnected) focusReturnRef.current.focus()
        }
    }, [stage])

    const showGallery = useCallback(() => {
        setStage('gallery')
        navigate('/', { replace: true })
    }, [navigate])

    useEffect(() => {
        if (!enabled) return
        let active = true
        getSettings()
            .then(async settings => {
                if (settings.onboarding_completed === 'true') {
                    if (active) setStage('hidden')
                    return
                }
                let source: string | undefined
                try {
                    const paths: unknown = JSON.parse(settings.setup_wizard_watchers ?? '[]')
                    if (Array.isArray(paths) && paths.length > 0 && typeof paths[0] === 'string') source = paths[0]
                } catch {
                    // Legacy settings may not contain a saved wizard watcher.
                }
                if (source) {
                    const watchers = await getWatchers().catch(() => [])
                    if (!active) return
                    setIncomingPath(source)
                    setStage(watchers.some(watcher => watcher.path === source && watcher.status === 'active')
                        ? 'add-photos' : 'watcher-unavailable')
                    return
                }
                const configs = await getModelConfigs()
                if (!active) return
                if (!hasUsablePhotoModel(configs)) {
                    setStage('no-models')
                } else {
                    previewStartedAt.current = Date.now()
                    previewHasWork.current = false
                    setStage('preview')
                }
                navigateRef.current('/processing', { replace: true })
            })
            .catch(() => {
                if (active) setStage('hidden')
            })
        return () => { active = false }
    }, [enabled])

    useEffect(() => {
        if (stage !== 'preview') return
        let active = true

        const refresh = async () => {
            if (Date.now() - previewStartedAt.current >= PREVIEW_DURATION_MS) {
                showGallery()
                return
            }
            try {
                const [runs, scanners] = await Promise.all([getAllActiveRuns(), getFolderScanners()])
                if (!active) return
                const scannersPending = scanners.some(scanner => scanner.progress < 100)
                const runsPending = runs.length > 0
                if (scannersPending || runsPending) previewHasWork.current = true

                if (!previewHasWork.current) {
                    if (Date.now() - previewStartedAt.current >= NO_WORK_GRACE_MS) showGallery()
                    return
                }

                const phaseOnePending = runs.some(phaseOneIsUnfinished)
                const waitingForFirstTasks = runs.some(run =>
                    (run.status === 'queued' || run.status === 'running')
                    && !run.tasks.some(task => task.phase === 'phase_1'),
                )
                if (!scannersPending && !phaseOnePending && !waitingForFirstTasks) showGallery()
            } catch {
                // The Processing page continues its own polling; keep the preview open
                // until work settles or the three-minute limit is reached.
            }
        }

        const timeout = window.setTimeout(showGallery, PREVIEW_DURATION_MS)
        const interval = window.setInterval(() => { void refresh() }, REFRESH_INTERVAL_MS)
        void refresh()
        return () => {
            active = false
            window.clearTimeout(timeout)
            window.clearInterval(interval)
        }
    }, [stage, showGallery])

    const selectTourStep = useCallback((index: number) => {
        setAnchor(null)
        setTourIndex(index)
        navigateRef.current(TOUR_STEPS[index].path, { replace: true })
    }, [])

    useEffect(() => {
        if (stage !== 'tour') return
        if (location.pathname !== tourStep.path) {
            void finishOnboarding(true)
            return
        }
        let target: HTMLElement | null = null
        const selector = `[data-tour-anchor="${tourStep.key}"]`
        const update = () => {
            const next = document.querySelector<HTMLElement>(selector)
            if (next !== target) {
                target = next
                target?.scrollIntoView?.({ block: 'center', inline: 'nearest' })
            }
            const rect = target?.getBoundingClientRect()
            setAnchor(rect && rect.width > 0 && rect.height > 0 ? rect : null)
        }
        const observer = new MutationObserver(update)
        observer.observe(document.querySelector('.app-main') ?? document.body, {
            childList: true, subtree: true,
        })
        document.addEventListener('scroll', update, true)
        window.addEventListener('resize', update)
        const escape = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !event.defaultPrevented) void finishOnboarding()
        }
        document.addEventListener('keydown', escape)
        update()
        return () => {
            observer.disconnect()
            document.removeEventListener('scroll', update, true)
            document.removeEventListener('keydown', escape)
            window.removeEventListener('resize', update)
        }
    }, [finishOnboarding, location.pathname, stage, tourStep])

    useEffect(() => {
        if (!enabled) return
        const replay = () => {
            finishInFlight.current = false
            setSaveFailed(false)
            selectTourStep(0)
            setStage('tour')
        }
        window.addEventListener(REPLAY_TOUR_EVENT, replay)
        return () => window.removeEventListener(REPLAY_TOUR_EVENT, replay)
    }, [enabled, selectTourStep])

    if (!enabled || stage === 'checking') return null

    const openTour = () => {
        finishInFlight.current = false
        selectTourStep(0)
        setStage('tour')
    }

    if (stage === 'hidden') {
        return showTourButton ? (
            <button type="button" className="first-run-onboarding__launch" onClick={openTour}>
                {t('onboarding.openTour')}
            </button>
        ) : null
    }

    const showResultHint = async () => {
        setCheckingWork(true)
        try {
            const runs = await getPipelineRuns('active', 1, PIPELINE_PAGE_SIZE)
            setHasActivePhotos(runs.items.some(run => run.status === 'running'))
        } catch {
            setHasActivePhotos(false)
        } finally {
            setCheckingWork(false)
            setStage('results-hint')
        }
    }

    const dismissHint = async () => {
        await finishOnboarding()
        setShowTourButton(true)
    }

    const nextSlide = () => {
        if (tourIndex === TOUR_STEPS.length - 1) void finishOnboarding()
        else selectTourStep(tourIndex + 1)
    }

    return (
        <div
            className={`first-run-onboarding first-run-onboarding--${stage}${stage === 'tour' && anchor && anchor.top > window.innerHeight / 2 ? ' first-run-onboarding--tour-top' : ''}`}
            data-testid="first-run-onboarding"
            role="presentation"
        >
            {stage === 'tour' && anchor && anchor.bottom > 0 && anchor.top < window.innerHeight && (
                <div className="first-run-onboarding__target" aria-hidden="true" style={{
                    left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height,
                }} />
            )}
            <section
                ref={cardRef}
                className="first-run-onboarding__card"
                role={stage === 'no-models' || stage === 'gallery' ? 'dialog' : 'region'}
                aria-modal={stage === 'no-models' || stage === 'gallery' ? true : undefined}
                aria-labelledby="first-run-onboarding-title"
                aria-live="polite"
                tabIndex={stage === 'tour' || stage === 'no-models' || stage === 'gallery' ? -1 : undefined}
            >
                {stage === 'add-photos' && (
                    <>
                        <h2 id="first-run-onboarding-title">{t('onboarding.addPhotosTitle')}</h2>
                        <p className="first-run-onboarding__path">{t('onboarding.addPhotosBody', { path: incomingPath })}</p>
                        <button type="button" disabled={checkingWork} onClick={() => void showResultHint()}>{t('onboarding.continuePrompt')}</button>
                    </>
                )}
                {stage === 'watcher-unavailable' && (
                    <>
                        <h2 id="first-run-onboarding-title">{t('onboarding.watcherUnavailableTitle')}</h2>
                        <p>{t('onboarding.watcherUnavailableBody')}</p>
                        <button type="button" disabled={saving} onClick={() => void dismissHint()}>{t('onboarding.gotIt')}</button>
                    </>
                )}
                {stage === 'results-hint' && (
                    <>
                        <h2 id="first-run-onboarding-title">{t('onboarding.resultsHintTitle')}</h2>
                        <p>{t(hasActivePhotos ? 'onboarding.activePhotosBody' : 'onboarding.resultsHintBody')}</p>
                        <button type="button" disabled={saving} onClick={() => void dismissHint()}>{t('onboarding.gotIt')}</button>
                    </>
                )}
                {stage === 'preview' && (
                    <>
                        <p className="first-run-onboarding__eyebrow">{t('onboarding.previewEyebrow')}</p>
                        <h2 id="first-run-onboarding-title">{t('onboarding.previewTitle')}</h2>
                        <p>{t('onboarding.previewBody')}</p>
                        <button type="button" className="first-run-onboarding__quiet" onClick={() => showGallery()}>
                            {t('onboarding.skipPreview')}
                        </button>
                    </>
                )}
                {stage === 'no-models' && (
                    <>
                        <p className="first-run-onboarding__eyebrow">{t('onboarding.previewEyebrow')}</p>
                        <h2 id="first-run-onboarding-title">{t('onboarding.noModelsTitle')}</h2>
                        <p>{t('onboarding.noModelsBody')}</p>
                        <Link className="first-run-onboarding__link" to="/models" onClick={() => void finishOnboarding(true)}>{t('onboarding.modelsLink')}</Link>
                        <button type="button" onClick={showGallery}>{t('onboarding.continueGallery')}</button>
                    </>
                )}
                {stage === 'gallery' && (
                    <>
                        <p className="first-run-onboarding__eyebrow">{t('onboarding.galleryEyebrow')}</p>
                        <h2 id="first-run-onboarding-title">{t('onboarding.galleryTitle')}</h2>
                        <p>{t('onboarding.galleryBody')}</p>
                        <button type="button" onClick={openTour}>{t('onboarding.continueTour')}</button>
                        <button type="button" className="first-run-onboarding__quiet" disabled={saving} onClick={() => void finishOnboarding()}>
                            {t('onboarding.skipTour')}
                        </button>
                    </>
                )}
                {stage === 'tour' && (
                    <>
                        <p className="first-run-onboarding__eyebrow">
                            {t('onboarding.tourProgress', { current: tourIndex + 1, total: TOUR_STEPS.length })}
                        </p>
                        <h2 id="first-run-onboarding-title">{t(`onboarding.tour.${tourStep.key}.title`)}</h2>
                        <p>{t(`onboarding.tour.${tourStep.key}.body`)}</p>
                        <div className="first-run-onboarding__tour-actions">
                            <button type="button" disabled={tourIndex === 0} onClick={() => selectTourStep(tourIndex - 1)}>
                                {t('onboarding.previous')}
                            </button>
                            <button type="button" onClick={nextSlide} disabled={saving}>
                                {tourIndex === TOUR_STEPS.length - 1 ? t('onboarding.finishTour') : t('onboarding.next')}
                            </button>
                        </div>
                        <button type="button" className="first-run-onboarding__quiet" disabled={saving} onClick={() => void finishOnboarding()}>
                            {t('onboarding.skipTour')}
                        </button>
                    </>
                )}
                {saveFailed && <p className="first-run-onboarding__error" role="alert">{t('onboarding.saveError')}</p>}
            </section>
        </div>
    )
}
