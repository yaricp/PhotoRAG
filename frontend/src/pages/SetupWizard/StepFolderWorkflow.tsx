import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

export type FolderWorkflowSelection = {
    watchers: Array<{ path: string; destinationPath: string }>
    scans: string[]
}

export type Workflow = 'watch' | 'scan' | 'both' | 'later'
export type WatchFolderInput = { id: number; sourcePath: string; destinationPath: string }
export type ScanFolderInput = { id: number; path: string }

export type FolderWorkflowDraft = {
    workflow: Workflow | null
    watchFolders: WatchFolderInput[]
    scanFolders: ScanFolderInput[]
}

interface Props {
    onContinue: (selection: FolderWorkflowSelection) => void | Promise<void>
    onBack: () => void
    initialDraft?: FolderWorkflowDraft
    onDraftChange?: (draft: FolderWorkflowDraft) => void
}

export function StepFolderWorkflow({ onContinue, onBack, initialDraft, onDraftChange }: Props) {
    const { t } = useTranslation()
    const [workflow, setWorkflow] = useState<Workflow | null>(initialDraft?.workflow ?? null)
    const [watchFolders, setWatchFolders] = useState<WatchFolderInput[]>(
        initialDraft?.watchFolders ?? [{ id: 1, sourcePath: '', destinationPath: '' }],
    )
    const [scanFolders, setScanFolders] = useState<ScanFolderInput[]>(
        initialDraft?.scanFolders ?? [{ id: 1, path: '' }],
    )
    const nextWatchId = useRef(Math.max(0, ...(initialDraft?.watchFolders.map(folder => folder.id) ?? [1])) + 1)
    const nextScanId = useRef(Math.max(0, ...(initialDraft?.scanFolders.map(folder => folder.id) ?? [1])) + 1)
    const [saving, setSaving] = useState(false)
    const [saveFailed, setSaveFailed] = useState(false)

    useEffect(() => {
        onDraftChange?.({ workflow, watchFolders, scanFolders })
    }, [onDraftChange, workflow, watchFolders, scanFolders])

    const needsWatcher = workflow === 'watch' || workflow === 'both'
    const needsScan = workflow === 'scan' || workflow === 'both'
    const sourcePaths = watchFolders.map(folder => folder.sourcePath.trim()).filter(Boolean)
    const hasDuplicateSources = new Set(sourcePaths).size !== sourcePaths.length
    const complete = workflow !== null
        && !hasDuplicateSources
        && (!needsWatcher || watchFolders.every(folder => folder.sourcePath.length > 0 && folder.destinationPath.length > 0))
        && (!needsScan || scanFolders.every(folder => folder.path.length > 0))

    const pickFolder = async (setPath: (path: string) => void) => {
        const path = await window.electronAPI.openFolder()
        if (path) setPath(path)
    }

    const handleContinue = async () => {
        if (!complete || workflow === null) return
        setSaving(true)
        setSaveFailed(false)
        try {
            const selection = {
                watchers: needsWatcher
                    ? watchFolders.map(folder => ({ path: folder.sourcePath, destinationPath: folder.destinationPath }))
                    : [],
                scans: needsScan ? scanFolders.map(folder => folder.path) : [],
            }
            await window.electronAPI.saveSetupFolders(selection)
            await onContinue(selection)
        } catch {
            setSaveFailed(true)
        } finally {
            setSaving(false)
        }
    }

    const options: Workflow[] = ['watch', 'scan', 'both', 'later']

    return (
        <div className="wizard-step wizard-folder-workflow">
            <h2>{t('wizard.folderWorkflow.title')}</h2>
            <p>{t('wizard.folderWorkflow.subtitle')}</p>

            <fieldset className="wizard-question">
                <legend>{t('wizard.folderWorkflow.question')}</legend>
                {options.map(option => (
                    <label className="wizard-choice" key={option}>
                        <input
                            type="radio"
                            name="folderWorkflow"
                            value={option}
                            checked={workflow === option}
                            disabled={saving}
                            onChange={() => { setWorkflow(option); setSaveFailed(false) }}
                        />
                        <span>
                            <strong>{t(`wizard.folderWorkflow.options.${option}.title`)}</strong>
                            <br />
                            <span className="wizard-folder-workflow__description">
                                {t(`wizard.folderWorkflow.options.${option}.description`)}
                            </span>
                        </span>
                    </label>
                ))}
            </fieldset>

            {needsWatcher && (
                <div className="wizard-folder-pickers">
                    {watchFolders.map((folder, index) => (
                        <div className="wizard-folder-picker-group" key={folder.id}>
                            <div className="wizard-folder-picker">
                                <div>
                                    <strong>{t('wizard.folderWorkflow.sourceTitle', { number: index + 1 })}</strong>
                                    <p>{t('wizard.folderWorkflow.sourceHint')}</p>
                                    {folder.sourcePath && <output aria-live="polite">{folder.sourcePath}</output>}
                                </div>
                                <button type="button" className="wizard-btn" disabled={saving} onClick={() => void pickFolder(path => {
                                    setWatchFolders(current => current.map(item => item.id === folder.id ? { ...item, sourcePath: path } : item))
                                })}>
                                    {t('wizard.folderWorkflow.chooseSource', { number: index + 1 })}
                                </button>
                            </div>
                            <div className="wizard-folder-picker">
                                <div>
                                    <strong>{t('wizard.folderWorkflow.destinationTitle', { number: index + 1 })}</strong>
                                    <p>{t('wizard.folderWorkflow.destinationHint')}</p>
                                    {folder.destinationPath && <output aria-live="polite">{folder.destinationPath}</output>}
                                </div>
                                <button type="button" className="wizard-btn" disabled={saving} onClick={() => void pickFolder(path => {
                                    setWatchFolders(current => current.map(item => item.id === folder.id ? { ...item, destinationPath: path } : item))
                                })}>
                                    {t('wizard.folderWorkflow.chooseDestination', { number: index + 1 })}
                                </button>
                            </div>
                            {watchFolders.length > 1 && (
                                <button type="button" className="wizard-inline-link" disabled={saving} onClick={() => setWatchFolders(current => current.filter(item => item.id !== folder.id))}>
                                    {t('wizard.folderWorkflow.removeWatchFolder', { number: index + 1 })}
                                </button>
                            )}
                        </div>
                    ))}
                    <button type="button" className="wizard-btn wizard-btn--secondary" disabled={saving} onClick={() => {
                        const id = nextWatchId.current++
                        setWatchFolders(current => [...current, { id, sourcePath: '', destinationPath: '' }])
                    }}>
                        {t('wizard.folderWorkflow.addWatchFolder')}
                    </button>
                    {hasDuplicateSources && (
                        <p role="alert" className="wizard-error">{t('wizard.folderWorkflow.duplicateSource')}</p>
                    )}
                </div>
            )}

            {needsScan && (
                <div className="wizard-folder-pickers">
                    {scanFolders.map((folder, index) => (
                        <div className="wizard-folder-picker-group" key={folder.id}>
                            <div className="wizard-folder-picker">
                                <div>
                                    <strong>{t('wizard.folderWorkflow.scanTitle', { number: index + 1 })}</strong>
                                    <p>{t('wizard.folderWorkflow.scanHint')}</p>
                                    {folder.path && <output aria-live="polite">{folder.path}</output>}
                                </div>
                                <button type="button" className="wizard-btn" disabled={saving} onClick={() => void pickFolder(path => {
                                    setScanFolders(current => current.map(item => item.id === folder.id ? { ...item, path } : item))
                                })}>
                                    {t('wizard.folderWorkflow.chooseScan', { number: index + 1 })}
                                </button>
                            </div>
                            {scanFolders.length > 1 && (
                                <button type="button" className="wizard-inline-link" disabled={saving} onClick={() => setScanFolders(current => current.filter(item => item.id !== folder.id))}>
                                    {t('wizard.folderWorkflow.removeScanFolder', { number: index + 1 })}
                                </button>
                            )}
                        </div>
                    ))}
                    <button type="button" className="wizard-btn wizard-btn--secondary" disabled={saving} onClick={() => {
                        const id = nextScanId.current++
                        setScanFolders(current => [...current, { id, path: '' }])
                    }}>
                        {t('wizard.folderWorkflow.addScanFolder')}
                    </button>
                </div>
            )}

            {saveFailed && <p role="alert" className="wizard-error">{t('wizard.folderWorkflow.saveError')}</p>}

            <div className="wizard-actions">
                <button className="wizard-btn" onClick={onBack} disabled={saving}>{t('wizard.folderWorkflow.back')}</button>
                <button
                    className="wizard-btn wizard-btn--primary"
                    onClick={() => void handleContinue()}
                    disabled={!complete || saving}
                >
                    {saving ? t('wizard.folderWorkflow.saving') : t('wizard.folderWorkflow.continue')}
                </button>
            </div>
        </div>
    )
}
