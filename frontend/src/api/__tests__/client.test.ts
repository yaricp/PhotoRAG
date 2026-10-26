import { describe, it, expect, vi } from 'vitest'
import { server } from '@/test/server'
import { http, HttpResponse } from 'msw'

vi.mock('../base', () => ({
    getBaseUrl: async () => 'http://localhost:8000'
}))

describe('api client', () => {
    it('notifies the pipeline warning when a model configuration is saved', async () => {
        server.use(
            http.put('http://localhost:8000/api/models/:type', async ({ params, request }) =>
                HttpResponse.json({ ...await request.json() as object, id: 1, type: params.type })),
        )
        const { MODEL_CONFIGS_CHANGED_EVENT, updateModelConfig } = await import('../client')
        const changed = vi.fn()
        window.addEventListener(MODEL_CONFIGS_CHANGED_EVENT, changed)

        try {
            await updateModelConfig('vision', { mode: 'local', model_name: 'qwen3-vl:2b-instruct' })
        } finally {
            window.removeEventListener(MODEL_CONFIGS_CHANGED_EVENT, changed)
        }

        expect(changed).toHaveBeenCalledOnce()
    })

    describe('photos', () => {
        it('getPhotos returns paginated result', async () => {
            const { getPhotos } = await import('../client')
            const result = await getPhotos()
            expect(result.items).toHaveLength(3)
            expect(result.total).toBe(3)
        })

        it('getPhotos passes query params', async () => {
            let capturedUrl = ''
            server.use(
                http.get('http://localhost:8000/api/photos/', ({ request }) => {
                    capturedUrl = request.url
                    return HttpResponse.json({ items: [], total: 0, page: 1, size: 20, pages: 0 })
                })
            )
            const { getPhotos } = await import('../client')
            await getPhotos({ skip: 20, is_doc: true })
            expect(capturedUrl).toContain('skip=20')
            expect(capturedUrl).toContain('is_doc=true')
        })

        it('getPhoto returns single photo', async () => {
            const { getPhoto } = await import('../client')
            const photo = await getPhoto(7)
            expect(photo.id).toBe(7)
        })

        it('deletePhoto calls DELETE endpoint', async () => {
            let method = ''
            server.use(
                http.delete('http://localhost:8000/api/photos/:id', ({ request }) => {
                    method = request.method
                    return HttpResponse.json({})
                })
            )
            const { deletePhoto } = await import('../client')
            await deletePhoto(1)
            expect(method).toBe('DELETE')
        })
    })

    describe('search', () => {
        it('searchPhotos posts query and returns results', async () => {
            let body: any = null
            server.use(
                http.post('http://localhost:8000/api/search/', async ({ request }) => {
                    body = await request.json()
                    return HttpResponse.json([])
                })
            )
            const { searchPhotos } = await import('../client')
            await searchPhotos({ text_query: 'invoice', k: 5 })
            expect(body.text_query).toBe('invoice')
            expect(body.k).toBe(5)
        })
    })

    describe('chat', () => {
        it('sendChat posts message and returns response', async () => {
            const { sendChat } = await import('../client')
            const res = await sendChat({ message: 'show docs' })
            expect(res.thread_id).toBeTruthy()
            expect(res.response).toBeTruthy()
        })
    })

    describe('system', () => {
        it('getSystemStatus returns model statuses', async () => {
            const { getSystemStatus } = await import('../client')
            const status = await getSystemStatus()
            expect(status.models).toHaveLength(3)
        })
    })

    describe('watchers', () => {
        it('getWatchers returns list', async () => {
            const { getWatchers } = await import('../client')
            const watchers = await getWatchers()
            expect(Array.isArray(watchers)).toBe(true)
        })

        it('addWatcher posts path', async () => {
            let body: any = null
            server.use(
                http.post('http://localhost:8000/api/watchers/', async ({ request }) => {
                    body = await request.json()
                    return HttpResponse.json({})
                })
            )
            const { addWatcher } = await import('../client')
            await addWatcher('/Users/test/NewPhotos', '')
            expect(body.path).toBe('/Users/test/NewPhotos')
        })

        it('deletes a folder scanner through the folder scanners API route', async () => {
            let requestedPath = ''
            server.use(
                http.delete('http://localhost:8000/api/folder_scanners/:id', ({ request }) => {
                    requestedPath = new URL(request.url).pathname
                    return HttpResponse.json({ id: 42, path: '/test', progress: 100 })
                }),
            )
            const { deleteFolderScanner } = await import('../client')

            await deleteFolderScanner(42)

            expect(requestedPath).toBe('/api/folder_scanners/42')
        })
    })

    describe('job', () => {
        it('getJob returns job for photoId', async () => {
            const { getJob } = await import('../client')
            const job = await getJob(42)
            expect(job.photo_id).toBe(42)
        })
    })

    it('apiFetch throws ApiError carrying the HTTP status', async () => {
        server.use(
            http.get('http://localhost:8000/api/photos/', () =>
                HttpResponse.json({ detail: 'quota blown' }, { status: 429 })),
        )
        const { ApiError, getPhotos } = await import('../client')
        await expect(getPhotos()).rejects.toBeInstanceOf(ApiError)
        try {
            await getPhotos()
        } catch (err) {
            expect((err as InstanceType<typeof ApiError>).status).toBe(429)
            expect((err as Error).message).toBe('quota blown')
        }
    })

    it('preserves structured provider error code and metadata', async () => {
        server.use(
            http.post('http://localhost:8000/api/chat/', () =>
                HttpResponse.json({
                    detail: {
                        code: 'OLLAMA_MODEL_NOT_INSTALLED',
                        message: 'Ollama model nomic-embed-text is not installed.',
                        model_name: 'nomic-embed-text',
                    },
                }, { status: 422 })),
        )
        const { ApiError, sendChat } = await import('../client')
        try {
            await sendChat({ message: 'find photos' })
            throw new Error('Expected sendChat to reject')
        } catch (err) {
            expect(err).toBeInstanceOf(ApiError)
            expect((err as InstanceType<typeof ApiError>).status).toBe(422)
            expect((err as InstanceType<typeof ApiError>).code).toBe('OLLAMA_MODEL_NOT_INSTALLED')
            expect((err as InstanceType<typeof ApiError>).modelName).toBe('nomic-embed-text')
            expect((err as Error).message).toContain('Ollama model')
        }
    })
})

import { makePaginatedPhotos } from '@/test/factories'

describe('garbage API client', () => {
    it('getGarbageSummary returns counts', async () => {
        server.use(
            http.get('http://localhost:8000/api/garbage/', () =>
                HttpResponse.json({ counts: { blur: 3, no_exif: 1 } })
            )
        )
        const { getGarbageSummary } = await import('../client')
        const result = await getGarbageSummary()
        expect(result.counts.blur).toBe(3)
        expect(result.counts.no_exif).toBe(1)
    })

    it('getGarbagePhotos returns paginated photos', async () => {
        server.use(
            http.get('http://localhost:8000/api/garbage/blur/photos/', () =>
                HttpResponse.json(makePaginatedPhotos())
            )
        )
        const { getGarbagePhotos } = await import('../client')
        const result = await getGarbagePhotos('blur')
        expect(result.total).toBeGreaterThanOrEqual(1)
    })
})
