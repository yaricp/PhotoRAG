import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { EmbeddingIndexes } from '../EmbeddingIndexes'
import { deleteEmbeddingIndex, getEmbeddingIndexes, rebuildEmbeddingIndex } from '@/api/client'

vi.mock('@/api/client', async importActual => ({
    ...await importActual<typeof import('@/api/client')>(),
    getEmbeddingIndexes: vi.fn(),
    deleteEmbeddingIndex: vi.fn(),
    rebuildEmbeddingIndex: vi.fn(),
}))

it('loads saved indexes only when expanded and confirms actions on the appropriate rows', async () => {
    vi.mocked(getEmbeddingIndexes).mockResolvedValue([
        { key: 'first', active: true, model: 'Nomic', provider: 'Ollama', indexed: 9, total: 9, rebuilt: 0, rebuild_state: null },
        { key: 'second', active: false, model: 'Gemini', provider: 'Google', indexed: 8, total: 9, rebuilt: 0, rebuild_state: null },
    ])
    vi.mocked(rebuildEmbeddingIndex).mockResolvedValue({ accepted: true })
    vi.mocked(deleteEmbeddingIndex).mockResolvedValue({ deleted: true })

    render(<EmbeddingIndexes />)
    expect(getEmbeddingIndexes).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Search indexes'))
    expect(await screen.findByText('Ollama · Nomic')).toBeInTheDocument()
    expect(screen.getByText('Saved · 8 of 9 photos')).toBeInTheDocument()
    const active = screen.getByText('Ollama · Nomic').closest('.embedding-indexes__row') as HTMLElement
    const saved = screen.getByText('Google · Gemini').closest('.embedding-indexes__row') as HTMLElement
    fireEvent.click(active.querySelector('summary')!)
    expect(within(active).queryByRole('button', { name: 'Delete index' })).not.toBeInTheDocument()
    fireEvent.click(within(active).getByRole('button', { name: 'Rebuild index' }))
    const rebuild = screen.getByRole('group', { name: 'Confirm index action' })
    expect(rebuild).toHaveTextContent('9 photos from saved data')
    expect(rebuildEmbeddingIndex).not.toHaveBeenCalled()
    await act(async () => fireEvent.click(within(rebuild).getByRole('button', { name: 'Rebuild index' })))
    expect(rebuildEmbeddingIndex).toHaveBeenCalledWith('first')

    fireEvent.click(saved.querySelector('summary')!)
    expect(within(saved).queryByRole('button', { name: 'Rebuild index' })).not.toBeInTheDocument()
    fireEvent.click(await within(saved).findByRole('button', { name: 'Delete index' }))
    const deletion = screen.getByRole('group', { name: 'Confirm index action' })
    expect(deletion).toHaveTextContent('Delete the index for Google · Gemini?')
    await act(async () => fireEvent.click(within(deletion).getByRole('button', { name: 'Delete index' })))
    expect(deleteEmbeddingIndex).toHaveBeenCalledWith('second')
})
