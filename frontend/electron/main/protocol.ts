import { app, nativeImage, protocol, net } from 'electron'
import { execFile } from 'child_process'
import { createHash, randomUUID } from 'crypto'
import { mkdir, rename, rm, stat, writeFile } from 'fs/promises'
import path from 'path'
import { pathToFileURL } from 'url'
import { promisify } from 'util'
import { orientThumbnail, readThumbnailOrientation } from './thumbnail-orientation'

const runFile = promisify(execFile)

const DEFAULT_THUMB_WIDTH = 360
const DEFAULT_THUMB_HEIGHT = 270

function parsePositiveInt(value: string | null, fallback: number): number {
    if (!value) return fallback
    const parsed = Number.parseInt(value, 10)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function thumbnailCachePath(filePath: string, mtimeMs: number, width: number, height: number): string {
    const key = createHash('sha256')
        .update('source-pixels-v2\0')
        .update(filePath)
        .update('\0')
        .update(String(Math.round(mtimeMs)))
        .update('\0')
        .update(`${width}x${height}`)
        .digest('hex')
    return path.join(app.getPath('userData'), 'thumbnail-cache', `${key}.png`)
}

async function getThumbnailPath(filePath: string, width: number, height: number): Promise<string | null> {
    const sourceStat = await stat(filePath)
    const cachePath = thumbnailCachePath(filePath, sourceStat.mtimeMs, width, height)

    try {
        await stat(cachePath)
        return cachePath
    } catch {
        // Cache miss — generate below.
    }

    await mkdir(path.dirname(cachePath), { recursive: true })
    const temporaryPath = `${cachePath}.${randomUUID()}.tmp.png`
    try {
        let original = nativeImage.createFromPath(filePath)
        if (original.isEmpty() && process.platform === 'darwin') {
            // ImageIO can decode formats such as WebP even with a misleading extension.
            await runFile('/usr/bin/sips', [
                '-s', 'format', 'png', '-Z', String(Math.max(width, height)), filePath, '--out', temporaryPath,
            ], { timeout: 10000 })
            original = nativeImage.createFromPath(temporaryPath)
        }
        if (original.isEmpty()) return null
        const orientation = process.platform === 'win32' ? await readThumbnailOrientation(filePath) : 1
        const size = original.getSize()
        const swapsAxes = orientation >= 5 && orientation <= 8
        const scale = Math.min(
            (swapsAxes ? height : width) / size.width,
            (swapsAxes ? width : height) / size.height,
            1,
        )
        const image = scale < 1
            ? original.resize({
                width: Math.max(1, Math.round(size.width * scale)),
                height: Math.max(1, Math.round(size.height * scale)),
                quality: 'good',
            })
            : original
        if (image.isEmpty()) return null
        const oriented = orientThumbnail(image, orientation)
        if (oriented.isEmpty()) return null

        await writeFile(temporaryPath, oriented.toPNG())
        await rename(temporaryPath, cachePath)
    } finally {
        await rm(temporaryPath, { force: true })
    }
    return cachePath
}

export function registerAppProtocol(): void {
    protocol.handle('app', async (request) => {
        const url = new URL(request.url)
        const filePath = url.searchParams.get('path')
        if (!filePath) return net.fetch('file://')

        const thumbnail = url.searchParams.get('thumbnail') === '1'
        if (thumbnail) {
            try {
                const width = parsePositiveInt(url.searchParams.get('width'), DEFAULT_THUMB_WIDTH)
                const height = parsePositiveInt(url.searchParams.get('height'), DEFAULT_THUMB_HEIGHT)
                const thumbPath = await getThumbnailPath(filePath, width, height)
                if (thumbPath) return net.fetch(pathToFileURL(thumbPath).toString())
            } catch {
                // Fall back to the original image when thumbnail generation fails.
            }
        }

        // pathToFileURL correctly percent-encodes spaces and special characters
        // that would otherwise produce an invalid file:// URL and silently break
        // image loading for photos stored in folders with spaces in their names.
        return net.fetch(pathToFileURL(filePath).toString())
    })
}
