import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { getReindexStatus, MODEL_CONFIGS_CHANGED_EVENT, type ReindexStatus } from '@/api/client'
import './PipelineWarningBanner.css'

export function EmbeddingReindexBanner() {
    const { t } = useTranslation()
    const [status, setStatus] = useState<ReindexStatus | null>(null)
    const [revision, setRevision] = useState(0)
    const [showReady, setShowReady] = useState(false)
    const [dismissed, setDismissed] = useState(false)

    useEffect(() => {
        function onConfigChange(event: Event) {
            if ((event as CustomEvent<string>).detail !== 'embedding') return
            setStatus(null)
            setDismissed(false)
            setShowReady(true)
            setRevision(value => value + 1)
        }
        window.addEventListener(MODEL_CONFIGS_CHANGED_EVENT, onConfigChange)
        return () => window.removeEventListener(MODEL_CONFIGS_CHANGED_EVENT, onConfigChange)
    }, [])

    useEffect(() => {
        let active = true
        let timer: ReturnType<typeof setTimeout>
        async function refresh() {
            const current = await getReindexStatus().catch(() => null)
            if (!active) return
            if (current) {
                setStatus(current)
                if (current.needed) setShowReady(true)
            }
            timer = setTimeout(refresh, current?.needed ? 2000 : 5000)
        }
        void refresh()
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [revision])

    if (dismissed || (!showReady && !status?.needed)) return null

    const counts = { indexed: status?.indexed, total: status?.total }
    const warning = status?.state === 'incomplete' || Boolean(status?.failed)
    const message = !status ? t('models.reindexChecking')
        : status.state === 'ready' ? t('models.reindexReady')
        : status.state === 'indexing' ? t('models.reindexCoverage', counts)
        : t('models.reindexIncomplete', counts)

    return (
        <div className={`pipeline-warning-banner${warning ? '' : ' pipeline-warning-banner--status'}`} role="status">
            <span className="pipeline-warning-banner__text">
                {message}
                {!!status?.failed && (' ' + t('models.reindexFailed', { count: status.failed }))}
                {status?.needed && <> <Link to="/processing">{t('processing.title')}</Link></>}
            </span>
            <button
                className="pipeline-warning-banner__dismiss"
                onClick={() => setDismissed(true)}
                aria-label={t('models.reindexDismiss')}
            >
                ✕
            </button>
        </div>
    )
}
