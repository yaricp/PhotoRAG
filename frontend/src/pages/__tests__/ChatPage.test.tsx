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
                HttpResponse.json({ detail: {
                    code: 'BILLING_REQUIRED',
                    message: 'The AI provider reports missing billing or credits.',
                } }, { status: 402 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(/prepayment/i)).toBeInTheDocument())
        expect(screen.queryByText(/missing billing or credits/i)).not.toBeInTheDocument()
    })

    it.each([
        [401, /API key is invalid or missing/i],
        [429, /rate limit or quota exceeded/i],
    ])('localizes provider status %i', async (status, expected) => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: 'raw provider detail' }, { status })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(expected)).toBeInTheDocument())
        expect(screen.queryByText(/raw provider detail/)).not.toBeInTheDocument()
    })

    it('shows a localized Ollama installation hint including the model name', async () => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: {
                    code: 'OLLAMA_MODEL_NOT_INSTALLED',
                    message: 'Ollama model is not installed.',
                    model_name: 'nomic-embed-text',
                } }, { status: 422 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(/ollama pull nomic-embed-text/i)).toBeInTheDocument())
    })

    it.each([
        ['ru', /Модель Ollama .* не установлена/i],
        ['es', /El modelo de Ollama .* no está instalado/i],
    ])('localizes the Ollama hint in %s', async (locale, expected) => {
        i18n.changeLanguage(locale)
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: {
                    code: 'OLLAMA_MODEL_NOT_INSTALLED',
                    message: 'Ollama model is not installed.',
                    model_name: 'nomic-embed-text',
                } }, { status: 422 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(i18n.t('chat.placeholder')), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: i18n.t('chat.send') }))
        await waitFor(() => expect(screen.getByText(expected)).toBeInTheDocument())
        expect(screen.getByText(/ollama pull nomic-embed-text/i)).toBeInTheDocument()
    })

    it.each([
        ['en', /API key is invalid or missing/i, /rate limit or quota exceeded/i],
        ['ru', /API-ключ недействителен или отсутствует/i, /Превышен лимит запросов или квота/i],
        ['es', /La clave API no es válida o falta/i, /Se superó el límite de peticiones o la cuota/i],
    ])('localizes known auth and quota statuses in %s', async (locale, authText, quotaText) => {
        i18n.changeLanguage(locale)
        for (const [status, expected] of [[401, authText], [429, quotaText]] as const) {
            server.use(
                http.post('http://localhost:8000/api/chat/', () =>
                    HttpResponse.json({ detail: 'raw provider detail' }, { status })),
            )
            const { unmount } = renderPage()
            fireEvent.change(screen.getByPlaceholderText(i18n.t('chat.placeholder')), {
                target: { value: 'find photos' },
            })
            fireEvent.click(screen.getByRole('button', { name: i18n.t('chat.send') }))
            await waitFor(() => expect(screen.getByText(expected)).toBeInTheDocument())
            unmount()
        }
    })

    it('shows backend detail for an unclassified string error', async () => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: 'The selected model endpoint returned an unknown response.' }, { status: 503 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(/selected model endpoint returned an unknown response/i)).toBeInTheDocument())
    })

    it('shows a localized 404 message for a 422 model-not-found provider error', async () => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({ detail: {
                    code: 'MODEL_NOT_FOUND',
                    message: 'Model not found: gemini-2.0-flash — use gemini-2.5-flash',
                } }, { status: 422 })),
        )
        renderPage()
        fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
            target: { value: 'find photos' },
        })
        fireEvent.click(screen.getByRole('button', { name: /send/i }))
        await waitFor(() => expect(screen.getByText(/model was not found/i)).toBeInTheDocument())
        expect(screen.queryByText(/gemini-2.0-flash/)).not.toBeInTheDocument()
    })

    it('falls back to generic error for a 422 validation error with array detail', async () => {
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
                HttpResponse.json({ detail: { code: 'MODEL_NOT_FOUND', message: 'Model not found' } }, { status: 422 })),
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
