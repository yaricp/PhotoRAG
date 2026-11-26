import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import {
    makePhoto, makePaginatedPhotos, makeWatcher,
    makeJob, makeSystemStatus, makeChatResponse,
    makeTag, makeCategory, makeCamera, makeGeoposition
} from './factories'

const BASE = 'http://localhost:8000'

const photo1 = makePhoto({ id: 1, file_path: '/photos/img1.png' })
const photo2 = makePhoto({ id: 2, file_path: '/photos/img2.png', is_doc: true })
const photo3 = makePhoto({ id: 3, file_path: '/photos/img3.png' })

export const handlers = [
    http.get(`${BASE}/api/photos/`, () =>
        HttpResponse.json(makePaginatedPhotos([photo1, photo2, photo3]))
    ),

    http.get(`${BASE}/api/photos/available-dates/`, () =>
        HttpResponse.json([])
    ),

    http.get(`${BASE}/api/photos/:id`, ({ params }) =>
        HttpResponse.json(makePhoto({ id: Number(params.id) }))
    ),

    http.delete(`${BASE}/api/photos/:id`, ({ params }) =>
        HttpResponse.json(makePhoto({ id: Number(params.id) }))
    ),

    http.post(`${BASE}/api/search/`, () =>
        HttpResponse.json([{ photo: photo1, score: 0.95 }])
    ),

    http.post(`${BASE}/api/chat/`, () =>
        HttpResponse.json(makeChatResponse())
    ),

    http.get(`${BASE}/api/system/status/`, () =>
        HttpResponse.json(makeSystemStatus())
    ),

    http.get(`${BASE}/api/watchers/`, () =>
        HttpResponse.json([makeWatcher()])
    ),

    http.post(`${BASE}/api/watchers/`, () =>
        HttpResponse.json(makeWatcher())
    ),

    http.delete(`${BASE}/api/watchers/:id`, () =>
        new HttpResponse(null, { status: 204 })
    ),

    http.get(`${BASE}/api/tags/`, () =>
        HttpResponse.json([makeTag(), makeTag({ id: 2, name: 'invoice' })])
    ),

    http.get(`${BASE}/api/categories/`, () =>
        HttpResponse.json([makeCategory(), makeCategory({ id: 2, name: 'personal' })])
    ),

    http.get(`${BASE}/api/cameras/`, () =>
        HttpResponse.json([makeCamera()])
    ),

    http.get(`${BASE}/api/geopositions/`, () =>
        HttpResponse.json([makeGeoposition()])
    ),

    http.get(`${BASE}/api/jobs/:photoId`, ({ params }) =>
        HttpResponse.json(makeJob({ photo_id: Number(params.photoId) }))
    ),

    http.get(`${BASE}/api/jobs/:photoId`, ({ params }) =>
        HttpResponse.json(makeJob({ photo_id: Number(params.photoId) }))
    ),

    http.post(`${BASE}/api/watchers/`, () =>
        HttpResponse.json(makeWatcher())
    ),

    http.get(`${BASE}/api/stream/`, () =>
        new HttpResponse(null, { status: 200 })
    ),

    http.get(`${BASE}/api/photos/available-dates/`, () =>
        HttpResponse.json([])
    ),

    http.get(`${BASE}/api/system/tesseract/`, () =>
        HttpResponse.json({ available: true })
    ),

    http.get(`${BASE}/api/settings/`, () =>
        HttpResponse.json({ default_folder: '', default_language: 'en', onboarding_completed: 'true' })
    ),

    http.put(`${BASE}/api/settings/:key`, () =>
        HttpResponse.json({ key: 'default_folder', value: '' })
    ),

    http.post(`${BASE}/api/history/undo/`, () =>
        HttpResponse.json({ status: 'ok', detail: 'No action to undo.' })
    ),

    http.get(`${BASE}/api/prompts/`, () =>
        HttpResponse.json([])
    ),

    http.put(`${BASE}/api/prompts/:key`, ({ params }) =>
        HttpResponse.json({ id: 1, key: params.key, group: 'general', name: '', title: '', text: '', description: null, updated_at: null })
    ),

    http.get(`${BASE}/api/models/`, () =>
        HttpResponse.json([])
    ),

    http.get(`${BASE}/api/models/ollama-policy`, () =>
        HttpResponse.json([])
    ),

    http.put(`${BASE}/api/models/:type`, ({ params }) =>
        HttpResponse.json({ id: 1, type: params.type, mode: 'remote', model_name: '' })
    ),

    http.get(`${BASE}/api/system/reindex-status/`, () =>
        HttpResponse.json({ needed: false, total: 0, indexed: 0, state: 'ready', failed: 0 })
    ),

    http.get(`${BASE}/api/pipeline/active`, () =>
        HttpResponse.json([])
    ),

    http.get(`${BASE}/api/pipeline/runs`, () =>
        HttpResponse.json({ items: [], total: 0, page: 1, size: 20, pages: 1 })
    ),

    http.get(`${BASE}/api/pipeline/retry-eligible/count`, () =>
        HttpResponse.json({ eligible_photos: 0, eligible_tasks: 0 })
    ),

    http.post(`${BASE}/api/pipeline/retry-eligible`, () =>
        HttpResponse.json({ status: 'queued', queued_photos: 0, queued_tasks: 0, run_ids: [] }, { status: 202 })
    ),

    http.get(`${BASE}/api/pipeline/recent`, () =>
        HttpResponse.json([])
    ),

    http.get(`${BASE}/api/folder_scanners/progress/`, () =>
        HttpResponse.json([])
    ),

    http.post(`${BASE}/api/folder_scanners/`, () =>
        HttpResponse.json({ id: 1, path: '/test', progress: 0 })
    ),

    http.delete(`${BASE}/api/folder_scanners/:id`, () =>
        new HttpResponse(null, { status: 204 })
    ),
]

export const server = setupServer(...handlers)
