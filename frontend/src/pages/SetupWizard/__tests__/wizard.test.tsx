import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react'
import { SetupWizard } from '../index'
import { StepInstallDeps } from '../StepInstallDeps'
import { StepModelPicker } from '../StepModelPicker'
import { StepModelConfig } from '../StepModelConfig'
import { applyWindowsRemoteModelDefaults } from '@/utils/windowsModelDefaults'
import { StepDownloading } from '../StepDownloading'
import { StepInitDb } from '../StepInitDb'
import { StepDone } from '../StepDone'
import { StepPresetQuestions } from '../StepPresetQuestions'
import { StepHardwareConfirm } from '../StepHardwareConfirm'
import { StepPresetChoice } from '../StepPresetChoice'
import i18n from '@/i18n'
import { MemoryRouter } from 'react-router-dom'
import type { GuidedSetupAnswers } from '../StepPresetQuestions'
import type { HybridChatPlacement, PresetId } from '../presets'

type ProgressCb = (data: { line: string; percent: number; phase?: string; installedCount?: number; totalCount?: number; latestInstalled?: string; latestPackage?: string }) => void
type DownloadCb = (data: { modelId: string; bytes: number; done: boolean }) => void

const progressListeners: ProgressCb[] = []
const downloadListeners: DownloadCb[] = []

const mockApi = {
    platform: 'darwin',
    checkSetupNeeded: vi.fn().mockResolvedValue({ needed: true }),
    installDeps: vi.fn().mockResolvedValue(undefined),
    initDb: vi.fn().mockResolvedValue(undefined),
    saveSetupFolders: vi.fn().mockResolvedValue(undefined),
    downloadModel: vi.fn().mockResolvedValue(undefined),
    listOllamaModels: vi.fn().mockResolvedValue([]),
    pullOllamaModel: vi.fn().mockResolvedValue(undefined),
    cancelOllamaPulls: vi.fn().mockResolvedValue(undefined),
    onOllamaPullProgress: vi.fn().mockReturnValue(() => {}),
    cancelDownload: vi.fn().mockResolvedValue(undefined),
    completeSetup: vi.fn().mockResolvedValue(undefined),
    getModelStatuses: vi.fn().mockResolvedValue({}),
    getModelConfigs: vi.fn().mockResolvedValue([]),
    saveModelConfigs: vi.fn().mockResolvedValue(undefined),
    validateGeminiApiKey: vi.fn().mockResolvedValue({ status: 'valid' }),
    checkSetupOllamaImage: vi.fn().mockResolvedValue('ready'),
    getSetupHardware: vi.fn().mockResolvedValue({ platform: 'darwin', ramGb: 16, gpu: 'Apple GPU', ollamaAvailable: false, ollamaModels: [] }),
    onInstallDepsProgress: vi.fn().mockImplementation((cb: ProgressCb) => { progressListeners.push(cb); return () => { const index = progressListeners.indexOf(cb); if (index >= 0) progressListeners.splice(index, 1) } }),
    onDownloadModelProgress: vi.fn().mockImplementation((cb: DownloadCb) => downloadListeners.push(cb)),
}

afterEach(() => { i18n.changeLanguage('en') })

beforeEach(() => {
    localStorage.removeItem('photorag.setup.local-checkpoint')
    progressListeners.length = 0
    downloadListeners.length = 0
    vi.clearAllMocks()
    // Re-establish implementations after clearAllMocks resets them
    mockApi.installDeps.mockResolvedValue(undefined)
    mockApi.initDb.mockResolvedValue(undefined)
    mockApi.saveSetupFolders.mockResolvedValue(undefined)
    mockApi.downloadModel.mockResolvedValue(undefined)
    mockApi.listOllamaModels.mockResolvedValue([])
    mockApi.pullOllamaModel.mockResolvedValue(undefined)
    mockApi.cancelOllamaPulls.mockResolvedValue(undefined)
    mockApi.onOllamaPullProgress.mockReturnValue(() => {})
    mockApi.cancelDownload.mockResolvedValue(undefined)
    mockApi.completeSetup.mockResolvedValue(undefined)
    mockApi.getModelStatuses.mockResolvedValue({})
    mockApi.getModelConfigs.mockResolvedValue([])
    mockApi.saveModelConfigs.mockResolvedValue(undefined)
    mockApi.validateGeminiApiKey.mockResolvedValue({ status: 'valid' })
    mockApi.getSetupHardware.mockResolvedValue({ platform: 'darwin', ramGb: 16, gpu: 'Apple GPU', ollamaAvailable: false, ollamaModels: [] })
    mockApi.platform = 'darwin'
    mockApi.onInstallDepsProgress.mockImplementation((cb: ProgressCb) => { progressListeners.push(cb); return () => { const index = progressListeners.indexOf(cb); if (index >= 0) progressListeners.splice(index, 1) } })
    mockApi.onDownloadModelProgress.mockImplementation((cb: DownloadCb) => downloadListeners.push(cb))
    Object.defineProperty(window, 'electronAPI', {
        value: mockApi,
        writable: true,
        configurable: true,
    })
})

describe('SetupWizard', () => {
    it('starts at language step', () => {
        render(<SetupWizard onComplete={vi.fn()} />)
        expect(screen.getByText(/choose your language/i)).toBeInTheDocument()
    })

    it('advances to welcome step after language continue', async () => {
        render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        })
        expect(screen.getByText(/welcome to photorag/i)).toBeInTheDocument()
    })

    it('collects user preferences and confirms detected hardware before continuing setup', async () => {
        render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        })
        fireEvent.click(screen.getByRole('button', { name: /get started/i }))

        expect(await screen.findByRole('heading', { name: /check what we detected/i })).toBeInTheDocument()
        expect(screen.getByText('Operating system')).toBeInTheDocument()
        expect(screen.getByText('macOS')).toBeInTheDocument()
        expect(screen.getByText(/16 gb/i)).toBeInTheDocument()
        expect(screen.getByText(/apple gpu/i)).toBeInTheDocument()
        expect(screen.getByText('Not detected')).toBeInTheDocument()
        expect(mockApi.getSetupHardware).toHaveBeenCalledTimes(1)

        mockApi.getSetupHardware.mockResolvedValueOnce({ platform: 'darwin', ramGb: 18, gpu: 'Apple GPU', ollamaAvailable: false, ollamaModels: [] })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /retry detection/i })) })
        expect(await screen.findByText('18 GB')).toBeInTheDocument()
        expect(mockApi.getSetupHardware).toHaveBeenCalledTimes(2)

        fireEvent.click(screen.getByRole('button', { name: /confirm hardware/i }))
        expect(screen.getByRole('heading', { name: /how should photorag handle your photo data/i })).toBeInTheDocument()
        expect(screen.getAllByRole('radio', { name: /keep all processing|photo files stay on this computer|allow selected photos/i })).toHaveLength(3)
        expect(screen.queryByRole('group', { name: /what will you use photorag for/i })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('radio', { name: /keep all processing on this computer/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(await screen.findByRole('heading', { name: /recommended setup/i })).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: /built-in local models/i, level: 2 })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /choose built-in local models/i })).toHaveTextContent(/^Choose$/)

        const compare = screen.getByText(/compare all setups/i).closest('details')
        expect(compare).not.toHaveAttribute('open')
        fireEvent.click(screen.getByText(/compare all setups/i))
        expect(compare).toHaveAttribute('open')
        expect(within(compare as HTMLElement).queryByRole('heading', { name: /built-in local models/i })).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: /choose google gemini cloud/i })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /choose google gemini cloud/i })).toHaveTextContent(/^Choose$/)

        fireEvent.click(screen.getAllByRole('button', { name: /choose built-in local models/i })[0])
        expect(screen.getByText(/install dependencies/i)).toBeInTheDocument()
        expect(document.querySelector('.wizard-container')).toHaveAttribute('data-selected-preset', 'local-built-in')
    })

    it('restores questionnaire answers and hybrid chat placement after backing through setup', async () => {
        render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /continue/i })) })
        fireEvent.click(screen.getByRole('button', { name: /get started/i }))
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))

        fireEvent.click(screen.getByRole('radio', { name: /photo files stay on this computer/i }))
        fireEvent.click(screen.getByRole('checkbox', { name: /openai/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        const localChat = await screen.findByRole('radio', { name: /keep the chat model on this computer/i })
        fireEvent.click(localChat)
        fireEvent.click(screen.getAllByRole('button', { name: /back/i })[0])

        expect(screen.getByRole('radio', { name: /photo files stay on this computer/i })).toBeChecked()
        expect(screen.getByRole('checkbox', { name: /openai/i })).toBeChecked()
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(await screen.findByRole('radio', { name: /keep the chat model on this computer/i })).toBeChecked()
    })

    it('saves hybrid preferences and downloads models before opening folders', async () => {
        render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /continue/i })) })
        fireEvent.click(await screen.findByRole('button', { name: /get started/i }))
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /photo files stay on this computer/i }))
        fireEvent.click(screen.getByRole('checkbox', { name: /openai/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(await screen.findByRole('heading', { name: /local photos with cloud text services/i })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('radio', { name: /keep the chat model on this computer/i }))
        fireEvent.click(screen.getByRole('button', { name: /choose local photos with cloud text services/i }))

        const warning = await screen.findByRole('region', { name: /review what may leave this computer/i })
        expect(screen.queryAllByLabelText('Processing mode')).toHaveLength(0)
        fireEvent.click(within(warning).getByRole('checkbox'))
        fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalledWith(expect.arrayContaining([
            expect.objectContaining({ type: 'chat', mode: 'local' }),
        ])))
        await waitFor(() => expect(mockApi.downloadModel).toHaveBeenCalled())
        expect(await screen.findByRole('heading', { name: /folders for your photos/i })).toBeInTheDocument()
        expect(mockApi.downloadModel).not.toHaveBeenCalledWith({ modelId: 'chat' })

    })

    it('offers Windows Ollama guidance and accurately labels cloud alternatives for local-only users', async () => {
        mockApi.platform = 'win32'
        mockApi.getSetupHardware.mockResolvedValue({ platform: 'win32', ramGb: 32, gpu: null, ollamaAvailable: false, ollamaModels: [] })
        render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /continue/i })) })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /get started/i })) })
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /keep all processing on this computer/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(screen.getAllByText(/windows build does not include built-in local models/i).length).toBeGreaterThan(0)
        fireEvent.click(screen.getAllByRole('button', { name: /install ollama/i })[0])
        expect(await screen.findByRole('dialog', { name: /local models via ollama/i })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /close/i }))

        fireEvent.click(screen.getByText(/compare all setups/i))
        expect(screen.getAllByText(/cloud processing.*selected photos and text are sent to the provider/i).length).toBeGreaterThan(0)
        expect(screen.getByRole('button', { name: /gemini.*cloud/i })).toBeInTheDocument()
        expect(within(screen.getByText(/compare all setups/i).closest('details') as HTMLElement).getAllByRole('heading', { level: 3 })).toHaveLength(4)

        mockApi.getSetupHardware.mockResolvedValueOnce({
            platform: 'win32', ramGb: 32, gpu: null, ollamaAvailable: true, ollamaModels: [],
        })
        fireEvent.click(screen.getByRole('button', { name: /check ollama again/i }))
        const localChoice = await screen.findByRole('button', { name: /choose local models through ollama/i })
        expect(localChoice).toBeDisabled()
        mockApi.checkSetupOllamaImage.mockResolvedValueOnce('failed')
        fireEvent.click(screen.getByRole('button', { name: /test photo processing/i }))
        expect(await screen.findByText(/could not process the test image/i)).toBeInTheDocument()
        expect(localChoice).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /^back$/i }))
        expect(screen.getByRole('radio', { name: /keep all processing on this computer/i })).toBeDisabled()
        expect(screen.getByRole('radio', { name: /photo files stay on this computer/i })).toBeDisabled()
        expect(screen.getByRole('radio', { name: /allow selected photos/i })).toBeEnabled()
        fireEvent.click(screen.getByRole('button', { name: /retry local setup/i }))
        fireEvent.click(screen.getByRole('button', { name: /test photo processing/i }))
        await waitFor(() => expect(screen.getByRole('button', { name: /choose local models through ollama/i })).toBeEnabled())
        expect(screen.getByRole('button', { name: /choose google gemini cloud/i })).toBeDisabled()

    })

    it.each(['linux', 'win32'])('keeps the setup local and reuses cached Ollama models on %s', async platform => {
        const installed = ['qwen3-vl:2b-instruct', 'nomic-embed-text:latest']
        mockApi.platform = platform
        mockApi.getSetupHardware.mockResolvedValue({
            platform, ramGb: 32, gpu: null, ollamaAvailable: true, ollamaModels: installed,
        })
        mockApi.listOllamaModels.mockResolvedValue(installed)
        mockApi.checkSetupOllamaImage.mockResolvedValueOnce('failed').mockResolvedValueOnce('ready')
        render(<MemoryRouter><SetupWizard onComplete={vi.fn()} /></MemoryRouter>)
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        fireEvent.click(await screen.findByRole('button', { name: /get started/i }))
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /keep all processing on this computer/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        const choice = await screen.findByRole('button', { name: /choose local models through ollama/i })
        expect(choice).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /test photo processing/i }))
        expect(await screen.findByText(/could not process the test image/i)).toBeInTheDocument()
        expect(choice).toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /test photo processing/i }))
        await waitFor(() => expect(choice).toBeEnabled())
        fireEvent.click(choice)
        expect(await screen.findByRole('heading', { name: /folders for your photos/i })).toBeInTheDocument()
        expect(mockApi.saveModelConfigs).toHaveBeenCalledWith(expect.arrayContaining([
            expect.objectContaining({ type: 'vision', model_provider: 'ollama', model_name: 'qwen3-vl:2b-instruct' }),
            expect.objectContaining({ type: 'embedding', model_provider: 'ollama' }),
        ]))
        expect(mockApi.downloadModel).not.toHaveBeenCalled()
        expect(mockApi.pullOllamaModel).not.toHaveBeenCalled()
    })

    it('keeps the Ollama check inside optional local presets for cloud setup', async () => {
        mockApi.platform = 'win32'
        mockApi.getSetupHardware.mockResolvedValue({
            platform: 'win32', ramGb: 32, gpu: null, ollamaAvailable: true, ollamaModels: [],
        })
        render(<SetupWizard onComplete={vi.fn()} />)
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        fireEvent.click(await screen.findByRole('button', { name: /get started/i }))
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /allow selected photos/i }))
        fireEvent.click(screen.getByRole('checkbox', { name: /google.*gemini/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(await screen.findByRole('button', { name: /choose google gemini cloud/i })).toBeEnabled()
        const checks = screen.getAllByRole('button', { name: /test photo processing/i, hidden: true })
        expect(checks.length).toBeGreaterThan(0)
        for (const check of checks) expect(check.closest('details')).not.toHaveAttribute('open')
        expect(mockApi.checkSetupOllamaImage).not.toHaveBeenCalled()
    })

    it('resumes a paused local setup through a fresh hardware check', async () => {
        const windows = { platform: 'win32', ramGb: 32, gpu: null, ollamaAvailable: false, ollamaModels: [] }
        mockApi.getSetupHardware.mockResolvedValue(windows)
        const first = render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /continue/i })) })
        fireEvent.click(screen.getByRole('button', { name: /get started/i }))
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /keep all processing on this computer/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        fireEvent.click(screen.getByRole('button', { name: /save and continue later/i }))
        expect(screen.getByText(/setup is paused/i)).toBeInTheDocument()
        first.unmount()

        mockApi.getSetupHardware.mockResolvedValue({ ...windows, ollamaAvailable: true })
        render(<SetupWizard onComplete={vi.fn()} />)
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        expect(await screen.findByRole('button', { name: /test photo processing/i })).toBeInTheDocument()
        expect(mockApi.getSetupHardware).toHaveBeenCalledTimes(2)
    })

    it('does not recommend or allow the Windows hybrid preset when Ollama is unavailable', async () => {
        mockApi.platform = 'win32'
        mockApi.getSetupHardware.mockResolvedValue({ platform: 'win32', ramGb: 32, gpu: null, ollamaAvailable: false, ollamaModels: [] })
        render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /continue/i })) })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /get started/i })) })
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /photo files stay on this computer/i }))
        fireEvent.click(screen.getByRole('checkbox', { name: /openai/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(screen.getAllByText(/no setup fully matches/i).length).toBeGreaterThan(0)
        const comparison = screen.getByText(/compare all setups/i).closest('details') as HTMLElement
        fireEvent.click(within(comparison).getByText(/compare all setups/i))
        expect(within(comparison).getByRole('heading', { name: /local photos with cloud text services/i })).toBeInTheDocument()
        expect(within(comparison).getByText(/this hybrid setup needs ollama for its local photo-processing roles/i)).toBeInTheDocument()
        expect(within(comparison).getByRole('button', { name: /choose local photos with cloud text services/i })).toBeDisabled()
        expect(within(comparison).getByRole('button', { name: /choose openai cloud/i })).toBeDisabled()
    })

    it('offers local Ollama guidance when local-only is selected on a low-memory machine', async () => {
        mockApi.getSetupHardware.mockResolvedValue({ platform: 'darwin', ramGb: 8, gpu: null, ollamaAvailable: false, ollamaModels: [] })
        render(<MemoryRouter><SetupWizard onComplete={vi.fn()} /></MemoryRouter>)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /continue/i })) })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /get started/i })) })
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /keep all processing on this computer/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))
        expect(await screen.findByRole('heading', { name: /recommended setup/i })).toBeInTheDocument()
        expect(screen.queryByText(i18n.t('wizard.hardware.lowRamLocalNotice'))).not.toBeInTheDocument()
        expect(screen.getByText(i18n.t('wizard.presetSelection.guidance.remote-ollama-server'))).toBeInTheDocument()
    })

    it('does not describe unknown memory as low memory', async () => {
        mockApi.getSetupHardware.mockResolvedValue({ platform: 'darwin', ramGb: null, gpu: null, ollamaAvailable: false, ollamaModels: [] })
        render(<SetupWizard onComplete={vi.fn()} />)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /continue/i })) })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /get started/i })) })
        fireEvent.click(await screen.findByRole('button', { name: /confirm hardware/i }))
        fireEvent.click(screen.getByRole('radio', { name: /keep all processing on this computer/i }))
        fireEvent.click(screen.getByRole('button', { name: /continue/i }))

        expect(screen.queryByText(/could not confirm available memory/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/has less memory than recommended/i)).not.toBeInTheDocument()
    })
})

describe('SetupWizard question and hardware details', () => {
    it('asks about provider keys only when cloud processing is allowed and clears them for local-only privacy', () => {
        const onContinue = vi.fn()
        render(<StepPresetQuestions onContinue={onContinue} onBack={vi.fn()} />)
        const localOnly = screen.getByRole('radio', { name: /keep all processing on this computer/i })
        const cloudOk = screen.getByRole('radio', { name: /allow selected photos and text to use cloud services/i })

        fireEvent.click(localOnly)
        expect(screen.queryByText(/which provider api keys do you already have/i)).not.toBeInTheDocument()
        fireEvent.click(cloudOk)
        fireEvent.click(screen.getByRole('checkbox', { name: /openai/i }))
        expect(screen.getByRole('checkbox', { name: /openai/i })).toBeChecked()
        fireEvent.click(localOnly)
        expect(screen.queryByText(/which provider api keys do you already have/i)).not.toBeInTheDocument()
        fireEvent.click(cloudOk)
        expect(screen.getByRole('checkbox', { name: /openai/i })).not.toBeChecked()
    })

    it.each([
        ['en', 'Operating system', 'darwin', 'macOS'],
        ['ru', 'Операционная система', 'win32', 'Windows'],
        ['es', 'Sistema operativo', 'linux', 'Linux'],
    ])('shows a friendly localized platform label for %s', async (language, label, platformCode, platformLabel) => {
        await act(async () => { await i18n.changeLanguage(language) })
        mockApi.getSetupHardware.mockResolvedValue({ platform: platformCode, ramGb: 16, gpu: null, ollamaAvailable: false, ollamaModels: [] })
        render(<StepHardwareConfirm privacyPreference={null} onConfirm={vi.fn()} onBack={vi.fn()} />)
        expect(await screen.findByText(label)).toBeInTheDocument()
        expect(screen.getByText(platformLabel)).toBeInTheDocument()
    })

    it('shows dedicated Ollama server guidance when RAM is known low', () => {
        const answers = { privacy: 'local_only' as const, availableApiKeys: [], providerSelection: 'none' as const }
        render(<StepPresetChoice answers={answers} onSelect={vi.fn()} onBack={vi.fn()} hardware={{ platform: 'darwin', ramGb: 8, gpu: null, ollamaAvailable: false, ollamaModels: [] }} />)
        expect(screen.getByText(i18n.t('wizard.presetSelection.guidance.remote-ollama-server'))).toBeInTheDocument()
    })

    it('shows separate guidance for unknown RAM without claiming that memory is low', () => {
        const answers = { privacy: 'local_only' as const, availableApiKeys: [], providerSelection: 'none' as const }
        render(<StepPresetChoice answers={answers} onSelect={vi.fn()} onBack={vi.fn()} hardware={{ platform: 'darwin', ramGb: null, gpu: null, ollamaAvailable: false, ollamaModels: [] }} />)
        expect(screen.getByText(i18n.t('wizard.presetSelection.guidance.unknown-ram'))).toBeInTheDocument()
        expect(screen.queryByText(i18n.t('wizard.presetSelection.guidance.remote-ollama-server'))).not.toBeInTheDocument()
    })

    it('shows only the RAM constraint when Ollama is installed but memory blocks the Ollama preset', () => {
        render(<StepPresetChoice
            answers={{ privacy: 'local_only', availableApiKeys: [], providerSelection: 'none' }}
            hardware={{ platform: 'darwin', ramGb: 8, gpu: null, ollamaAvailable: true, ollamaModels: [] }}
            onSelect={vi.fn()}
            onBack={vi.fn()}
        />)

        const ollamaCard = screen.getByRole('heading', { name: /local models through ollama/i }).closest('article') as HTMLElement
        expect(within(ollamaCard).getByText(i18n.t('wizard.presetSelection.ramRequired', { ram: 16 }))).toBeInTheDocument()
        expect(within(ollamaCard).queryByText(i18n.t('wizard.presetSelection.ollamaRequired'))).not.toBeInTheDocument()
        expect(within(ollamaCard).queryByRole('button', { name: /install ollama/i })).not.toBeInTheDocument()
    })

    it('requires and forwards a local or cloud chat choice when hybrid is recommended', () => {
        const onSelect = vi.fn<(presetId: PresetId, chatPlacement?: HybridChatPlacement) => void>()
        render(<StepPresetChoice
            answers={{ privacy: 'derived_text_cloud', availableApiKeys: ['openai'], providerSelection: 'selected' }}
            hardware={{ platform: 'darwin', ramGb: 32, gpu: 'Apple GPU', ollamaAvailable: false, ollamaModels: [] }}
            onSelect={onSelect}
            onBack={vi.fn()}
        />)

        const chooseHybrid = screen.getByRole('button', { name: /choose local photos with cloud text services/i })
        expect(screen.getByRole('radio', { name: /keep the chat model on this computer/i })).toBeInTheDocument()
        expect(screen.getByRole('radio', { name: /use the selected cloud provider for chat/i })).toBeInTheDocument()
        expect(chooseHybrid).toBeDisabled()
        fireEvent.click(screen.getByRole('radio', { name: /keep the chat model on this computer/i }))
        expect(chooseHybrid).toBeEnabled()
        fireEvent.click(chooseHybrid)

        expect(onSelect).toHaveBeenCalledWith('hybrid', 'local')
    })

    it('offers the same explicit chat fork when hybrid is chosen from the comparison list', () => {
        const onSelect = vi.fn<(presetId: PresetId, chatPlacement?: HybridChatPlacement) => void>()
        render(<StepPresetChoice
            answers={{ privacy: 'cloud_ok', availableApiKeys: [], providerSelection: 'none' }}
            hardware={{ platform: 'darwin', ramGb: 32, gpu: 'Apple GPU', ollamaAvailable: false, ollamaModels: [] }}
            onSelect={onSelect}
            onBack={vi.fn()}
        />)

        const comparison = screen.getByText(/compare all setups/i).closest('details') as HTMLElement
        fireEvent.click(within(comparison).getByText(/compare all setups/i))
        const hybridOption = within(comparison).getByRole('heading', { name: /local photos with cloud text services/i }).closest('article') as HTMLElement
        fireEvent.click(within(hybridOption).getByRole('radio', { name: /use the selected cloud provider for chat/i }))
        fireEvent.click(within(hybridOption).getByRole('button', { name: /choose local photos with cloud text services/i }))

        expect(onSelect).toHaveBeenCalledWith('hybrid', 'cloud')
    })
})

describe('StepInstallDeps', () => {
    it('starts automatically once in StrictMode and advances on success', async () => {
        const onDone = vi.fn()
        render(<StrictMode><StepInstallDeps onDone={onDone} /></StrictMode>)
        expect(mockApi.installDeps).toHaveBeenCalledTimes(1)
        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    })

    it('retries a failed installation only when requested', async () => {
        mockApi.installDeps.mockRejectedValueOnce(new Error('install failed'))
        const onDone = vi.fn()
        render(<StepInstallDeps onDone={onDone} />)
        fireEvent.click(await screen.findByRole('button', { name: /retry/i }))
        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
        expect(mockApi.installDeps).toHaveBeenCalledTimes(2)
    })

    it('progress bar updates on progress event', () => {
        render(<StepInstallDeps onDone={vi.fn()} />)

        act(() => {
            progressListeners.forEach(cb => cb({ percent: 50, line: 'Installing numpy...' }))
        })

        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    })


    it('shows live package install details during quiet pip install phase', () => {
        render(<StepInstallDeps onDone={vi.fn()} />)

        act(() => {
            progressListeners.forEach(cb => cb({
                percent: 75,
                line: 'Installing packages: 2/3 — latest: torch',
                phase: 'installing-packages',
                installedCount: 2,
                totalCount: 3,
                latestInstalled: 'torch',
            }))
        })

        expect(screen.getByText('Installation is still running. Large packages can take several minutes to unpack.')).toBeInTheDocument()
        expect(screen.getByText('Installing packages: 2 / 3')).toBeInTheDocument()
        expect(screen.getByText('Latest installed: torch')).toBeInTheDocument()
        expect(screen.getByText(/unpacking large packages/i)).toBeInTheDocument()
    })
})

describe('StepModelPicker', () => {
    const defaultSelected = new Set(['clip', 'embedding'])
    const renderPicker = (
        selected = defaultSelected,
        onChange = vi.fn(),
        onContinue = vi.fn()
    ) => render(<StepModelPicker selected={selected} onChange={onChange} onContinue={onContinue} />)

    it('renders all 6 models and Skip all optional checkbox', () => {
        renderPicker()
        expect(screen.getByLabelText(/CLIP ViT-B-32/i)).toBeInTheDocument()
        expect(screen.getByLabelText(/nomic-embed/i)).toBeInTheDocument()
        expect(screen.getByLabelText(/Qwen2-VL/i)).toBeInTheDocument()
        expect(screen.getByLabelText(/NLLB-200/i)).toBeInTheDocument()
        expect(screen.getByLabelText(/EasyOCR/i)).toBeInTheDocument()
        expect(screen.getByLabelText(/Qwen3-1\.7B/i)).toBeInTheDocument()
        expect(screen.getByLabelText(/skip all optional/i)).toBeInTheDocument()
    })

    it('calculates total size for CLIP + embedding as ~610 MB', () => {
        renderPicker()
        expect(screen.getByText(/610 MB/i)).toBeInTheDocument()
    })

    it('required models (clip, embedding) are always checked and disabled', () => {
        renderPicker()
        const clipCheckbox = screen.getByLabelText(/CLIP ViT-B-32/i) as HTMLInputElement
        const embCheckbox = screen.getByLabelText(/nomic-embed/i) as HTMLInputElement
        expect(clipCheckbox).toBeDisabled()
        expect(embCheckbox).toBeDisabled()
        expect(clipCheckbox.checked).toBe(true)
        expect(embCheckbox.checked).toBe(true)
    })
})

describe('StepDownloading', () => {
    const selectedModels = new Set(['clip', 'embedding'])

    it('downloads the user-selected Ollama model once when several tasks share it', async () => {
        const onDone = vi.fn()
        render(<StepDownloading selectedModels={new Set()} ollamaModels={[
            { name: 'qwen3-vl:4b-instruct' }, { name: 'qwen3-vl:4b-instruct' },
        ]} onDone={onDone} />)
        await waitFor(() => expect(onDone).toHaveBeenCalled())
        expect(mockApi.pullOllamaModel).toHaveBeenCalledTimes(1)
        expect(mockApi.pullOllamaModel).toHaveBeenCalledWith({ model: 'qwen3-vl:4b-instruct', url: undefined })
    })

    it('skips Ollama models that are already installed', async () => {
        mockApi.listOllamaModels.mockResolvedValue(['gemma3:4b'])
        const onDone = vi.fn()
        render(<StepDownloading selectedModels={new Set()} ollamaModels={[{ name: 'gemma3:4b' }]} onDone={onDone} />)
        await waitFor(() => expect(onDone).toHaveBeenCalled())
        expect(mockApi.pullOllamaModel).not.toHaveBeenCalled()
    })

    it('does not start an Ollama pull after cancellation during the installed-model check', async () => {
        let finishList!: (models: string[]) => void
        mockApi.listOllamaModels.mockReturnValue(new Promise<string[]>(resolve => { finishList = resolve }))
        const onDone = vi.fn()
        render(<StepDownloading selectedModels={new Set()} ollamaModels={[{ name: 'gemma3:4b' }]} onDone={onDone} />)
        await waitFor(() => expect(mockApi.listOllamaModels).toHaveBeenCalled())
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
        await act(async () => { finishList([]) })
        expect(mockApi.pullOllamaModel).not.toHaveBeenCalled()
        expect(onDone).not.toHaveBeenCalled()
    })

    it('shows per-model progress bars', async () => {
        render(<StepDownloading selectedModels={selectedModels} onDone={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())

        act(() => {
            downloadListeners.forEach(cb => cb({ modelId: 'clip', bytes: 247_500_000, done: false }))
        })

        const progressBars = screen.getAllByRole('progressbar')
        expect(progressBars.length).toBeGreaterThanOrEqual(2)
    })

    it('cancel download calls IPC', async () => {
        // Keep download pending so the cancel button stays visible
        mockApi.downloadModel.mockReturnValue(new Promise(() => {}))
        render(<StepDownloading selectedModels={selectedModels} onDone={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())
        await waitFor(() => expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument())
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
        expect(mockApi.cancelDownload).toHaveBeenCalled()
    })

    it('shows static model size before any progress event', async () => {
        render(<StepDownloading selectedModels={new Set(['clip'])} onDone={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())
        // CLIP is 330 MB in models.ts — should show immediately, not 0 MB
        expect(screen.getByText(/330 MB/i)).toBeInTheDocument()
    })

    it('computes percent from bytes against known model size', async () => {
        render(<StepDownloading selectedModels={new Set(['clip'])} onDone={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())

        act(() => {
            // 165 MB out of 330 MB = 50%
            downloadListeners.forEach(cb => cb({ modelId: 'clip', bytes: 165 * 1_048_576, done: false }))
        })

        const bar = screen.getByRole('progressbar', { name: /CLIP/i })
        expect(bar).toHaveAttribute('aria-valuenow', '50')
    })

    it('reaches 100% on done event', async () => {
        render(<StepDownloading selectedModels={new Set(['clip'])} onDone={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())

        act(() => {
            downloadListeners.forEach(cb => cb({ modelId: 'clip', bytes: 330 * 1_048_576, done: true }))
        })

        const bar = screen.getByRole('progressbar', { name: /CLIP/i })
        expect(bar).toHaveAttribute('aria-valuenow', '100')
    })

    it('starts at 0% before any progress event', async () => {
        render(<StepDownloading selectedModels={new Set(['clip'])} onDone={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())

        const bar = screen.getByRole('progressbar', { name: /CLIP/i })
        expect(bar).toHaveAttribute('aria-valuenow', '0')
    })

    it('launches all downloads in parallel (not sequentially)', async () => {
        let resolveClip!: () => void
        let resolveEmbedding!: () => void
        mockApi.downloadModel.mockImplementation(({ modelId }: { modelId: string }) => {
            if (modelId === 'clip') return new Promise<void>(res => { resolveClip = res })
            if (modelId === 'embedding') return new Promise<void>(res => { resolveEmbedding = res })
            return Promise.resolve()
        })

        render(<StepDownloading selectedModels={selectedModels} onDone={vi.fn()} />)

        // Both download calls should be initiated before either resolves
        await waitFor(() => expect(mockApi.downloadModel).toHaveBeenCalledTimes(2))
        expect(mockApi.downloadModel).toHaveBeenCalledWith({ modelId: 'clip' })
        expect(mockApi.downloadModel).toHaveBeenCalledWith({ modelId: 'embedding' })

        await act(async () => {
            resolveClip()
            resolveEmbedding()
        })
    })

    it('lets the installer verify readiness for the saved model identity', async () => {
        mockApi.getModelStatuses.mockResolvedValue({ chat: 'ready' })
        render(<StepDownloading selectedModels={new Set(['chat'])}
            savedModelNames={{ chat: 'Qwen/Qwen3-1.7B' }} onDone={vi.fn()} />)
        expect(screen.getByRole('progressbar', { name: 'Qwen/Qwen3-1.7B' })).toBeInTheDocument()
        await waitFor(() => expect(mockApi.downloadModel).toHaveBeenCalledWith({ modelId: 'chat' }))
    })

    it('skips already-ready models and shows them at 100%', async () => {
        mockApi.getModelStatuses.mockResolvedValue({ clip: 'ready' })

        render(<StepDownloading selectedModels={selectedModels} onDone={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())

        // clip should not be downloaded
        await waitFor(() => expect(mockApi.downloadModel).not.toHaveBeenCalledWith({ modelId: 'clip' }))
        // clip should show 100%
        await waitFor(() => {
            const bar = screen.getByRole('progressbar', { name: /CLIP/i })
            expect(bar).toHaveAttribute('aria-valuenow', '100')
        })
        // embedding should still be downloaded
        await waitFor(() => expect(mockApi.downloadModel).toHaveBeenCalledWith({ modelId: 'embedding' }))
    })

    it('calls onDone immediately when all selected models are already ready', async () => {
        mockApi.getModelStatuses.mockResolvedValue({ clip: 'ready', embedding: 'ready' })
        const onDone = vi.fn()

        render(<StepDownloading selectedModels={selectedModels} onDone={onDone} />)

        await waitFor(() => expect(onDone).toHaveBeenCalled())
        expect(mockApi.downloadModel).not.toHaveBeenCalled()
    })

    it('shows Back button when onBack provided', async () => {
        mockApi.downloadModel.mockReturnValue(new Promise(() => {}))
        render(<StepDownloading selectedModels={selectedModels} onDone={vi.fn()} onBack={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())
        await waitFor(() => expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument())
    })

    it('Back button calls cancelDownload and onBack', async () => {
        mockApi.downloadModel.mockReturnValue(new Promise(() => {}))
        const onBack = vi.fn()
        render(<StepDownloading selectedModels={selectedModels} onDone={vi.fn()} onBack={onBack} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())
        await waitFor(() => screen.getByRole('button', { name: /back/i }))

        fireEvent.click(screen.getByRole('button', { name: /back/i }))

        expect(mockApi.cancelDownload).toHaveBeenCalled()
        expect(onBack).toHaveBeenCalled()
    })

    it('hides Back button after all downloads complete', async () => {
        const onDone = vi.fn()
        render(<StepDownloading selectedModels={new Set(['clip'])} onDone={onDone} onBack={vi.fn()} />)
        await waitFor(() => expect(mockApi.getModelStatuses).toHaveBeenCalled())

        act(() => {
            downloadListeners.forEach(cb => cb({ modelId: 'clip', bytes: 330 * 1_048_576, done: true }))
        })
        await waitFor(() => expect(onDone).toHaveBeenCalled())

        expect(screen.queryByRole('button', { name: /back/i })).not.toBeInTheDocument()
    })
})

describe('StepDone', () => {
    it('shows launch button and calls completeSetup then onComplete', async () => {
        const onComplete = vi.fn()
        render(<StepDone onComplete={onComplete} />)
        expect(screen.getByText(/chosen folders will start processing automatically/i)).toBeInTheDocument()
        expect(screen.getByText(/processing tab/i)).toBeInTheDocument()
        expect(screen.getByText(/gallery/i)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /launch/i })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /launch/i }))
        expect(mockApi.completeSetup).toHaveBeenCalled()
        await waitFor(() => expect(onComplete).toHaveBeenCalled())
    })
})

describe('i18n — Russian titles', () => {
    it('StepInstallDeps renders Russian title', () => {
        i18n.changeLanguage('ru')
        render(<StepInstallDeps onDone={vi.fn()} />)
        expect(screen.getByRole('heading', { name: 'Установка зависимостей' })).toBeInTheDocument()
    })

    it('StepModelPicker renders Russian title', () => {
        i18n.changeLanguage('ru')
        render(<StepModelPicker selected={new Set(['clip', 'embedding'])} onChange={vi.fn()} onContinue={vi.fn()} />)
        expect(screen.getByRole('heading', { name: 'Выбор моделей для загрузки' })).toBeInTheDocument()
    })

    it('StepDownloading renders Russian title', () => {
        i18n.changeLanguage('ru')
        render(<StepDownloading selectedModels={new Set(['clip'])} onDone={vi.fn()} />)
        expect(screen.getByRole('heading', { name: 'Загрузка моделей' })).toBeInTheDocument()
    })

    it('StepInitDb renders Russian title', () => {
        i18n.changeLanguage('ru')
        render(<StepInitDb onDone={vi.fn()} />)
        expect(screen.getByRole('heading', { name: 'Инициализация базы данных' })).toBeInTheDocument()
    })

    it('StepDone renders Russian title', () => {
        i18n.changeLanguage('ru')
        render(<StepDone onComplete={vi.fn()} />)
        expect(screen.getByRole('heading', { name: 'Установка завершена!' })).toBeInTheDocument()
    })
})

describe('StepModelConfig Ollama choice', () => {
    it('marks cloud keys required and keeps the Ollama key field hidden', async () => {
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 1, type: 'vision', mode: 'remote', model_name: 'gpt-4o-mini', model_provider: 'openai' },
            { id: 2, type: 'chat', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
        ])

        render(<StepModelConfig onDone={vi.fn()} />)

        const visionKey = await screen.findByLabelText('API key (required)')
        expect(visionKey).toHaveAttribute('type', 'password')
        const chatCard = screen.getByRole('heading', { name: 'Chat (AI agent)' }).closest('.model-card') as HTMLElement
        expect(within(chatCard).queryByLabelText(/API key/i)).not.toBeInTheDocument()
    })

    it('shows the compact Ollama model for OCR and chat in the Windows wizard', async () => {
        mockApi.platform = 'win32'
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 1, type: 'ocr', mode: 'local', model_name: 'easyocr' },
            { id: 2, type: 'chat', mode: 'remote', model_name: 'gpt-4o-mini', model_provider: 'openai' },
        ])

        render(<StepModelConfig onDone={vi.fn()} />)
        const modes = await screen.findAllByRole('combobox')
        fireEvent.change(modes[0], { target: { value: 'ollama' } })
        fireEvent.change(modes[2], { target: { value: 'ollama' } })

        expect(screen.getAllByRole('button', { name: 'qwen3-vl:2b-instruct' })).toHaveLength(2)
    })

    it('requires the user to choose a model before saving', async () => {
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 1, type: 'vision', mode: 'remote', model_name: 'gpt-4o-mini', model_provider: 'openai' },
        ])
        render(<StepModelConfig onDone={vi.fn()} />)
        const mode = (await screen.findAllByRole('combobox'))[0]
        fireEvent.change(mode, { target: { value: 'ollama' } })
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
        expect(await screen.findByText(/Choose an Ollama model/)).toBeInTheDocument()
        expect(mockApi.saveModelConfigs).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'qwen3-vl:4b-instruct' }))
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalledWith([
            expect.objectContaining({ mode: 'remote', model_provider: 'ollama', model_name: 'qwen3-vl:4b-instruct' }),
        ]))
    })

    it('opens Ollama help in the selected wizard language without leaving setup', async () => {
        await i18n.changeLanguage('ru')
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 1, type: 'vision', mode: 'remote', model_name: 'qwen3-vl:4b-instruct', model_provider: 'ollama' },
        ])
        render(<StepModelConfig onDone={vi.fn()} />)
        fireEvent.click(await screen.findByRole('button', { name: /Установить Ollama и выбрать модели/i }))
        expect(screen.getByRole('dialog', { name: 'Локальные модели через Ollama' })).toBeInTheDocument()
        expect(screen.queryByTestId('help-sidebar')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByDisplayValue('qwen3-vl:4b-instruct')).toBeInTheDocument()
    })
})

describe('low-memory local-only guidance', () => {
    it('links low-memory local-only users to the dedicated-server help article', async () => {
        mockApi.getSetupHardware.mockResolvedValue({ platform: 'darwin', ramGb: 8, gpu: null, ollamaAvailable: false, ollamaModels: [] })

        render(<MemoryRouter><StepHardwareConfirm privacyPreference="local_only" onConfirm={vi.fn()} onBack={vi.fn()} /></MemoryRouter>)

        expect(await screen.findByText(i18n.t('wizard.hardware.lowRamLocalNotice'))).toBeInTheDocument()
        expect(screen.getByRole('link', { name: i18n.t('wizard.hardware.learnOllama') })).toHaveAttribute('href', '/help/local-ollama')
    })

    it.each([
        ['cloud_ok', 8],
        ['local_only', 16],
        [null, 8],
    ] as const)('hides the guidance for privacy=%s and RAM=%s GB', async (privacyPreference, ramGb) => {
        mockApi.getSetupHardware.mockResolvedValue({ platform: 'darwin', ramGb, gpu: null, ollamaAvailable: false, ollamaModels: [] })

        render(<MemoryRouter><StepHardwareConfirm privacyPreference={privacyPreference} onConfirm={vi.fn()} onBack={vi.fn()} /></MemoryRouter>)

        await screen.findByText('Operating system')
        expect(screen.queryByText(i18n.t('wizard.hardware.lowRamLocalNotice'))).not.toBeInTheDocument()
    })

    it.each([
        ['en', /planned.*SSH.*credentials/i, /does not ask for, store, or transmit SSH credentials/i],
        ['ru', /планируем.*SSH.*учётн/i, /не запрашивает.*не хранит.*не передаёт SSH-учётные данные/i],
        ['es', /previsto.*SSH.*credenciales/i, /no solicita, almacena ni transmite credenciales SSH/i],
    ])('documents the dedicated-server roadmap in %s', (language, roadmapPattern, credentialsPattern) => {
        const bundle = i18n.getResourceBundle(language, 'translation') as {
            help: { topics: Record<string, { body: string }> }
        }
        const body = bundle.help.topics['local-ollama'].body
        expect(body).toMatch(/custom Ollama URL|пользовательского URL|URL personalizada de Ollama/i)
        expect(body).toMatch(roadmapPattern)
        expect(body).toMatch(credentialsPattern)
    })
})

describe('StepModelConfig i18n', () => {
    it('renders Russian title', async () => {
        i18n.changeLanguage('ru')
        render(<StepModelConfig onDone={vi.fn()} />)
        await waitFor(() =>
            expect(screen.getByRole('heading', { name: /Настройка моделей ИИ/i })).toBeInTheDocument()
        )
    })

    it('renders Russian Continue button', async () => {
        i18n.changeLanguage('ru')
        render(<StepModelConfig onDone={vi.fn()} />)
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /Продолжить/i })).toBeInTheDocument()
        )
    })

    it('renders Spanish title', async () => {
        i18n.changeLanguage('es')
        render(<StepModelConfig onDone={vi.fn()} />)
        await waitFor(() =>
            expect(screen.getByRole('heading', { name: /Configurar modelos de IA/i })).toBeInTheDocument()
        )
    })


    it('uses remote OpenAI defaults and hides local mode on Windows', async () => {
        mockApi.platform = 'win32'
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 1, type: 'vision', mode: 'local', model_name: 'Qwen/Qwen2-VL-2B-Instruct' },
            { id: 2, type: 'embedding', mode: 'local', model_name: 'nomic-ai/nomic-embed-text-v1.5' },
        ])

        render(<StepModelConfig onDone={vi.fn()} />)

        expect(await screen.findByText(/Built-in local models are not available/i)).toBeInTheDocument()
        expect(screen.queryByRole('option', { name: /^Local \(GPU \/ CPU\)$/i })).not.toBeInTheDocument()
        expect(screen.getAllByDisplayValue('gpt-4o-mini').length).toBeGreaterThanOrEqual(1)
        expect(screen.getByDisplayValue('text-embedding-3-small')).toBeInTheDocument()
    })

    it('saves Windows first-run model configs as remote OpenAI configs', async () => {
        mockApi.platform = 'win32'
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 1, type: 'vision', mode: 'local', model_name: 'Qwen/Qwen2-VL-2B-Instruct' },
            { id: 2, type: 'embedding', mode: 'local', model_name: 'nomic-ai/nomic-embed-text-v1.5' },
        ])

        render(<StepModelConfig onDone={vi.fn()} />)
        fireEvent.click(await screen.findByRole('button', { name: /Continue/i }))

        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalled())
        const saved = mockApi.saveModelConfigs.mock.calls[0][0]
        expect(saved).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: 'vision', mode: 'remote', model_provider: 'openai', model_name: 'gpt-4o-mini' }),
            expect.objectContaining({ type: 'embedding', mode: 'remote', model_provider: 'openai', model_name: 'text-embedding-3-small' }),
        ]))
    })
})

describe('StepModelConfig guided preset review', () => {
    const hardware = { platform: 'darwin' as const, ramGb: 32, gpu: 'Apple GPU', ollamaAvailable: true, ollamaModels: [] }
    const hybridAnswers: GuidedSetupAnswers = {
        privacy: 'derived_text_cloud',
        availableApiKeys: ['openai'],
        providerSelection: 'selected',
    }

    const renderPreset = (preset: PresetId, answers = hybridAnswers) => render(
        <StepModelConfig
            onDone={vi.fn()}
            selectedPresetId={preset}
            guidedAnswers={answers}
            hardware={hardware}
        />,
    )

    it('applies the selected preset to all six editable model roles', async () => {
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 10, type: 'vision', mode: 'remote', model_name: 'old-vision' },
            { id: 11, type: 'clip', mode: 'remote', model_name: 'old-clip' },
            { id: 12, type: 'ocr', mode: 'remote', model_name: 'old-ocr' },
            { id: 13, type: 'embedding', mode: 'local', model_name: 'old-embedding' },
            { id: 14, type: 'translator', mode: 'local', model_name: 'old-translator' },
            { id: 15, type: 'chat', mode: 'local', model_name: 'old-chat' },
        ])

        renderPreset('hybrid')

        expect(await screen.findByDisplayValue('Qwen/Qwen2-VL-2B-Instruct')).toBeInTheDocument()
        expect(screen.getByDisplayValue('ViT-B-32')).toBeInTheDocument()
        expect(screen.getByDisplayValue('easyocr')).toBeInTheDocument()
        expect(screen.getByDisplayValue('text-embedding-3-small')).toBeInTheDocument()
        expect(within(screen.getByRole('heading', { name: /Translator/ }).closest('.model-card') as HTMLElement).getByDisplayValue('gpt-4o-mini')).toBeInTheDocument()
        expect(within(screen.getByRole('heading', { name: /Chat/ }).closest('.model-card') as HTMLElement).getByDisplayValue('gpt-4o-mini')).toBeInTheDocument()
        expect(document.querySelectorAll('.model-card__title')).toHaveLength(6)
    })

    it('keeps Windows preset roles remote-only in the editable review', async () => {
        mockApi.platform = 'win32'
        const windowsHardware = { ...hardware, platform: 'win32' as const, ollamaAvailable: true }
        render(
            <StepModelConfig
                onDone={vi.fn()}
                selectedPresetId="local-ollama"
                guidedAnswers={{ ...hybridAnswers, privacy: 'local_only', availableApiKeys: [], providerSelection: 'none' }}
                hardware={windowsHardware}
            />,
        )

        await waitFor(() => expect(screen.getAllByDisplayValue('qwen3-vl:2b-instruct').length).toBeGreaterThan(1))
        expect(screen.getAllByRole('combobox').filter(select => select.getAttribute('value') === 'local')).toHaveLength(0)
        for (const select of screen.getAllByRole('combobox').filter(element => element.parentElement?.textContent?.includes('Processing mode'))) {
            expect(select).toHaveValue('ollama')
        }
    })

    it('keeps deliberately unconfigured Windows hybrid cloud roles empty without a compatible key', async () => {
        mockApi.platform = 'win32'
        const windowsHardware = { ...hardware, platform: 'win32' as const, ollamaAvailable: true }
        render(
            <StepModelConfig
                onDone={vi.fn()}
                selectedPresetId="hybrid"
                guidedAnswers={{
                    privacy: 'derived_text_cloud',
                    availableApiKeys: [],
                    providerSelection: 'none',
                }}
                hardware={windowsHardware}
                chatPlacement="cloud"
            />,
        )

        const chatCard = (await screen.findByRole('heading', { name: /Chat/ })).closest('.model-card') as HTMLElement
        expect(within(chatCard).getByLabelText('Processing mode')).toHaveValue('remote')
        expect(within(chatCard).getByLabelText('Provider')).toHaveValue('')
        expect(within(chatCard).getByLabelText('Model name / HuggingFace ID')).toHaveValue('')
    })

    it('saves manual edits made after applying a preset', async () => {
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 20, type: 'chat', mode: 'local', model_name: 'old-chat' },
        ])
        renderPreset('gemini-free', {
            ...hybridAnswers,
            privacy: 'cloud_ok',
            availableApiKeys: [],
        })

        await screen.findByRole('heading', { name: /Chat/ })
        const chatCard = screen.getByRole('heading', { name: /Chat/ }).closest('.model-card') as HTMLElement
        fireEvent.change(within(chatCard).getByLabelText('Model name / HuggingFace ID'), { target: { value: 'manual-chat-model' } })
        fireEvent.click(screen.getByRole('checkbox', { name: /I understand that the listed text and metadata may be sent to cloud services/i }))
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalled())
        expect(mockApi.saveModelConfigs.mock.calls[0][0]).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: 'chat', model_name: 'manual-chat-model' }),
        ]))
    })

    it('shows the hybrid data egress warning and requires acknowledgement before saving', async () => {
        renderPreset('hybrid')

        const warning = await screen.findByRole('region', { name: /Review what may leave this computer/i })
        expect(within(warning).getByText(/scene descriptions/i)).toBeInTheDocument()
        expect(within(warning).getByText(/^tags$/i)).toBeInTheDocument()
        expect(within(warning).getByText(/verbatim OCR document text/i)).toBeInTheDocument()
        expect(within(warning).getByText(/capture dates/i)).toBeInTheDocument()
        expect(within(warning).getByText(/GPS coordinates/i)).toBeInTheDocument()
        expect(within(warning).getByText(/file paths/i)).toBeInTheDocument()
        expect(within(warning).getByText(/photo pixels stay on this computer/i)).toBeInTheDocument()

        const continueButton = screen.getByRole('button', { name: 'Continue' })
        expect(continueButton).toBeDisabled()
        expect(mockApi.saveModelConfigs).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('checkbox', { name: /I understand that the listed text and metadata may be sent to cloud services/i }))
        fireEvent.click(continueButton)
        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalled())
    })

    it('keeps OCR local by default with a hybrid preset', async () => {
        renderPreset('hybrid')

        const ocrCard = (await screen.findByDisplayValue('easyocr')).closest('.model-card') as HTMLElement
        expect(within(ocrCard).getByLabelText('Processing mode')).toHaveValue('local')
        expect(screen.getByText(/photo pixels stay on this computer/i)).toBeInTheDocument()
    })

    it.each([
        ['local', 'local'],
        ['cloud', 'remote'],
    ] as const)('applies the selected hybrid chat placement (%s)', async (chatPlacement, expectedMode) => {
        render(
            <StepModelConfig
                onDone={vi.fn()}
                selectedPresetId="hybrid"
                guidedAnswers={hybridAnswers}
                hardware={hardware}
                chatPlacement={chatPlacement}
            />,
        )

        const chatCard = (await screen.findByRole('heading', { name: /Chat/ })).closest('.model-card') as HTMLElement
        expect(within(chatCard).getByLabelText('Processing mode')).toHaveValue(expectedMode)
        if (expectedMode === 'remote') {
            expect(within(chatCard).getByLabelText('Provider')).toHaveValue('openai')
        } else {
            expect(within(chatCard).getByDisplayValue('Qwen/Qwen3-1.7B')).toBeInTheDocument()
        }
    })

    it('requires the same acknowledgement when document OCR is changed to a cloud provider', async () => {
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 40, type: 'ocr', mode: 'local', model_name: 'easyocr' },
        ])
        render(
            <StepModelConfig
                onDone={vi.fn()}
                guidedAnswers={{ ...hybridAnswers, privacy: 'cloud_ok', }}
                hardware={hardware}
            />,
        )

        const ocrCard = (await screen.findByDisplayValue('easyocr')).closest('.model-card') as HTMLElement
        fireEvent.change(within(ocrCard).getByLabelText('Processing mode'), { target: { value: 'remote' } })

        const warning = await screen.findByRole('region', { name: /Review what may leave this computer/i })
        expect(within(warning).getByText(/remote OCR sends the document image to the selected provider/i)).toBeInTheDocument()
        expect(within(warning).getByText(/scene descriptions/i)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
        fireEvent.click(screen.getByRole('checkbox', { name: /I understand that the listed text and metadata may be sent to cloud services/i }))
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalled())
    })

    it('offers one-click NLLB replacements for declared cloud keys and detected Ollama', async () => {
        const firstRender = renderPreset('local-built-in', {
            ...hybridAnswers,
            privacy: 'cloud_ok',
            availableApiKeys: ['openai', 'google_genai'],
        })

        const translatorHeading = await screen.findByRole('heading', { name: /Translator/ })
        const translatorCard = translatorHeading.closest('.model-card') as HTMLElement
        expect(within(translatorCard).getByText(/NLLB-200.*CC BY-NC 4.0/i)).toBeInTheDocument()
        expect(within(translatorCard).getByDisplayValue('facebook/nllb-200-distilled-600M')).toBeInTheDocument()
        expect(within(translatorCard).getByRole('button', { name: 'Use OpenAI' })).toBeInTheDocument()
        expect(within(translatorCard).getByRole('button', { name: 'Use Google Gemini' })).toBeInTheDocument()
        expect(within(translatorCard).getByRole('button', { name: 'Use local Ollama' })).toBeInTheDocument()
        fireEvent.click(within(translatorCard).getByRole('button', { name: 'Use OpenAI' }))
        expect(within(translatorCard).getByLabelText('Processing mode')).toHaveValue('remote')
        expect(within(translatorCard).getByLabelText('Provider')).toHaveValue('openai')
        expect(within(translatorCard).getByDisplayValue('gpt-4o-mini')).toBeInTheDocument()
        firstRender.unmount()

        const secondRender = renderPreset('local-built-in', {
            ...hybridAnswers,
            privacy: 'cloud_ok',
            availableApiKeys: ['openai', 'google_genai'],
        })
        const secondTranslator = (await screen.findByRole('heading', { name: /Translator/ })).closest('.model-card') as HTMLElement
        fireEvent.click(within(secondTranslator).getByRole('button', { name: 'Use local Ollama' }))
        expect(within(secondTranslator).getByLabelText('Processing mode')).toHaveValue('ollama')
        expect(within(secondTranslator).getByDisplayValue('qwen3-vl:2b-instruct')).toBeInTheDocument()
        secondRender.unmount()
    })

    it('keeps the NLLB license notice and allows manual editing when no replacement is available', async () => {
        const noReplacementHardware = { ...hardware, ollamaAvailable: false }
        mockApi.getModelConfigs.mockResolvedValue([])
        render(
            <StepModelConfig
                onDone={vi.fn()}
                selectedPresetId="local-built-in"
                guidedAnswers={{ ...hybridAnswers, privacy: 'local_only', availableApiKeys: [], providerSelection: 'none' }}
                hardware={noReplacementHardware}
            />,
        )

        const translatorCard = (await screen.findByRole('heading', { name: /Translator/ })).closest('.model-card') as HTMLElement
        expect(within(translatorCard).getByText(/NLLB-200.*CC BY-NC 4.0/i)).toBeInTheDocument()
        expect(within(translatorCard).getByText(/No suggested replacement is available/i)).toBeInTheDocument()
        fireEvent.change(within(translatorCard).getByLabelText('Model name / HuggingFace ID'), { target: { value: 'custom-local-translator' } })
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalledWith(expect.arrayContaining([
            expect.objectContaining({ type: 'translator', model_name: 'custom-local-translator' }),
        ])))
    })

    it('reuses the saved edited config after returning to review instead of reapplying the preset', async () => {
        mockApi.getModelConfigs.mockResolvedValue([
            { id: 30, type: 'chat', mode: 'local', model_name: 'old-chat' },
        ])
        const onDone = vi.fn()
        const first = render(
            <StepModelConfig
                onDone={onDone}
                selectedPresetId="gemini-free"
                guidedAnswers={{ ...hybridAnswers, privacy: 'cloud_ok', availableApiKeys: [] }}
                hardware={hardware}
            />,
        )
        await screen.findByRole('heading', { name: /Chat/ })
        const chatCard = screen.getByRole('heading', { name: /Chat/ }).closest('.model-card') as HTMLElement
        fireEvent.change(within(chatCard).getByLabelText('Model name / HuggingFace ID'), { target: { value: 'my-reviewed-chat-model' } })
        fireEvent.click(screen.getByRole('checkbox', { name: /I understand that the listed text and metadata may be sent to cloud services/i }))
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(onDone).toHaveBeenCalled())
        const savedConfigs = onDone.mock.calls[0][0]

        first.unmount()
        render(
            <StepModelConfig
                onDone={vi.fn()}
                selectedPresetId="gemini-free"
                guidedAnswers={{ ...hybridAnswers, privacy: 'cloud_ok', availableApiKeys: [] }}
                hardware={hardware}
                initialConfigs={savedConfigs}
            />,
        )

        expect(await screen.findByDisplayValue('my-reviewed-chat-model')).toBeInTheDocument()
    })

    it('shows localized Gemini key guidance from the key field', async () => {
        for (const language of ['en', 'ru', 'es']) {
            i18n.changeLanguage(language)
            const view = renderPreset('gemini-free', {
                ...hybridAnswers,
                privacy: 'cloud_ok',
                availableApiKeys: [],
            })
            const helpButton = await screen.findByRole('button', { name: /google.*key|ключ.*google|clave.*google/i })
            fireEvent.click(helpButton)

            const dialog = await screen.findByRole('dialog')
            expect(within(dialog).getByRole('list')).toBeInTheDocument()
            expect(within(dialog).getByRole('link', { name: /AI Studio API keys|API-ключей AI Studio|claves API de AI Studio/i }))
                .toHaveAttribute('href', 'https://aistudio.google.com/api-keys')
            expect(within(dialog).getAllByText(/project|проект|proyecto/i).length).toBeGreaterThan(0)
            view.unmount()
        }
    })

    it('checks Gemini keys on demand and presents actionable provider results', async () => {
        mockApi.validateGeminiApiKey
            .mockResolvedValueOnce({ status: 'valid' })
            .mockResolvedValueOnce({ status: 'payment_required' })
            .mockResolvedValueOnce({ status: 'rate_limited' })
            .mockResolvedValueOnce({ status: 'unauthorized' })

        renderPreset('gemini-free', {
            ...hybridAnswers,
            privacy: 'cloud_ok',
            availableApiKeys: [],
        })
        await screen.findByRole('heading', { name: /vision/i })
        const keyInput = screen.getByLabelText('API key (required)')
        fireEvent.change(keyInput, { target: { value: '  no-fixed-prefix-required  ' } })

        expect(mockApi.validateGeminiApiKey).not.toHaveBeenCalled()
        const checkButton = screen.getByRole('button', { name: /check.*key|проверить.*ключ|comprobar.*clave/i })
        const expectedMessages = [
            /google accepted the test request/i,
            /billing|prepay|плат|factur/i,
            /rate limit|quota|лимит|cuota/i,
            /invalid|unauthorized|rejected|недейств|rechaz/i,
        ]
        for (const expectedMessage of expectedMessages) {
            fireEvent.click(checkButton)
            await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(expectedMessage))
        }

        expect(mockApi.validateGeminiApiKey).toHaveBeenCalledTimes(4)
        expect(mockApi.validateGeminiApiKey).toHaveBeenCalledWith('  no-fixed-prefix-required  ')

        await act(async () => { await i18n.changeLanguage('ru') })
        fireEvent.click(screen.getByRole('button', { name: /check.*key|проверить.*ключ|comprobar.*clave/i }))
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Google принял тестовый запрос/i))
        await act(async () => { await i18n.changeLanguage('es') })
        fireEvent.click(screen.getByRole('button', { name: /check.*key|проверить.*ключ|comprobar.*clave/i }))
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Google aceptó la solicitud de prueba/i))
        expect(mockApi.validateGeminiApiKey).toHaveBeenCalledTimes(6)

        await act(async () => { await i18n.changeLanguage('en') })
        fireEvent.click(screen.getByRole('checkbox', { name: /I understand that the listed text and metadata may be sent to cloud services/i }))
        fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalled())
        const savedConfigs = mockApi.saveModelConfigs.mock.calls[0][0]
        const googleConfigs = savedConfigs.filter(config => config.model_provider === 'google_genai')
        expect(googleConfigs).toHaveLength(6)
        expect(googleConfigs.every(config => config.api_key === 'no-fixed-prefix-required')).toBe(true)
    })

    it('shows a save failure outside the scrolling body and allows retry', async () => {
        const onDone = vi.fn()
        mockApi.saveModelConfigs.mockRejectedValueOnce(new Error('database or disk is full'))
        render(<StepModelConfig compact onDone={onDone} selectedPresetId="gemini-free"
            guidedAnswers={{ ...hybridAnswers, privacy: 'cloud_ok', availableApiKeys: ['google_genai'] }}
            hardware={hardware} />)

        fireEvent.change(await screen.findByLabelText('API key (required)'), { target: { value: 'test-key' } })
        fireEvent.click(screen.getByRole('checkbox', { name: /I understand that the listed text and metadata may be sent to cloud services/i }))
        const button = screen.getByRole('button', { name: 'Continue' })
        fireEvent.click(button)

        const message = await screen.findByRole('alert')
        expect(message).toHaveTextContent('database or disk is full')
        expect(message.closest('.wizard-model-setup__body')).toBeNull()
        expect(button).toBeEnabled()
        expect(onDone).not.toHaveBeenCalled()
        fireEvent.click(button)
        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    })

    it('keeps Gemini setup deferrable and labels empty-key roles as not configured', async () => {
        const onDone = vi.fn()
        render(
            <StepModelConfig
                onDone={onDone}
                selectedPresetId="gemini-free"
                guidedAnswers={{ ...hybridAnswers, privacy: 'cloud_ok', availableApiKeys: [] }}
                hardware={hardware}
            />,
        )
        expect(await screen.findByText(/not configured until you add a key/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('checkbox', { name: /I understand that the listed text and metadata may be sent to cloud services/i }))
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(mockApi.saveModelConfigs).toHaveBeenCalled())
        expect(mockApi.saveModelConfigs.mock.calls[0][0]).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: 'chat', model_provider: 'google_genai', api_key: '' }),
        ]))
        expect(onDone).toHaveBeenCalled()
    })
})

describe('Gemini free-tier preset guidance', () => {
    it('explains variable project limits and free-tier data use before the user chooses the preset', () => {
        render(
            <StepPresetChoice
                answers={{ privacy: 'cloud_ok', availableApiKeys: [] }}
                hardware={{ platform: 'darwin', ramGb: 16, ollamaAvailable: true }}
                onSelect={vi.fn()}
                onBack={vi.fn()}
            />,
        )

        expect(screen.getByText(/token charges are \$0.*project.*model.*limits.*large archives/i)).toBeInTheDocument()
        expect(screen.getByRole('note')).toHaveTextContent(/free tier.*may be used to improve google.*paid tier/i)
    })

    it('provides translated Gemini guide, billing, quota, and data-use copy in every supported language', async () => {
        const keys = [
            'wizard.presetSelection.geminiFreeDataWarning',
            'wizard.presets.geminiFree.description',
            'wizard.stepModelConfig.geminiHelpTitle',
            'wizard.stepModelConfig.geminiHelpStep1',
            'wizard.stepModelConfig.geminiHelpStep2',
            'wizard.stepModelConfig.geminiHelpStep3',
            'wizard.stepModelConfig.geminiHelpStep4',
            'wizard.stepModelConfig.geminiHelpExistingKey',
            'wizard.stepModelConfig.geminiHelpWorkspace',
            'wizard.stepModelConfig.geminiKeysDiffer',
            'wizard.stepModelConfig.geminiKeyValid',
            'wizard.stepModelConfig.geminiKeyPaymentRequired',
            'wizard.stepModelConfig.geminiKeyRateLimited',
            'wizard.stepModelConfig.geminiKeyUnauthorized',
            'wizard.stepModelConfig.geminiKeyForbidden',
            'wizard.stepModelConfig.geminiKeyRequestFailed',
            'wizard.stepModelConfig.geminiKeyNetworkError',
        ]

        for (const language of ['en', 'ru', 'es']) {
            await act(async () => { await i18n.changeLanguage(language) })
            for (const key of keys) expect(i18n.t(key)).not.toBe(key)
        }
    })
})

describe('applyWindowsRemoteModelDefaults', () => {
    it('keeps existing non-local remote provider settings', () => {
        const result = applyWindowsRemoteModelDefaults([
            { id: 1, type: 'chat', mode: 'remote', model_name: 'gemini-2.0-flash', model_provider: 'google_genai' },
        ])

        expect(result[0]).toEqual(expect.objectContaining({
            mode: 'remote',
            model_provider: 'google_genai',
            model_name: 'gemini-2.0-flash',
        }))
    })

    it('keeps an explicit Ollama choice while its model name is being selected', () => {
        const result = applyWindowsRemoteModelDefaults([
            { id: 1, type: 'ocr', mode: 'remote', model_name: '', model_provider: 'ollama' },
        ])

        expect(result[0]).toEqual(expect.objectContaining({
            mode: 'remote',
            model_provider: 'ollama',
            model_name: '',
        }))
    })
})
