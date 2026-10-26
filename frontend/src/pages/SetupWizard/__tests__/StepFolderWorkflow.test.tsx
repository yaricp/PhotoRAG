import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StepFolderWorkflow, type FolderWorkflowDraft } from '../StepFolderWorkflow'
import i18n from '@/i18n'

const mockOpenFolder = vi.fn<() => Promise<string | null>>()
const mockSaveSetupFolders = vi.fn().mockResolvedValue(undefined)

beforeEach(() => {
    mockOpenFolder.mockReset()
    mockSaveSetupFolders.mockReset()
    mockSaveSetupFolders.mockResolvedValue(undefined)
    Object.defineProperty(window, 'electronAPI', {
        value: { ...window.electronAPI, openFolder: mockOpenFolder, saveSetupFolders: mockSaveSetupFolders },
        writable: true,
        configurable: true,
    })
    void i18n.changeLanguage('en')
})

describe('StepFolderWorkflow', () => {
    it('explains watcher behavior and returns source and destination paths', async () => {
        mockOpenFolder.mockResolvedValueOnce('/photos/inbox').mockResolvedValueOnce('/photos/library')
        const onContinue = vi.fn()
        render(<StepFolderWorkflow onContinue={onContinue} onBack={vi.fn()} />)

        fireEvent.click(screen.getByRole('radio', { name: /watch a folder for new photos/i }))
        expect(screen.getByText(/new arrivals are moved.*existing files.*ignored/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /choose source folder/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose destination folder/i }))

        expect(await screen.findByText('/photos/inbox')).toBeInTheDocument()
        expect(await screen.findByText('/photos/library')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(mockOpenFolder).toHaveBeenCalledTimes(2)
        const saved = {
            watchers: [{ path: '/photos/inbox', destinationPath: '/photos/library' }],
            scans: [],
        }
        await waitFor(() => expect(mockSaveSetupFolders).toHaveBeenCalledWith(saved))
        expect(onContinue).toHaveBeenCalledWith(saved)
    })

    it('explains one-time recursive in-place scanning and returns the chosen path', async () => {
        mockOpenFolder.mockResolvedValueOnce('/photos/archive')
        const onContinue = vi.fn()
        render(<StepFolderWorkflow onContinue={onContinue} onBack={vi.fn()} />)

        fireEvent.click(screen.getByRole('radio', { name: /process an existing folder once/i }))
        expect(screen.getByText(/photos in this folder and its subfolders.*in place.*not moved/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /choose folder to scan/i }))
        expect(await screen.findByText('/photos/archive')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        await waitFor(() => expect(mockSaveSetupFolders).toHaveBeenCalledWith({ watchers: [], scans: ['/photos/archive'] }))
        expect(onContinue).toHaveBeenCalledWith({ watchers: [], scans: ['/photos/archive'] })
    })

    it('collects watcher and scan inputs for the combined workflow', async () => {
        mockOpenFolder
            .mockResolvedValueOnce('/photos/inbox')
            .mockResolvedValueOnce('/photos/library')
            .mockResolvedValueOnce('/photos/archive')
        const onContinue = vi.fn()
        render(<StepFolderWorkflow onContinue={onContinue} onBack={vi.fn()} />)

        fireEvent.click(screen.getByRole('radio', { name: /watch one folder and scan an existing folder/i }))
        for (const label of [/choose source folder/i, /choose destination folder/i, /choose folder to scan/i]) {
            fireEvent.click(screen.getByRole('button', { name: label }))
        }
        expect(await screen.findByText('/photos/inbox')).toBeInTheDocument()
        expect(await screen.findByText('/photos/library')).toBeInTheDocument()
        expect(await screen.findByText('/photos/archive')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        const saved = {
            watchers: [{ path: '/photos/inbox', destinationPath: '/photos/library' }],
            scans: ['/photos/archive'],
        }
        await waitFor(() => expect(mockSaveSetupFolders).toHaveBeenCalledWith(saved))
        expect(onContinue).toHaveBeenCalledWith(saved)
    })

    it('lets the user add more watcher and scan folders and persists each selected path', async () => {
        mockOpenFolder
            .mockResolvedValueOnce('/photos/inbox')
            .mockResolvedValueOnce('/photos/library')
            .mockResolvedValueOnce('/photos/archive')
            .mockResolvedValueOnce('/photos/camera')
            .mockResolvedValueOnce('/photos/processed')
            .mockResolvedValueOnce('/photos/old-library')
        render(<StepFolderWorkflow onContinue={vi.fn()} onBack={vi.fn()} />)

        fireEvent.click(screen.getByRole('radio', { name: /watch one folder and scan an existing folder/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose source folder 1/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose destination folder 1/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose folder to scan 1/i }))
        expect(await screen.findByText('/photos/inbox')).toBeInTheDocument()
        expect(await screen.findByText('/photos/library')).toBeInTheDocument()
        expect(await screen.findByText('/photos/archive')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /add another watch folder/i }))
        fireEvent.click(screen.getByRole('button', { name: /add another scan folder/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose source folder 2/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose destination folder 2/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose folder to scan 2/i }))
        expect(await screen.findByText('/photos/camera')).toBeInTheDocument()
        expect(await screen.findByText('/photos/processed')).toBeInTheDocument()
        expect(await screen.findByText('/photos/old-library')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        await waitFor(() => expect(mockSaveSetupFolders).toHaveBeenCalledWith({
            watchers: [
                { path: '/photos/inbox', destinationPath: '/photos/library' },
                { path: '/photos/camera', destinationPath: '/photos/processed' },
            ],
            scans: ['/photos/archive', '/photos/old-library'],
        }))
    })

    it('lets the user defer and sends an empty choice so previous wizard selections can be cleared', async () => {
        const onContinue = vi.fn()
        render(<StepFolderWorkflow onContinue={onContinue} onBack={vi.fn()} />)

        fireEvent.click(screen.getByRole('radio', { name: /decide later/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(mockOpenFolder).not.toHaveBeenCalled()
        await waitFor(() => expect(mockSaveSetupFolders).toHaveBeenCalledWith({ watchers: [], scans: [] }))
        await waitFor(() => expect(onContinue).toHaveBeenCalledWith({ watchers: [], scans: [] }))
    })

    it('does not accept incomplete folder choices', () => {
        render(<StepFolderWorkflow onContinue={vi.fn()} onBack={vi.fn()} />)
        fireEvent.click(screen.getByRole('radio', { name: /watch a folder for new photos/i }))
        expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
    })

    it('shows a retryable error and stays on the step when persistence fails', async () => {
        mockOpenFolder.mockResolvedValueOnce('/photos/archive')
        mockSaveSetupFolders.mockRejectedValueOnce(new Error('database not ready'))
        const onContinue = vi.fn()
        render(<StepFolderWorkflow onContinue={onContinue} onBack={vi.fn()} />)
        fireEvent.click(screen.getByRole('radio', { name: /process an existing folder once/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose folder to scan/i }))
        await screen.findByText('/photos/archive')
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(await screen.findByRole('alert')).toBeInTheDocument()
        expect(onContinue).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled()
    })

    it('restores the workflow and selected folders from the parent draft after remount', async () => {
        let savedDraft: FolderWorkflowDraft | undefined
        const onDraftChange = vi.fn((draft: FolderWorkflowDraft) => { savedDraft = draft })
        const initialDraft: FolderWorkflowDraft = {
            workflow: 'scan',
            watchFolders: [{ id: 1, sourcePath: '', destinationPath: '' }],
            scanFolders: [{ id: 1, path: '/photos/archive' }],
        }
        const firstMount = render(
            <StepFolderWorkflow
                initialDraft={initialDraft}
                onDraftChange={onDraftChange}
                onContinue={vi.fn()}
                onBack={vi.fn()}
            />,
        )

        expect(screen.getByRole('radio', { name: /process an existing folder once/i })).toBeChecked()
        expect(screen.getByText('/photos/archive')).toBeInTheDocument()
        firstMount.unmount()

        render(
            <StepFolderWorkflow
                initialDraft={savedDraft ?? initialDraft}
                onDraftChange={onDraftChange}
                onContinue={vi.fn()}
                onBack={vi.fn()}
            />,
        )

        expect(screen.getByRole('radio', { name: /process an existing folder once/i })).toBeChecked()
        expect(screen.getByText('/photos/archive')).toBeInTheDocument()
    })

    it('prevents leaving or changing the selection while saving', async () => {
        let resolveSave!: () => void
        mockOpenFolder.mockResolvedValueOnce('/photos/archive')
        mockSaveSetupFolders.mockImplementationOnce(() => new Promise<void>(resolve => { resolveSave = resolve }))
        const onBack = vi.fn()
        const onContinue = vi.fn()
        render(<StepFolderWorkflow onContinue={onContinue} onBack={onBack} />)

        fireEvent.click(screen.getByRole('radio', { name: /process an existing folder once/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose folder to scan/i }))
        await screen.findByText('/photos/archive')
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(await screen.findByRole('button', { name: /back/i })).toBeDisabled()
        expect(screen.getByRole('radio', { name: /decide later/i })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /back/i }))
        expect(onBack).not.toHaveBeenCalled()

        resolveSave()
        await waitFor(() => expect(onContinue).toHaveBeenCalled())
    })

    it('explains when the same source folder is selected for multiple watchers', async () => {
        mockOpenFolder.mockResolvedValueOnce('/photos/inbox').mockResolvedValueOnce('/photos/inbox')
        render(<StepFolderWorkflow onContinue={vi.fn()} onBack={vi.fn()} />)

        fireEvent.click(screen.getByRole('radio', { name: /watch a folder for new photos/i }))
        fireEvent.click(screen.getByRole('button', { name: /add another watch folder/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose source folder 1/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose source folder 2/i }))

        expect(await screen.findByRole('alert')).toHaveTextContent(/choose a different source folder for each watcher/i)
        expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
    })
})
