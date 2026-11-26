import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { FirstRunOnboarding } from '../FirstRunOnboarding'

const api = vi.hoisted(() => ({
    getSettings: vi.fn(),
    updateSetting: vi.fn(),
    getModelConfigs: vi.fn(),
    getPipelineRuns: vi.fn(),
    getFolderScanners: vi.fn(),
    getWatchers: vi.fn(),
}))

vi.mock('@/api/client', () => api)

function LocationProbe() {
    const { pathname } = useLocation()
    return <output data-testid="location">{pathname}</output>
}

function NavigationProbe() {
    const navigate = useNavigate()
    return <button onClick={() => navigate('/documents')}>Navigate away</button>
}

function activeRuns(hasUnfinishedPhaseOne = true) {
    const task = {
        id: 1,
        run_id: 1,
        photo_id: 1,
        attempt: 1,
        phase: 'phase_1',
        task_name: 'vision_task',
        status: hasUnfinishedPhaseOne ? 'pending' : 'done',
        error: null,
        skip_reason: null,
        required: true,
        started_at: null,
        finished_at: null,
        created_at: '2026-01-01T00:00:00Z',
    }
    return {
        items: [{
            run_id: 1,
            photo_id: 1,
            attempt_count: 1,
            attempts: [],
            is_task_retry: false,
            retry_tasks: [],
            source: 'scanner',
            status: 'running',
            summary: null,
            created_at: '2026-01-01T00:00:00Z',
            started_at: null,
            finished_at: null,
            queue_position: null,
            wait_seconds: 0,
            photo: { id: 1, file_path: '/photos/one.jpg', description: null, translated_description: null, ocr_text: null, tags: [], categories: [] },
            tasks: [task],
        }],
        total: 1,
        active_total: 1,
        completed_total: 0,
        page: 1,
        size: 100,
        pages: 1,
    }
}

function renderController() {
    return render(
        <MemoryRouter initialEntries={['/']}>
            <FirstRunOnboarding enabled />
            <LocationProbe />
            <NavigationProbe />
        </MemoryRouter>,
    )
}

describe('FirstRunOnboarding', () => {
    beforeEach(() => {
        vi.useRealTimers()
        api.getSettings.mockReset().mockResolvedValue({})
        api.updateSetting.mockReset().mockResolvedValue(undefined)
        api.getModelConfigs.mockReset().mockResolvedValue([
            { id: 1, type: 'vision', mode: 'remote', model_name: 'gpt-4o-mini', model_provider: 'openai', api_key: 'secret' },
        ])
        api.getPipelineRuns.mockReset().mockResolvedValue(activeRuns())
        api.getFolderScanners.mockReset().mockResolvedValue([])
        api.getWatchers.mockReset().mockResolvedValue([])
    })

    it('guides users through adding photos and opens the tour only on request', async () => {
        api.getSettings.mockResolvedValue({ setup_wizard_watchers: JSON.stringify(['/photos/inbox']) })
        api.getWatchers.mockResolvedValue([{ path: '/photos/inbox', status: 'active' }])
        renderController()

        expect(await screen.findByText(/copy or move one or more photos.*\/photos\/inbox/i)).toBeInTheDocument()
        expect(api.getPipelineRuns).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
        expect(await screen.findByText(/photorag is processing your photos/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /got it/i }))
        const tour = await screen.findByRole('button', { name: /app tour/i })
        expect(screen.queryByText(/photorag is processing your photos/i)).not.toBeInTheDocument()
        fireEvent.click(tour)
        expect(await screen.findByRole('heading', { name: /find photos by meaning/i })).toBeInTheDocument()
    })

    it('does not claim that processing is active when no photos are detected', async () => {
        api.getSettings.mockResolvedValue({ setup_wizard_watchers: JSON.stringify(['/photos/inbox']) })
        api.getWatchers.mockResolvedValue([{ path: '/photos/inbox', status: 'active' }])
        api.getPipelineRuns.mockResolvedValue({ ...activeRuns(), items: [] })
        renderController()
        fireEvent.click(await screen.findByRole('button', { name: /^continue$/i }))
        expect(await screen.findByText(/check progress in processing/i)).toBeInTheDocument()
        expect(screen.queryByText(/photorag is processing your photos/i)).not.toBeInTheDocument()
    })

    it('starts the preview on Processing, then reveals the Gallery when phase one settles', async () => {
        vi.useFakeTimers()
        api.getPipelineRuns
            .mockResolvedValueOnce(activeRuns())
            .mockResolvedValue({ ...activeRuns(false), items: [], total: 0, active_total: 0 })
        renderController()
        await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })

        expect(screen.getByText(/this is the processing tab/i)).toBeInTheDocument()
        expect(screen.getByTestId('location')).toHaveTextContent('/processing')

        await act(async () => { await vi.advanceTimersByTimeAsync(3000) })

        expect(screen.getByText(/photos appear in the gallery/i)).toBeInTheDocument()
        expect(screen.getByTestId('location')).toHaveTextContent('/')
    })

    it('ends the preview after three minutes even while phase one remains active', async () => {
        vi.useFakeTimers()
        renderController()
        await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
        expect(screen.getByText(/this is the processing tab/i)).toBeInTheDocument()

        await act(async () => { await vi.advanceTimersByTimeAsync(180_000) })

        expect(screen.getByText(/photos appear in the gallery/i)).toBeInTheDocument()
        expect(api.updateSetting).not.toHaveBeenCalled()
    })

    it('does not wait on completed scanner progress rows after phase one settles', async () => {
        vi.useFakeTimers()
        api.getPipelineRuns
            .mockResolvedValueOnce(activeRuns())
            .mockResolvedValue({ ...activeRuns(false), items: [], total: 0, active_total: 0 })
        api.getFolderScanners.mockResolvedValue([{ id: 4, path: '/photos/archive', progress: 100 }])
        renderController()
        await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })

        await act(async () => { await vi.advanceTimersByTimeAsync(3000) })

        expect(screen.getByText(/photos appear in the gallery/i)).toBeInTheDocument()
    })

    it('skips the preview and explains the Models page when no photo model is usable', async () => {
        api.getModelConfigs.mockResolvedValue([
            { id: 1, type: 'vision', mode: 'remote', model_name: 'gpt-4o-mini', model_provider: 'openai', api_key: '' },
        ])
        renderController()

        expect(await screen.findByText(/vision or tagging model with a configured provider/i)).toBeInTheDocument()
        const modelsLink = screen.getByRole('link', { name: /models page/i })
        const dialog = screen.getByRole('dialog', { name: /set up a photo model/i })
        const continueButton = screen.getByRole('button', { name: /continue to gallery/i })
        expect(modelsLink).toHaveAttribute('href', '/models')
        expect(dialog).toHaveAttribute('aria-modal', 'true')
        expect(modelsLink).toHaveFocus()
        expect(api.getPipelineRuns).not.toHaveBeenCalled()

        fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
        expect(continueButton).toHaveFocus()
        fireEvent.keyDown(document, { key: 'Tab' })
        expect(modelsLink).toHaveFocus()

        fireEvent.click(modelsLink)
        expect(screen.getByTestId('location')).toHaveTextContent('/models')
        await waitFor(() => expect(screen.queryByTestId('first-run-onboarding')).not.toBeInTheDocument())
        expect(api.updateSetting).toHaveBeenCalledWith('onboarding_completed', 'true')
    })

    it('lets a user continue from the no-model notice to the Gallery', async () => {
        api.getModelConfigs.mockResolvedValue([])
        renderController()

        fireEvent.click(await screen.findByRole('button', { name: /continue to gallery/i }))

        expect(screen.getByText(/photos appear in the gallery/i)).toBeInTheDocument()
        expect(screen.getByTestId('location')).toHaveTextContent('/')
    })

    it('keeps the preview open when a staged scan becomes visible after startup', async () => {
        vi.useFakeTimers()
        let settled = false
        api.getPipelineRuns.mockImplementation(async () => settled
            ? { ...activeRuns(false), items: [], total: 0, active_total: 0 }
            : activeRuns())
        api.getFolderScanners.mockImplementation(async () => Date.now() < 9000
            ? []
            : [{ id: 4, path: '/photos/archive', progress: settled ? 100 : 0 }])

        renderController()
        await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
        await act(async () => { await vi.advanceTimersByTimeAsync(12_000) })
        expect(screen.getByText(/this is the processing tab/i)).toBeInTheDocument()

        settled = true
        await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
        expect(screen.getByText(/photos appear in the gallery/i)).toBeInTheDocument()
    })

    it('uses a named nonmodal region for the tour so the app remains navigable', async () => {
        vi.useFakeTimers()
        api.getPipelineRuns.mockResolvedValue({ ...activeRuns(), items: [], total: 0, active_total: 0 })
        renderController()
        await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
        await act(async () => { await vi.advanceTimersByTimeAsync(12_000) })
        fireEvent.click(screen.getByRole('button', { name: /continue to tour/i }))

        const tour = screen.getByRole('region', { name: /find photos by meaning/i })
        expect(tour).toBeInTheDocument()
        expect(tour).toHaveFocus()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: /navigate away/i })).toBeInTheDocument()
    })

    it('runs the tour controls, marks it complete on Skip, and persists the flag', async () => {
        vi.useFakeTimers()
        api.getPipelineRuns.mockResolvedValue({ ...activeRuns(), items: [], total: 0, active_total: 0 })
        renderController()
        await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
        await act(async () => { await vi.advanceTimersByTimeAsync(12_000) })
        fireEvent.click(screen.getByRole('button', { name: /continue to tour/i }))

        expect(screen.getByText(/find photos by meaning/i)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /next/i }))
        expect(screen.getByText(/see photos in gallery/i)).toBeInTheDocument()
        expect(screen.getByTestId('location')).toHaveTextContent('/')
        fireEvent.click(screen.getByRole('button', { name: /^back$/i }))
        expect(screen.getByTestId('location')).toHaveTextContent('/search')
        fireEvent.click(screen.getByRole('button', { name: /skip tour/i }))

        await act(async () => { await Promise.resolve() })
        expect(api.updateSetting).toHaveBeenCalledWith('onboarding_completed', 'true')
        expect(screen.queryByTestId('first-run-onboarding')).not.toBeInTheDocument()
    })

    it('dismisses the active tour and persists completion after route navigation', async () => {
        vi.useFakeTimers()
        api.getPipelineRuns.mockResolvedValue({ ...activeRuns(), items: [], total: 0, active_total: 0 })
        renderController()
        await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
        await act(async () => { await vi.advanceTimersByTimeAsync(12_000) })
        fireEvent.click(screen.getByRole('button', { name: /continue to tour/i }))
        fireEvent.click(screen.getByRole('button', { name: /navigate away/i }))

        await act(async () => { await Promise.resolve() })
        expect(api.updateSetting).toHaveBeenCalledWith('onboarding_completed', 'true')
        expect(screen.queryByTestId('first-run-onboarding')).not.toBeInTheDocument()
    })

    it('does not start again when onboarding is already completed', async () => {
        api.getSettings.mockResolvedValue({ onboarding_completed: 'true' })
        renderController()
        await waitFor(() => expect(api.getSettings).toHaveBeenCalled())

        expect(screen.queryByTestId('first-run-onboarding')).not.toBeInTheDocument()
        expect(api.getModelConfigs).not.toHaveBeenCalled()
    })

    it('stays on the current step until the user advances and visits each screen', async () => {
        vi.useFakeTimers()
        api.getSettings.mockResolvedValue({ onboarding_completed: 'true' })
        renderController()
        await act(async () => { await Promise.resolve() })
        act(() => window.dispatchEvent(new Event('photorag:replay-onboarding-tour')))
        await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
        expect(screen.getByTestId('location')).toHaveTextContent('/search')
        for (const route of ['/', '/processing', '/folders', '/models', '/settings']) {
            fireEvent.click(screen.getByRole('button', { name: /^next$/i }))
            expect(screen.getByTestId('location').textContent).toBe(route)
        }
        fireEvent.click(screen.getByRole('button', { name: /finish/i }))
        await act(async () => { await Promise.resolve() })
        expect(api.updateSetting).toHaveBeenCalledWith('onboarding_completed', 'true')
    })

    it('starts the tour immediately when the replay event is dispatched', async () => {
        api.getSettings.mockResolvedValue({ onboarding_completed: 'true' })
        renderController()
        await waitFor(() => expect(api.getSettings).toHaveBeenCalled())

        act(() => window.dispatchEvent(new Event('photorag:replay-onboarding-tour')))

        expect(await screen.findByText(/find photos by meaning/i)).toBeInTheDocument()
    })

    it('highlights the actual search input when the route loads', async () => {
        api.getSettings.mockResolvedValue({ onboarding_completed: 'true' })
        const { container } = renderController()
        await waitFor(() => expect(api.getSettings).toHaveBeenCalled())
        const input = document.createElement('input')
        input.dataset.tourAnchor = 'semanticSearch'
        input.getBoundingClientRect = () => new DOMRect(180, 120, 320, 38)
        container.appendChild(input)
        act(() => window.dispatchEvent(new Event('photorag:replay-onboarding-tour')))
        await waitFor(() => {
            const highlight = container.querySelector('.first-run-onboarding__target')
            expect(highlight).toHaveStyle({ left: '180px', top: '120px', width: '320px' })
        })
    })
})
