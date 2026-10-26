import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
    getFolderScanners,
    getModelConfigs,
    getPipelineRuns,
    getSettings,
    updateSetting,
} from '@/api/client'
import type { AIModelConfig, PipelineRun } from '@/types/api'
import './FirstRunOnboarding.css'

export const REPLAY_TOUR_EVENT = 'photorag:replay-onboarding-tour'

const PREVIEW_DURATION_MS = 3 * 60 * 1000
const REFRESH_INTERVAL_MS = 3000
const NO_WORK_GRACE_MS = 10_000
const TOUR_SLIDE_DURATION_MS = 8000
const PIPELINE_PAGE_SIZE = 100

type Stage = 'checking' | 'preview' | 'no-models' | 'gallery' | 'tour' | 'hidden'

const TOUR_SLIDES = [
    'semanticSearch',
    'agentChat',
    'duplicates',
    'foldersProcessing',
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
    const [tourIndex, setTourIndex] = useState(0)
    const [paused, setPaused] = useState(false)
    const [saving, setSaving] = useState(false)
    const [saveFailed, setSaveFailed] = useState(false)
    const previewStartedAt = useRef(0)
    const previewHasWork = useRef(false)
    const cardRef = useRef<HTMLElement | null>(null)
    const focusReturnRef = useRef<HTMLElement | null>(null)
    const previousPath = useRef(location.pathname)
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
        if (isModal) focusReturnRef.current = previousFocus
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

    useEffect(() => {
        if (stage !== 'tour' || paused) return
        const timer = window.setTimeout(() => {
            if (tourIndex === TOUR_SLIDES.length - 1) void finishOnboarding()
            else setTourIndex(index => index + 1)
        }, TOUR_SLIDE_DURATION_MS)
        return () => window.clearTimeout(timer)
    }, [finishOnboarding, paused, stage, tourIndex])

    useEffect(() => {
        if (stage === 'tour' && previousPath.current !== location.pathname) {
            void finishOnboarding(true)
        }
        previousPath.current = location.pathname
    }, [finishOnboarding, location.pathname, stage])

    useEffect(() => {
        if (!enabled) return
        const replay = () => {
            previousPath.current = '/'
            finishInFlight.current = false
            setTourIndex(0)
            setPaused(false)
            setSaveFailed(false)
            setStage('tour')
            navigateRef.current('/', { replace: true })
        }
        window.addEventListener(REPLAY_TOUR_EVENT, replay)
        return () => window.removeEventListener(REPLAY_TOUR_EVENT, replay)
    }, [enabled])

    if (!enabled || stage === 'checking' || stage === 'hidden') return null

    const openTour = () => {
        setTourIndex(0)
        setPaused(false)
        setStage('tour')
    }

    const nextSlide = () => {
        if (tourIndex === TOUR_SLIDES.length - 1) void finishOnboarding()
        else setTourIndex(index => index + 1)
    }

    return (
        <div
            className={`first-run-onboarding first-run-onboarding--${stage}`}
            data-testid="first-run-onboarding"
            role="presentation"
        >
            <section
                ref={cardRef}
                className="first-run-onboarding__card"
                role={stage === 'no-models' || stage === 'gallery' ? 'dialog' : 'region'}
                aria-modal={stage === 'no-models' || stage === 'gallery' ? true : undefined}
                aria-labelledby="first-run-onboarding-title"
                aria-live="polite"
                tabIndex={stage === 'tour' || stage === 'no-models' || stage === 'gallery' ? -1 : undefined}
            >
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
                            {t('onboarding.tourProgress', { current: tourIndex + 1, total: TOUR_SLIDES.length })}
                        </p>
                        <h2 id="first-run-onboarding-title">{t(`onboarding.tour.${TOUR_SLIDES[tourIndex]}.title`)}</h2>
                        <p>{t(`onboarding.tour.${TOUR_SLIDES[tourIndex]}.body`)}</p>
                        <div className="first-run-onboarding__tour-actions">
                            <button type="button" disabled={tourIndex === 0} onClick={() => setTourIndex(index => Math.max(0, index - 1))}>
                                {t('onboarding.previous')}
                            </button>
                            <button type="button" onClick={() => setPaused(value => !value)}>
                                {paused ? t('onboarding.resume') : t('onboarding.pause')}
                            </button>
                            <button type="button" onClick={nextSlide} disabled={saving}>
                                {tourIndex === TOUR_SLIDES.length - 1 ? t('onboarding.finishTour') : t('onboarding.next')}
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
