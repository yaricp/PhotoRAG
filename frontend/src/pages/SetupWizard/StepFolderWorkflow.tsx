import { useState } from 'react'
import { useTranslation } from 'react-i18next'

export type FolderWorkflowDraft = {
    sourcePath: string
    destinationPath: string
}

interface FolderWorkflowSelection {
    watchers: Array<{ path: string; destinationPath: string }>
    scans: string[]
}

interface Props {
    onContinue: (selection: FolderWorkflowSelection) => void | Promise<void>
    onBack: () => void
    initialDraft?: FolderWorkflowDraft
    onDraftChange?: (draft: FolderWorkflowDraft) => void
}

function pathsOverlap(source: string, destination: string): boolean {
    const normalize = (path: string) => {
        const normalized = path.replaceAll('\\', '/').replace(/\/+$/, '')
        return window.electronAPI.platform === 'win32' ? normalized.toLowerCase() : normalized
    }
    const a = normalize(source)
    const b = normalize(destination)
    return a === b || a.startsWith(b + '/') || b.startsWith(a + '/')
}

export function StepFolderWorkflow({ onContinue, onBack, initialDraft, onDraftChange }: Props) {
    const { t } = useTranslation()
    const [draft, setDraft] = useState(initialDraft ?? { sourcePath: '', destinationPath: '' })
    const [busy, setBusy] = useState<'pick' | 'save' | null>(null)
    const [failed, setFailed] = useState(false)
    const complete = !!(draft.sourcePath && draft.destinationPath)
    const overlap = complete && pathsOverlap(draft.sourcePath, draft.destinationPath)

    const pickFolder = async (field: keyof FolderWorkflowDraft) => {
        setBusy('pick')
        setFailed(false)
        try {
            const path = await window.electronAPI.openFolder()
            if (path) {
                const next = { ...draft, [field]: path }
                setDraft(next)
                onDraftChange?.(next)
            }
        } catch {
            setFailed(true)
        } finally {
            setBusy(null)
        }
    }

    const save = async () => {
        if (!complete || overlap || busy) return
        setBusy('save')
        setFailed(false)
        const selection = {
            watchers: [{ path: draft.sourcePath, destinationPath: draft.destinationPath }],
            scans: [],
        }
        try {
            await window.electronAPI.saveSetupFolders(selection)
            await onContinue(selection)
        } catch {
            setFailed(true)
        } finally {
            setBusy(null)
        }
    }

    return (
        <div className="wizard-step wizard-folder-workflow">
            <div className="wizard-folder-workflow__body">
                <h2>{t('wizard.firstRunFolders.title')}</h2>
                <p>{t('wizard.firstRunFolders.description')}</p>
                <div className="wizard-folder-pickers">
                    {([
                        { field: 'sourcePath', prompt: 'incomingPrompt', button: 'chooseIncoming' },
                        { field: 'destinationPath', prompt: 'storagePrompt', button: 'chooseStorage' },
                    ] as const).map(({ field, prompt, button }) => (
                        <div className="wizard-folder-picker" key={field}>
                            <div>
                                <strong>{t(`wizard.firstRunFolders.${prompt}`)}</strong>
                                {draft[field] && <output aria-live="polite">{draft[field]}</output>}
                            </div>
                            <button type="button" className="wizard-btn" disabled={!!busy} onClick={() => void pickFolder(field)}>
                                {t(`wizard.firstRunFolders.${button}`)}
                            </button>
                        </div>
                    ))}
                </div>
                {overlap && <p role="alert" className="wizard-error">{t('wizard.firstRunFolders.overlap')}</p>}
                {failed && <p role="alert" className="wizard-error">{t('wizard.firstRunFolders.error')}</p>}
            </div>
            <div className="wizard-actions wizard-folder-workflow__actions">
                <button type="button" className="wizard-btn" onClick={onBack} disabled={!!busy}>{t('wizard.folderWorkflow.back')}</button>
                <button type="button" className="wizard-btn wizard-btn--primary" disabled={!complete || overlap || !!busy} onClick={() => void save()}>
                    {t(busy === 'save' ? 'wizard.folderWorkflow.saving' : 'wizard.folderWorkflow.continue')}
                </button>
            </div>
        </div>
    )
}
