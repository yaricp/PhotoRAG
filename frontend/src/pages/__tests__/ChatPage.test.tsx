import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { server } from '@/test/server'
import { http, HttpResponse } from 'msw'
import { makeChatResponse, makePhoto } from '@/test/factories'
import { ChatPage } from '../ChatPage'
import { useChatStore } from '@/stores/useChatStore'
import i18n from '@/i18n'

vi.mock('@/api/base', () => ({ getBaseUrl: async () => 'http://localhost:8000' }))

beforeAll(() => {
    // jsdom doesn't implement scrollIntoView
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
})

beforeEach(() => {
    useChatStore.getState().clearConversation()
    localStorage.clear()
})

afterEach(() => { i18n.changeLanguage('en') })

const renderPage = () =>
    render(
        <MemoryRouter>
            <ChatPage />
        </MemoryRouter>
    )

describe('ChatPage', () => {
    it('renders the message input and send button', () => {
        renderPage()
        expect(screen.getByPlaceholderText(/ask something/i)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /send/i })).toBeInTheDocument()
    })

    it('renders the undo button', () => {
        renderPage()
        expect(screen.getByRole('button', { name: /undo/i })).toBeInTheDocument()
    })

    it('sends plain message when no photos selected', async () => {
        let capturedBody: any = null
        server.use(
            http.post('http://localhost:8000/api/chat/', async ({ request }) => {
                capturedBody = await request.json()
                return HttpResponse.json(makeChatResponse({ response: 'ok' }))
            })
        )
        renderPage()
        const textarea = screen.getByPlaceholderText(/ask something/i)
        fireEvent.change(textarea, { target: { value: 'Hello' } })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText('ok')).toBeInTheDocument())
        expect(capturedBody.message).toBe('Hello')
        expect(capturedBody.message).not.toContain('Selected photo IDs')
    })

    it('shows checkbox on context photo when photos arrive', async () => {
        const photo = makePhoto({ id: 99 })
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ ...makeChatResponse(), photos: [photo] })
            )
        )
        renderPage()
        const textarea = screen.getByPlaceholderText(/ask something/i)
        fireEvent.change(textarea, { target: { value: 'find' } })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() =>
            expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(1)
        )
    })

    it('uses thumbnails for chat context photo images', async () => {
        const photo = makePhoto({ id: 99 })
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ ...makeChatResponse(), photos: [photo] })
            )
        )
        renderPage()
        const textarea = screen.getByPlaceholderText(/ask something/i)
        fireEvent.change(textarea, { target: { value: 'find' } })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByRole('img')).toBeInTheDocument())
        const img = screen.getByRole('img')
        expect(img.getAttribute('src')).toContain('thumbnail=1')
        expect(img.getAttribute('src')).toContain('width=360')
        expect(img.getAttribute('src')).toContain('height=270')
    })


    it('keeps unsent draft text after leaving and returning to chat', () => {
        const first = renderPage()
        const textarea = screen.getByPlaceholderText(/ask something/i)
        fireEvent.change(textarea, { target: { value: 'draft question' } })
        first.unmount()

        renderPage()
        expect(screen.getByPlaceholderText(/ask something/i)).toHaveValue('draft question')
    })

    it('keeps selected context photos after leaving and returning to chat', async () => {
        const photo = makePhoto({ id: 99 })
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ ...makeChatResponse(), photos: [photo] })
            )
        )
        const first = renderPage()
        const textarea = screen.getByPlaceholderText(/ask something/i)
        fireEvent.change(textarea, { target: { value: 'find' } })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(1))

        const photoCheckbox = screen.getAllByRole('checkbox')[1] as HTMLInputElement
        fireEvent.click(photoCheckbox)
        expect(photoCheckbox.checked).toBe(true)
        first.unmount()

        renderPage()
        await waitFor(() => expect((screen.getAllByRole('checkbox')[1] as HTMLInputElement).checked).toBe(true))
    })

    it('undo button calls undo API and shows result', async () => {
        server.use(
            http.post('http://localhost:8000/api/history/undo/', () =>
                HttpResponse.json({ status: 'ok', detail: 'Undone: create_folder' })
            )
        )
        renderPage()
        fireEvent.click(screen.getByRole('button', { name: /undo/i }))
        await waitFor(() =>
            expect(screen.getByText(/Undone: create_folder/i)).toBeInTheDocument()
        )
    })

    it('renders Russian agent UI', () => {
        i18n.changeLanguage('ru')
        renderPage()
        expect(screen.getByPlaceholderText('Спросите что-нибудь о ваших фотографиях...')).toBeInTheDocument()
    })

    it('shows a localized message for a 402 provider billing error', async () => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: 'raw backend detail' }, { status: 402 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(/prepayment/i)).toBeInTheDocument())
        expect(screen.queryByText(/raw backend detail/)).not.toBeInTheDocument()
    })

    it('shows a localized 404 message for a 422 model-not-found provider error', async () => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: 'Model not found: gemini-2.0-flash — use gemini-2.5-flash' }, { status: 422 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(/model was not found/i)).toBeInTheDocument())
        expect(screen.queryByText(/gemini-2.0-flash/)).not.toBeInTheDocument()
    })

    it('falls back to raw message for a 422 validation error with array detail', async () => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: [{ msg: 'field required' }] }, { status: 422 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(/API error 422/)).toBeInTheDocument())
        expect(screen.queryByText(/model was not found/i)).not.toBeInTheDocument()
    })

    it('shows the Russian 404 message for a 422 model-not-found error in RU locale', async () => {
        i18n.changeLanguage('ru')
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: 'Model not found' }, { status: 422 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText('Спросите что-нибудь о ваших фотографиях...'), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /отправить/i }))
        await waitFor(() => expect(screen.getByText(/Модель не найдена/)).toBeInTheDocument())
        expect(screen.queryByText(/Model not found/)).not.toBeInTheDocument()
    })
})
