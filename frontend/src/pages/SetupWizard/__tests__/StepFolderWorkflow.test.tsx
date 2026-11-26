import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StepFolderWorkflow } from '../StepFolderWorkflow'
import i18n from '@/i18n'

const mockOpenFolder = vi.fn<[], Promise<string | null>>()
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
    it('shows two folder pickers and saves a single watcher', async () => {
        mockOpenFolder.mockResolvedValueOnce('/photos/inbox').mockResolvedValueOnce('/photos/library')
        const onContinue = vi.fn()
        render(<StepFolderWorkflow onContinue={onContinue} onBack={vi.fn()} />)

        expect(screen.queryAllByRole('radio')).toHaveLength(0)
        expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /choose incoming folder/i }))
        await screen.findByText('/photos/inbox')
        fireEvent.click(screen.getByRole('button', { name: /choose storage folder/i }))
        await screen.findByText('/photos/library')
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        const saved = { watchers: [{ path: '/photos/inbox', destinationPath: '/photos/library' }], scans: [] }
        await waitFor(() => expect(onContinue).toHaveBeenCalledWith(saved))
        expect(mockSaveSetupFolders).toHaveBeenCalledWith(saved)
    })

    it.each(['/photos/inbox', '/photos/inbox/sorted', '/photos'])('rejects an overlapping destination %s', (destinationPath) => {
        render(<StepFolderWorkflow initialDraft={{ sourcePath: '/photos/inbox', destinationPath }} onContinue={vi.fn()} onBack={vi.fn()} />)
        expect(screen.getByRole('alert')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
        expect(mockSaveSetupFolders).not.toHaveBeenCalled()
    })

    it('keeps both paths when saving fails and allows retry', async () => {
        mockSaveSetupFolders.mockRejectedValueOnce(new Error('database not ready'))
        const onContinue = vi.fn()
        render(<StepFolderWorkflow initialDraft={{ sourcePath: '/photos/inbox', destinationPath: '/photos/library' }} onContinue={onContinue} onBack={vi.fn()} />)
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        expect(await screen.findByRole('alert')).toBeInTheDocument()
        expect(screen.getByText('/photos/inbox')).toBeInTheDocument()
        expect(screen.getByText('/photos/library')).toBeInTheDocument()
        expect(onContinue).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1))
    })
})
