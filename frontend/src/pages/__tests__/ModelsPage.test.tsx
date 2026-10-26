import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { server } from '@/test/server'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import i18n from '@/i18n'
import { ModelsPage } from '../ModelsPage'

vi.mock('@/api/base', () => ({ getBaseUrl: async () => 'http://localhost:8000' }))

beforeEach(() => {
    Object.defineProperty(window, 'electronAPI', {
        value: { platform: 'darwin' },
        writable: true,
        configurable: true,
    })
})

afterEach(() => { i18n.changeLanguage('en') })

describe('ModelsPage i18n', () => {
    it('shows the read-only shared Ollama context and selection reason', async () => {
        i18n.changeLanguage('ru')
        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'vision', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
                { id: 2, type: 'chat', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
            ])),
            http.get('http://localhost:8000/api/models/ollama-policy', () => HttpResponse.json([
                { type: 'vision', model_name: 'qwen3-vl:2b-instruct', workload_roles: ['chat', 'vision'], effective_num_ctx: 8192, reason: 'English fallback', reason_code: 'capacity_bounded', vision_capable: true, capacity_known: true, native_num_ctx: 262144, local: true, host_memory_gib: 8 },
                { type: 'chat', model_name: 'qwen3-vl:2b-instruct', workload_roles: ['chat', 'vision'], effective_num_ctx: 8192, reason: 'English fallback', reason_code: 'capacity_bounded', vision_capable: true, capacity_known: true, native_num_ctx: 262144, local: true, host_memory_gib: 8 },
            ])),
        )

        render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        const vision = (await screen.findByText('Зрение (описание фото)')).closest('.model-card') as HTMLElement
        const chat = screen.getByText('Чат (ИИ-агент)').closest('.model-card') as HTMLElement
        expect(await within(vision).findByText('Контекстное окно: 8192 токенов')).toBeInTheDocument()
        expect(within(vision).getByText('Автоматически выбрано для задачи «обработка изображений» с учётом 8.0 ГиБ ОЗУ и встроенного лимита модели (262144 токенов). Это не гарантирует, что модель поместится в память.')).toBeInTheDocument()
        expect(within(chat).getByText('Контекстное окно: 8192 токенов')).toBeInTheDocument()
    })

    it('reuses an installed Ollama model without opening a download dialog', async () => {
        const list = vi.fn().mockResolvedValue(['qwen3-vl:2b-instruct'])
        const pull = vi.fn()
        window.electronAPI = {
            platform: 'darwin', listOllamaModels: list, pullOllamaModel: pull,
            onOllamaPullProgress: vi.fn().mockReturnValue(() => {}),
        } as unknown as typeof window.electronAPI
        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'vision', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
                { id: 2, type: 'chat', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
            ])),
            http.put('http://localhost:8000/api/models/:type', async ({ params, request }) =>
                HttpResponse.json({ ...await request.json() as object, id: params.type === 'vision' ? 1 : 2, type: params.type })),
        )
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        const vision = (await screen.findByText('Vision (photo descriptions)')).closest('.model-card') as HTMLElement
        const chat = screen.getByText('Chat (AI agent)').closest('.model-card') as HTMLElement

        fireEvent.click(within(vision).getByRole('button', { name: 'Save' }))
        await within(vision).findByText('Configuration saved')
        fireEvent.click(within(chat).getByRole('button', { name: 'Save' }))
        await within(chat).findByText('Configuration saved')

        expect(list).toHaveBeenCalledTimes(2)
        expect(pull).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('shares one background pull while other model cards remain usable', async () => {
        let finishPull: (() => void) | undefined
        let reportProgress: ((progress: { model: string; status: string; total: number; completed: number; done: boolean }) => void) | undefined
        const pull = vi.fn().mockImplementation(() => new Promise<void>(resolve => { finishPull = resolve }))
        window.electronAPI = {
            platform: 'darwin', listOllamaModels: vi.fn().mockResolvedValue([]), pullOllamaModel: pull,
            onOllamaPullProgress: vi.fn().mockImplementation(callback => {
                reportProgress = callback
                return () => {}
            }),
        } as unknown as typeof window.electronAPI
        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'vision', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
                { id: 2, type: 'chat', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
            ])),
            http.put('http://localhost:8000/api/models/:type', async ({ params, request }) =>
                HttpResponse.json({ ...await request.json() as object, id: params.type === 'vision' ? 1 : 2, type: params.type })),
        )
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        const vision = (await screen.findByText('Vision (photo descriptions)')).closest('.model-card') as HTMLElement
        const chat = screen.getByText('Chat (AI agent)').closest('.model-card') as HTMLElement

        fireEvent.click(within(vision).getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(pull).toHaveBeenCalledTimes(1))
        expect(within(chat).getByRole('button', { name: 'Save' })).toBeEnabled()
        fireEvent.click(within(chat).getByRole('button', { name: 'Save' }))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        act(() => reportProgress?.({ model: 'qwen3-vl:2b-instruct', status: 'pulling', total: 100, completed: 40, done: false }))
        await waitFor(() => expect(within(vision).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40'))
        expect(within(chat).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
        await act(async () => finishPull?.())
        await within(vision).findByText('Configuration saved')
        await within(chat).findByText('Configuration saved')
        expect(pull).toHaveBeenCalledTimes(1)
    })

    it('shows the compact Ollama model for OCR and chat on Windows', async () => {
        Object.defineProperty(window, 'electronAPI', {
            value: { platform: 'win32' },
            writable: true,
            configurable: true,
        })
        server.use(
            http.get('http://localhost:8000/api/models/', () =>
                HttpResponse.json([
                    { id: 1, type: 'ocr', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
                    { id: 2, type: 'chat', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
                ])
            )
        )

        render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        const ocrCard = (await screen.findByText('OCR (text extraction)')).closest('.model-card') as HTMLElement
        const chatCard = screen.getByText('Chat (AI agent)').closest('.model-card') as HTMLElement
        const ocrSuggestion = within(ocrCard).getByRole('button', { name: 'qwen3-vl:2b-instruct' })
        expect(ocrSuggestion).toBeInTheDocument()
        expect(within(chatCard).getByRole('button', { name: 'qwen3-vl:2b-instruct' })).toBeInTheDocument()
        const ocrProvider = within(ocrCard).getAllByRole('combobox')[1]
        expect(ocrProvider.compareDocumentPosition(ocrSuggestion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('renders clearer Russian model labels', async () => {
        i18n.changeLanguage('ru')
        server.use(
            http.get('http://localhost:8000/api/models/', () =>
                HttpResponse.json([
                    { id: 1, type: 'vision', mode: 'remote', model_name: 'gpt-4o-mini' },
                    { id: 2, type: 'clip', mode: 'remote', model_name: 'gpt-4o-mini' },
                    { id: 3, type: 'embedding', mode: 'remote', model_name: 'text-embedding-3-small' },
                ])
            )
        )
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        expect(await screen.findByText('Зрение (описание фото)')).toBeInTheDocument()
        expect(await screen.findByText('CLIP (теги и категории)')).toBeInTheDocument()
        expect(await screen.findByText('Эмбеддинг (семантический поиск)')).toBeInTheDocument()
    })

    it('renders Russian models description', async () => {
        i18n.changeLanguage('ru')
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        expect(await screen.findByText(/Выберите модель для каждой функции/)).toBeInTheDocument()
    })

    it('warns beside remote OCR and labels its provider key as required', async () => {
        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'ocr', mode: 'local', model_name: 'easyocr' },
            ])),
        )
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)

        const ocr = (await screen.findByText('OCR (text extraction)')).closest('.model-card') as HTMLElement
        fireEvent.change(within(ocr).getAllByRole('combobox')[0], { target: { value: 'remote' } })
        expect(within(ocr).getByRole('alert')).toHaveTextContent(/personal information.*verbatim text.*third-party/i)
        expect(within(ocr).getByText('API key (required)')).toBeInTheDocument()
    })

    it('localizes the remote OCR warning and hides it for local OCR', async () => {
        i18n.changeLanguage('ru')
        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'ocr', mode: 'remote', model_name: 'gpt-4o-mini', model_provider: 'openai', api_key: 'test-key' },
            ])),
        )
        const remote = render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        expect(await screen.findByText(/личные данные.*точный текст.*сторонний провайдер/i)).toBeInTheDocument()
        remote.unmount()

        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'ocr', mode: 'local', model_name: 'easyocr' },
            ])),
        )
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)
        const ocr = (await screen.findByText('OCR (распознавание текста)')).closest('.model-card') as HTMLElement
        expect(within(ocr).queryByRole('alert')).not.toBeInTheDocument()
    })

    it('shows a required key for auto-detect providers and hides it for keyless providers', async () => {
        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'vision', mode: 'remote', model_name: 'gpt-4o-mini', api_key: '' },
                { id: 2, type: 'chat', mode: 'remote', model_name: 'qwen3-vl:2b-instruct', model_provider: 'ollama' },
                { id: 3, type: 'translator', mode: 'remote', model_name: '', model_provider: 'libretranslate', url: 'http://localhost:5000' },
            ])),
        )
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)

        const vision = (await screen.findByText('Vision (photo descriptions)')).closest('.model-card') as HTMLElement
        const chat = screen.getByText('Chat (AI agent)').closest('.model-card') as HTMLElement
        const translator = screen.getByText('Translator (description language)').closest('.model-card') as HTMLElement
        expect(within(vision).getByText('API key (required)')).toBeInTheDocument()
        expect(within(chat).queryByLabelText(/API key/i)).not.toBeInTheDocument()
        expect(within(translator).queryByLabelText(/API key/i)).not.toBeInTheDocument()
    })

    it('opens Gemini key help on the Models page when the key is empty', async () => {
        server.use(
            http.get('http://localhost:8000/api/models/', () => HttpResponse.json([
                { id: 1, type: 'chat', mode: 'remote', model_name: 'gemini-3.5-flash-lite', model_provider: 'google_genai', api_key: '' },
            ])),
        )
        render(<MemoryRouter><ModelsPage /></MemoryRouter>)

        const chatHeading = await screen.findByText('Chat (AI agent)')
        const chat = chatHeading.closest('.model-card') as HTMLElement
        fireEvent.click(within(chat).getByRole('button', { name: /google.*key/i }))
        const dialog = await screen.findByRole('dialog')
        expect(within(dialog).getByRole('link', { name: 'Open AI Studio API keys' }))
            .toHaveAttribute('href', 'https://aistudio.google.com/api-keys')
        expect(within(dialog).getByText(/project.*limits|limits.*project/i)).toBeInTheDocument()
    })


    it('hides local model mode and shows a Windows notice on Windows', async () => {
        Object.defineProperty(window, 'electronAPI', {
            value: { platform: 'win32' },
            writable: true,
            configurable: true,
        })
        server.use(
            http.get('http://localhost:8000/api/models/', () =>
                HttpResponse.json([
                    { id: 1, type: 'vision', mode: 'local', model_name: 'Qwen/Qwen2-VL-2B-Instruct' },
                    { id: 2, type: 'embedding', mode: 'local', model_name: 'nomic-ai/nomic-embed-text-v1.5' },
                ])
            )
        )

        render(<MemoryRouter><ModelsPage /></MemoryRouter>)

        expect(await screen.findByText(/Built-in local models are not available in this Windows build/i)).toBeInTheDocument()
        expect(screen.queryByRole('option', { name: /^Local \(GPU \/ CPU\)$/i })).not.toBeInTheDocument()
        expect(screen.getAllByDisplayValue('gpt-4o-mini').length).toBeGreaterThanOrEqual(1)
        expect(screen.getByDisplayValue('text-embedding-3-small')).toBeInTheDocument()
    })
})
