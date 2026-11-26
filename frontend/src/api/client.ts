import { getBaseUrl } from './base'
import type {
    Photo, PaginatedPhotos, Watcher, Job,
    SystemStatus, SearchResult, ChatResponse, FolderScanner,
    AIModelConfig, AIModelConfigUpdate, OllamaPolicyStatus, PaginatedPipelineRuns, PipelineRunBucket, PipelineTask, Prompt
} from '@/types/api'

export const MODEL_CONFIGS_CHANGED_EVENT = 'photorag:model-configs-changed'

export class ApiError extends Error {
    readonly status: number
    readonly code?: string
    readonly modelName?: string

    constructor(status: number, message: string, code?: string, modelName?: string) {
        super(message)
        this.name = 'ApiError'
        this.status = status
        this.code = code
        this.modelName = modelName
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const base = await getBaseUrl()
    const res = await fetch(`${base}${path}`, {
        headers: { 'Content-Type': 'application/json', ...init?.headers },
        ...init,
    })
    if (!res.ok) {
        let responseBody: unknown
        try { responseBody = await res.json() } catch { /* ignore */ }
        const detail = isRecord(responseBody) ? responseBody.detail : undefined
        const structured = isRecord(detail) ? detail : undefined
        let message = `API error ${res.status}: ${path}`
        if (typeof detail === 'string' && detail.length > 0) {
            message = detail
        } else if (typeof structured?.message === 'string' && structured.message.length > 0) {
            message = structured.message
        }
        const code = typeof structured?.code === 'string' ? structured.code : undefined
        const modelName = typeof structured?.model_name === 'string' ? structured.model_name : undefined
        throw new ApiError(res.status, message, code, modelName)
    }
    return res.json() as Promise<T>
}

export interface GetPhotosParams {
    skip?: number
    limit?: number
    is_doc?: boolean

    tag_ids?: number[]
    category_ids?: number[]
    camera_id?: number
    geoposition_id?: number

    year?: number
    month?: number
    day?: number

    sort_by?: string
    sort_order?: 'asc' | 'desc'
}

export async function getPhotos(params: GetPhotosParams = {}): Promise<PaginatedPhotos> {
    const query = new URLSearchParams()

    if (params.skip !== undefined) query.set('skip', String(params.skip))
    if (params.limit !== undefined) query.set('limit', String(params.limit))
    if (params.is_doc !== undefined) query.set('is_doc', String(params.is_doc))

    if (params.sort_by) query.set('sort_by', params.sort_by)
    if (params.sort_order) query.set('sort_order', params.sort_order)

    if (params.camera_id) query.set('camera_id', String(params.camera_id))
    if (params.geoposition_id) query.set('geoposition_id', String(params.geoposition_id))

    if (params.year !== undefined) query.set('year', String(params.year))
    if (params.month !== undefined) query.set('month', String(params.month))
    if (params.day !== undefined) query.set('day', String(params.day))

    params.tag_ids?.forEach(id => {
        query.append('tag_ids', String(id))
    })
    params.category_ids?.forEach(id => {
        query.append('category_ids', String(id))
    })
    const qs = query.toString() ? `?${query}` : ''
    return apiFetch<PaginatedPhotos>(`/api/photos/${qs}`)
}

export interface AvailableDate {
    year: number
    month: number
    day: number
}

export async function getAvailableDates(params: Omit<GetPhotosParams, 'skip' | 'limit' | 'sort_by' | 'sort_order' | 'is_doc' | 'year' | 'month' | 'day'> = {}): Promise<AvailableDate[]> {
    const query = new URLSearchParams()
    if (params.camera_id) query.set('camera_id', String(params.camera_id))
    if (params.geoposition_id) query.set('geoposition_id', String(params.geoposition_id))
    params.tag_ids?.forEach(id => query.append('tag_ids', String(id)))
    params.category_ids?.forEach(id => query.append('category_ids', String(id)))
    const qs = query.toString() ? `?${query}` : ''
    return apiFetch<AvailableDate[]>(`/api/photos/available-dates/${qs}`)
}

export async function getPhoto(id: number): Promise<Photo> {
    return apiFetch<Photo>(`/api/photos/${id}`)
}

export async function deletePhoto(id: number): Promise<Photo> {
    return apiFetch<Photo>(`/api/photos/${id}`, { method: 'DELETE' })
}

export interface SearchParams {
    text_query: string
    k?: number
    thresholds?: number
}

export async function searchPhotos(params: SearchParams): Promise<SearchResult[]> {
    return apiFetch<SearchResult[]>('/api/search/', {
        method: 'POST',
        body: JSON.stringify(params),
    })
}

export interface ChatParams {
    message: string
    thread_id?: string
}

export async function sendChat(params: ChatParams): Promise<ChatResponse> {
    return apiFetch<ChatResponse>('/api/chat/', {
        method: 'POST',
        body: JSON.stringify(params),
    })
}

export interface AppSettings { [key: string]: string }

export async function getSettings(): Promise<AppSettings> {
    return apiFetch<AppSettings>('/api/settings/')
}

export async function updateSetting(key: string, value: string): Promise<void> {
    await apiFetch(`/api/settings/${key}`, {
        method: 'PUT',
        body: JSON.stringify({ value }),
    })
}

export async function undoLastAction(): Promise<{ status: string; detail: string }> {
    return apiFetch('/api/history/undo/', { method: 'POST' })
}

export async function getSystemStatus(): Promise<SystemStatus> {
    return apiFetch<SystemStatus>('/api/system/status/')
}

export interface ReindexStatus {
    needed: boolean
    total: number
    indexed: number
    state: 'indexing' | 'ready' | 'incomplete'
    failed: number
}

export async function getReindexStatus(): Promise<ReindexStatus> {
    return apiFetch('/api/system/reindex-status/')
}

export async function getWatchers(): Promise<Watcher[]> {
    return apiFetch<Watcher[]>('/api/watchers/')
}

export async function addWatcher(path: string, destination_path: string): Promise<Watcher> {
    return apiFetch<Watcher>('/api/watchers/', {
        method: 'POST',
        body: JSON.stringify({ path, destination_path }),
    })
}

export async function deleteWatcher(id: number): Promise<Watcher> {
    return apiFetch<Watcher>(`/api/watchers/${id}`, { method: 'DELETE' })
}

export async function getFolderScanners(): Promise<FolderScanner[]> {
    return apiFetch<FolderScanner[]>('/api/folder_scanners/progress/')
}

export async function addFolderScanner(path: string): Promise<FolderScanner> {
    return apiFetch<FolderScanner>('/api/folder_scanners/', {
        method: 'POST',
        body: JSON.stringify({ path }),
    })
}

export async function deleteFolderScanner(id: number): Promise<FolderScanner> {
    return apiFetch<FolderScanner>(`/api/folder_scanners/${id}`, { method: 'DELETE' })
}

export async function getJob(photoId: number): Promise<Job> {
    return apiFetch<Job>(`/api/jobs/${photoId}`)
}

export async function getJobs(): Promise<Job[]> {
    return apiFetch<Job[]>(`/api/jobs/`)
}

export async function getTags() {
    return apiFetch<{ id: number; name: string }[]>('/api/tags/')
}

export async function getCategories() {
    return apiFetch<{ id: number; name: string }[]>('/api/categories/')
}

export async function getCameras() {
    return apiFetch<{ id: number; make: string | null; model: string | null }[]>('/api/cameras/')
}

export async function getGeopositions() {
    return apiFetch<{ id: number; address: string | null; latitude: number; longitude: number }[]>('/api/geopositions/')
}

export async function getModelConfigs(): Promise<AIModelConfig[]> {
    return apiFetch<AIModelConfig[]>('/api/models/')
}

export async function getOllamaPolicyStatus(): Promise<OllamaPolicyStatus[]> {
    return apiFetch<OllamaPolicyStatus[]>('/api/models/ollama-policy')
}

export async function updateModelConfig(type: string, config: AIModelConfigUpdate): Promise<AIModelConfig> {
    const updated = await apiFetch<AIModelConfig>(`/api/models/${type}`, {
        method: 'PUT',
        body: JSON.stringify(config),
    })
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(MODEL_CONFIGS_CHANGED_EVENT, { detail: type }))
    }
    return updated
}

export interface ExactDuplicateEntry {
    id: number
    file_path: string
}

export interface PerceptualDuplicateEntry {
    id: number
    file_path: string
    hash_distance: number
}

export interface DuplicateGroup<T> {
    original: { id: number; file_path: string }
    duplicates: T[]
}

export interface DuplicatesResponse {
    exact: DuplicateGroup<ExactDuplicateEntry>[]
    perceptual: DuplicateGroup<PerceptualDuplicateEntry>[]
}

export async function getDuplicates(): Promise<DuplicatesResponse> {
    return apiFetch<DuplicatesResponse>('/api/duplicates/')
}

export async function archivePhotos(ids: number[]): Promise<{ archived: number; skipped: number; zip_path: string }> {
    return apiFetch(`/api/photos/archive`, {
        method: 'POST',
        body: JSON.stringify({ photo_ids: ids }),
    })
}

export async function deleteDuplicateRecord(recordId: number): Promise<{ id: number }> {
    return apiFetch(`/api/duplicates/${recordId}`, { method: 'DELETE' })
}

export async function unmarkGarbage(photoId: number): Promise<{ photo_id: number; removed: boolean }> {
    return apiFetch(`/api/garbage/${photoId}/issues`, { method: 'DELETE' })
}

export interface GarbageSummary {
    counts: Record<string, number>
}

export async function getGarbageSummary(): Promise<GarbageSummary> {
    return apiFetch<GarbageSummary>('/api/garbage/')
}

export async function getGarbagePhotos(
    issueType: string,
    skip = 0,
    limit = 20,
): Promise<PaginatedPhotos> {
    const qs = `?skip=${skip}&limit=${limit}`
    return apiFetch<PaginatedPhotos>(`/api/garbage/${issueType}/photos/${qs}`)
}

// ── Photo edit ───────────────────────────────────────────────────────────────

export interface PhotoUpdatePayload {
    description?: string
    translated_description?: string
    ocr_text?: string
}

export interface PhotoFlagsPayload {
    is_doc?: boolean
    is_trash?: boolean
}

export interface LinkedTag {
    id: number
    name: string
    confidence_score: number
}

export interface LinkedCategory {
    id: number
    name: string
    confidence_score: number
}

export async function updatePhoto(id: number, data: PhotoUpdatePayload): Promise<Photo> {
    return apiFetch<Photo>(`/api/photos/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
    })
}

export async function updatePhotoFlags(id: number, flags: PhotoFlagsPayload): Promise<Photo> {
    return apiFetch<Photo>(`/api/photos/${id}/flags`, {
        method: 'PUT',
        body: JSON.stringify(flags),
    })
}

export async function linkPhotoTag(photoId: number, tagName: string): Promise<LinkedTag> {
    return apiFetch<LinkedTag>(`/api/photos/${photoId}/tags`, {
        method: 'POST',
        body: JSON.stringify({ name: tagName }),
    })
}

export async function unlinkPhotoTag(photoId: number, tagId: number): Promise<void> {
    const base = await getBaseUrl()
    const res = await fetch(`${base}/api/photos/${photoId}/tags/${tagId}`, { method: 'DELETE' })
    if (!res.ok) throw new Error(`API error ${res.status}: DELETE /api/photos/${photoId}/tags/${tagId}`)
}

export async function linkPhotoCategory(photoId: number, catName: string): Promise<LinkedCategory> {
    return apiFetch<LinkedCategory>(`/api/photos/${photoId}/categories`, {
        method: 'POST',
        body: JSON.stringify({ name: catName }),
    })
}

export async function unlinkPhotoCategory(photoId: number, catId: number): Promise<void> {
    const base = await getBaseUrl()
    const res = await fetch(`${base}/api/photos/${photoId}/categories/${catId}`, { method: 'DELETE' })
    if (!res.ok) throw new Error(`API error ${res.status}: DELETE /api/photos/${photoId}/categories/${catId}`)
}

// ── Template Tags ─────────────────────────────────────────────────────────────

export interface TemplateTag {
    id: number
    name: string
    clip_prompt: string
    created_at?: string
    updated_at?: string
}

export interface PaginatedTemplateTags {
    items: TemplateTag[]
    total: number
}

export async function getTemplateTags(skip = 0, limit = 50): Promise<PaginatedTemplateTags> {
    return apiFetch<PaginatedTemplateTags>(`/api/template-tags/?skip=${skip}&limit=${limit}`)
}

export async function createTemplateTag(name: string, clip_prompt: string): Promise<TemplateTag> {
    return apiFetch<TemplateTag>('/api/template-tags/', {
        method: 'POST',
        body: JSON.stringify({ name, clip_prompt }),
    })
}

export async function updateTemplateTag(id: number, name: string, clip_prompt: string): Promise<TemplateTag> {
    return apiFetch<TemplateTag>(`/api/template-tags/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name, clip_prompt }),
    })
}

export async function deleteTemplateTag(id: number): Promise<void> {
    const base = await getBaseUrl()
    const res = await fetch(`${base}/api/template-tags/${id}`, { method: 'DELETE' })
    if (!res.ok) throw new Error(`API error ${res.status}: DELETE /api/template-tags/${id}`)
}

// ── Template Categories ───────────────────────────────────────────────────────

export interface TemplateCategory {
    id: number
    name: string
    clip_prompt: string
    created_at?: string
    updated_at?: string
}

export interface PaginatedTemplateCategories {
    items: TemplateCategory[]
    total: number
}

export async function getTemplateCategories(skip = 0, limit = 50): Promise<PaginatedTemplateCategories> {
    return apiFetch<PaginatedTemplateCategories>(`/api/template-categories/?skip=${skip}&limit=${limit}`)
}

export async function createTemplateCategory(name: string, clip_prompt: string): Promise<TemplateCategory> {
    return apiFetch<TemplateCategory>('/api/template-categories/', {
        method: 'POST',
        body: JSON.stringify({ name, clip_prompt }),
    })
}

export async function updateTemplateCategory(id: number, name: string, clip_prompt: string): Promise<TemplateCategory> {
    return apiFetch<TemplateCategory>(`/api/template-categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name, clip_prompt }),
    })
}

export async function deleteTemplateCategory(id: number): Promise<void> {
    const base = await getBaseUrl()
    const res = await fetch(`${base}/api/template-categories/${id}`, { method: 'DELETE' })
    if (!res.ok) throw new Error(`API error ${res.status}: DELETE /api/template-categories/${id}`)
}

export async function getActivePipelineTasks(): Promise<PipelineTask[]> {
    return apiFetch<PipelineTask[]>('/api/pipeline/active')
}

export async function getPipelineRuns(
    bucket: PipelineRunBucket,
    page: number = 1,
    size: number = 20,
): Promise<PaginatedPipelineRuns> {
    return apiFetch<PaginatedPipelineRuns>(`/api/pipeline/runs?bucket=${bucket}&page=${page}&size=${size}`)
}

export interface RetryableTaskCounts {
    eligible_photos: number
    eligible_tasks: number
}

export interface RetryEligibleTasksResult {
    status: string
    queued_photos: number
    queued_tasks: number
    run_ids: number[]
}

export async function getRetryableTaskCounts(): Promise<RetryableTaskCounts> {
    return apiFetch<RetryableTaskCounts>('/api/pipeline/retry-eligible/count')
}

export async function retryAllEligiblePipelineTasks(): Promise<RetryEligibleTasksResult> {
    return apiFetch<RetryEligibleTasksResult>('/api/pipeline/retry-eligible', { method: 'POST' })
}

export async function getRecentPipelineTasks(limit: number = 50): Promise<PipelineTask[]> {
    return apiFetch<PipelineTask[]>(`/api/pipeline/recent?limit=${limit}`)
}

export async function getPhotoPipelineTasks(photoId: number): Promise<PipelineTask[]> {
    return apiFetch<PipelineTask[]>(`/api/photos/${photoId}/pipeline`)
}

export async function retryPipelineTask(taskId: number): Promise<{ status: string; task_id: number; photo_id: number; task_name: string }> {
    return apiFetch(`/api/pipeline/tasks/${taskId}/retry`, { method: 'POST' })
}

export async function resumePipelineRun(runId: number): Promise<{ status: string; run_id: number; resumed_from_run_id: number }> {
    return apiFetch(`/api/pipeline/runs/${runId}/resume`, { method: 'POST' })
}

// ── Prompts ───────────────────────────────────────────────────────────────────

export async function reindexPhoto(id: number): Promise<{ status: string; photo_id: number }> {
    return apiFetch(`/api/photos/${id}/reindex`, { method: 'POST' })
}

export async function runPipelineForPhoto(id: number): Promise<{ status: string; photo_id: number; run_id: number }> {
    return apiFetch(`/api/photos/${id}/run-pipeline`, { method: 'POST' })
}

export async function getPrompts(): Promise<Prompt[]> {
    return apiFetch<Prompt[]>('/api/prompts/')
}

export async function updatePrompt(key: string, text: string): Promise<Prompt> {
    return apiFetch<Prompt>(`/api/prompts/${key}`, {
        method: 'PUT',
        body: JSON.stringify({ text }),
    })
}

export interface EmbeddingIndex {
    key: string
    active: boolean
    model: string | null
    provider: string | null
    indexed: number
    total: number
    rebuild_state: 'running' | 'ready' | 'failed' | null
    rebuilt: number
}

export function getEmbeddingIndexes(): Promise<EmbeddingIndex[]> {
    return apiFetch('/api/embedding-indexes/')
}

export function rebuildEmbeddingIndex(key: string): Promise<{ accepted: boolean }> {
    return apiFetch(`/api/embedding-indexes/${encodeURIComponent(key)}/rebuild`, { method: 'POST' })
}

export function deleteEmbeddingIndex(key: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/api/embedding-indexes/${encodeURIComponent(key)}`, { method: 'DELETE' })
}
