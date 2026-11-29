import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdir, mkdtemp, readFile, writeFile } from 'fs/promises'
import { createHash } from 'crypto'
import { stat } from 'fs/promises'
import { fileURLToPath } from 'url'
import { tmpdir } from 'os'
import path from 'path'

vi.mock('electron', () => ({
    app: {
        getPath: vi.fn(() => path.join(tmpdir(), 'photorag-protocol-test')),
    },
    nativeImage: {
        createFromBitmap: vi.fn(),
        createThumbnailFromPath: vi.fn(() => Promise.resolve({
            isEmpty: () => false,
            toPNG: () => Buffer.from('thumb data'),
        })),
        createFromPath: vi.fn(() => ({
            isEmpty: () => false,
            getSize: () => ({ width: 1200, height: 600 }),
            resize: () => ({
                isEmpty: () => false,
                toPNG: () => Buffer.from('fallback thumb data'),
            }),
        })),
    },
    protocol: {
        handle: vi.fn(),
    },
    net: {
        fetch: vi.fn((_url: string) => Promise.resolve(new Response('image data'))),
    },
}))

describe('protocol', () => {
    beforeEach(() => {
        vi.resetModules()
        vi.clearAllMocks()
    })

    it('registers handler for "app" scheme', async () => {
        const { protocol } = await import('electron')
        const { registerAppProtocol } = await import('../protocol')

        registerAppProtocol()

        expect(protocol.handle).toHaveBeenCalledWith('app', expect.any(Function))
    })

    it('handler converts app:// URL to file:// URL', async () => {
        const { protocol, net } = await import('electron')
        const { registerAppProtocol } = await import('../protocol')

        registerAppProtocol()

        const handler = vi.mocked(protocol.handle).mock.calls[0][1]
        const filePath = '/Users/test/Photos/img.png'
        const request = new Request(`app://local-image?path=${encodeURIComponent(filePath)}`)

        await handler(request)

        expect(net.fetch).toHaveBeenCalledWith(`file://${filePath}`)
    })

    it('replaces older cached icons with thumbnails made from the original pixels', async () => {
        const { app, nativeImage, protocol, net } = await import('electron')
        const { registerAppProtocol } = await import('../protocol')
        const dir = await mkdtemp(path.join(tmpdir(), 'photorag-source-'))
        const filePath = path.join(dir, 'large photo.jpg')
        await writeFile(filePath, 'source image placeholder')
        vi.mocked(app.getPath).mockReturnValue(dir)
        const legacyKey = createHash('sha256')
            .update(filePath + '\0' + Math.round((await stat(filePath)).mtimeMs) + '\0' + '360x270')
            .digest('hex')
        const cacheDir = path.join(dir, 'thumbnail-cache')
        await mkdir(cacheDir)
        await writeFile(path.join(cacheDir, legacyKey + '.png'), 'old file icon')

        registerAppProtocol()

        const handler = vi.mocked(protocol.handle).mock.calls[0][1]
        const request = new Request(
            `app://local-image?path=${encodeURIComponent(filePath)}&thumbnail=1&width=360&height=270`
        )

        await handler(request)

        expect(nativeImage.createThumbnailFromPath).not.toHaveBeenCalled()
        expect(nativeImage.createFromPath).toHaveBeenCalledWith(filePath)
        const fetchedUrl = vi.mocked(net.fetch).mock.calls[0][0]
        expect(fetchedUrl).toMatch(/^file:\/\/\/.*thumbnail-cache.*\.png$/)
        expect(fetchedUrl).not.toContain(legacyKey)
        expect(await readFile(fileURLToPath(String(fetchedUrl)), 'utf8')).toBe('fallback thumb data')
        await handler(request)
        expect(nativeImage.createFromPath).toHaveBeenCalledTimes(1)
    })

    it('rotates EXIF-oriented thumbnail pixels before encoding the PNG', async () => {
        const { nativeImage } = await import('electron')
        const { orientThumbnail } = await import('../thumbnail-orientation')
        const bitmap = Buffer.from([1, 2, 3, 4, 5, 6].flatMap(value => [value, 0, 0, 255]))
        const image = {
            getSize: () => ({ width: 3, height: 2 }),
            toBitmap: () => bitmap,
        } as Electron.NativeImage

        orientThumbnail(image, 6)

        expect(nativeImage.createFromBitmap).toHaveBeenCalledWith(
            Buffer.from([4, 1, 5, 2, 6, 3].flatMap(value => [value, 0, 0, 255])),
            { width: 2, height: 3 },
        )
    })

    it('handler with missing path calls fetch with empty file://', async () => {
        const { protocol, net } = await import('electron')
        const { registerAppProtocol } = await import('../protocol')

        registerAppProtocol()

        const handler = vi.mocked(protocol.handle).mock.calls[0][1]
        const request = new Request('app://local-image')

        await handler(request)

        expect(net.fetch).toHaveBeenCalledWith('file://')
    })
})
