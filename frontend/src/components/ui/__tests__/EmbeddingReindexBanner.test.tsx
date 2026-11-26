import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { getReindexStatus, MODEL_CONFIGS_CHANGED_EVENT } from '@/api/client'
import { EmbeddingReindexBanner } from '../EmbeddingReindexBanner'

vi.mock('@/api/client', async importOriginal => ({
    ...await importOriginal<typeof import('@/api/client')>(),
    getReindexStatus: vi.fn(),
}))

const ready = { needed: false, total: 9, indexed: 9, state: 'ready', failed: 0 } as const

afterEach(() => {
    vi.resetAllMocks()
    vi.useRealTimers()
})

async function embeddingSaved() {
    await act(async () => {
        window.dispatchEvent(new CustomEvent(MODEL_CONFIGS_CHANGED_EVENT, { detail: 'embedding' }))
    })
}

it('refreshes immediately after an embedding save and announces completion after indexing', async () => {
    vi.useFakeTimers()
    vi.mocked(getReindexStatus).mockResolvedValue(ready)
    await act(async () => {
        render(<MemoryRouter><EmbeddingReindexBanner /></MemoryRouter>)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    vi.mocked(getReindexStatus).mockResolvedValue({ ...ready, needed: true, indexed: 2, state: 'indexing' })
    await embeddingSaved()
    expect(screen.getByRole('status')).toHaveTextContent('Indexing search: 2 of 9 photos.')
    expect(screen.getByRole('link')).toHaveAttribute('href', '/processing')

    vi.mocked(getReindexStatus).mockResolvedValue(ready)
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(screen.getByRole('status')).toHaveTextContent('Search is ready.')
})

it('announces a reused index immediately and distinguishes failed photos', async () => {
    vi.mocked(getReindexStatus).mockResolvedValue(ready)
    render(<MemoryRouter><EmbeddingReindexBanner /></MemoryRouter>)
    await embeddingSaved()
    expect(screen.getByRole('status')).toHaveTextContent('Search is ready.')

    vi.mocked(getReindexStatus).mockResolvedValue({
        ...ready, needed: true, indexed: 7, state: 'incomplete', failed: 2,
    })
    await embeddingSaved()
    expect(screen.getByRole('status')).toHaveTextContent('Search index incomplete: 7 of 9 photos.')
    expect(screen.getByRole('status')).toHaveTextContent('Failed photos: 2.')
})
