import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    deleteEmbeddingIndex, getEmbeddingIndexes, MODEL_CONFIGS_CHANGED_EVENT, rebuildEmbeddingIndex,
    type EmbeddingIndex,
} from '@/api/client'
import './EmbeddingIndexes.css'

export function EmbeddingIndexes() {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const [indexes, setIndexes] = useState<EmbeddingIndex[] | null>(null)
    const [selection, setSelection] = useState<EmbeddingIndex | null>(null)
    const [busy, setBusy] = useState(false)
    const [loadError, setLoadError] = useState(false)
    const [actionError, setActionError] = useState('')
    const [revision, setRevision] = useState(0)

    useEffect(() => {
        if (!open) return
        let live = true
        let timer: ReturnType<typeof setTimeout>
        const refresh = async () => {
            try {
                const rows = await getEmbeddingIndexes()
                if (!live) return
                setIndexes(rows)
                setLoadError(false)
            } catch {
                if (live) setLoadError(true)
            } finally {
                if (live) timer = setTimeout(refresh, 2500)
            }
        }
        const onConfigChange = (event: Event) => {
            if ((event as CustomEvent<string>).detail !== 'embedding') return
            setSelection(null)
            setRevision(value => value + 1)
        }
        void refresh()
        window.addEventListener(MODEL_CONFIGS_CHANGED_EVENT, onConfigChange)
        return () => {
            live = false
            clearTimeout(timer)
            window.removeEventListener(MODEL_CONFIGS_CHANGED_EVENT, onConfigChange)
        }
    }, [open, revision])

    const label = (index: EmbeddingIndex) => index.model
        ? [index.provider, index.model].filter(Boolean).join(' · ')
        : t('models.indexUnknown', { id: index.key.slice(-8) })

    async function confirm() {
        if (!selection || busy) return
        setBusy(true)
        setActionError('')
        try {
            if (selection.active) await rebuildEmbeddingIndex(selection.key)
            else await deleteEmbeddingIndex(selection.key)
            setSelection(null)
            setRevision(value => value + 1)
        } catch (error) {
            setActionError(error instanceof Error ? error.message : t('models.indexLoadError'))
        } finally {
            setBusy(false)
        }
    }

    return (
        <details className="embedding-indexes" onToggle={event => setOpen(event.currentTarget.open)}>
            <summary>{t('models.indexHeading')}</summary>
            {open && <div className="embedding-indexes__content">
                {loadError && <p role="alert">{t('models.indexLoadError')}</p>}
                {!indexes && !loadError && <p role="status">{t('models.reindexChecking')}</p>}
                {indexes?.map(index => (
                    <div className="embedding-indexes__row" key={index.key}>
                        <div>
                            <strong>{label(index)}</strong>
                            <p>{t(index.active ? 'models.indexActive' : 'models.indexSaved')} · {t('models.indexCount', index)}</p>
                            {index.active && <p role="status">
                                {index.rebuild_state === 'running' ? t('models.indexRebuilding', index)
                                    : index.rebuild_state === 'failed' ? t('models.indexRebuildFailed')
                                    : index.indexed === index.total ? t('models.reindexReady')
                                    : t('models.reindexIncomplete', index)}
                            </p>}
                        </div>
                        <details className="embedding-indexes__actions">
                            <summary aria-label={t('models.indexActions', { model: label(index) })}>⋯</summary>
                            <button
                                type="button"
                                disabled={busy || (index.active && (index.rebuild_state === 'running' || !index.total))}
                                onClick={event => {
                                    event.currentTarget.closest('details')?.removeAttribute('open')
                                    setSelection(index)
                                    setActionError('')
                                }}
                            >
                                {t(index.active ? 'models.indexRebuild' : 'models.indexDelete')}
                            </button>
                        </details>
                    </div>
                ))}
                {selection && <div className="embedding-indexes__confirm" role="group" aria-label={t('models.indexConfirm')}>
                    <p>{t(selection.active ? 'models.indexConfirmRebuild' : 'models.indexConfirmDelete', {
                        model: label(selection), total: selection.total,
                    })}</p>
                    {actionError && <p role="alert">{actionError}</p>}
                    <button type="button" disabled={busy} onClick={() => void confirm()}>
                        {t(selection.active ? 'models.indexRebuild' : 'models.indexDelete')}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setSelection(null)}>{t('models.indexCancel')}</button>
                </div>}
            </div>}
        </details>
    )
}
