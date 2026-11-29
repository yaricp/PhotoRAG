import { nativeImage, type NativeImage } from 'electron'
import { orientation } from 'exifr'

export async function readThumbnailOrientation(filePath: string): Promise<number> {
    try {
        return await orientation(filePath) ?? 1
    } catch {
        // Unsupported formats and damaged metadata can still yield a normal preview.
        return 1
    }
}

export function orientThumbnail(image: NativeImage, orientation: number): NativeImage {
    if (!Number.isInteger(orientation) || orientation < 2 || orientation > 8) return image

    const { width, height } = image.getSize()
    const transposed = orientation >= 5
    const targetWidth = transposed ? height : width
    const targetHeight = transposed ? width : height
    const original = image.toBitmap()
    const rotated = Buffer.allocUnsafe(original.length)

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let targetX = x
            let targetY = y
            switch (orientation) {
                case 2: targetX = width - 1 - x; break
                case 3: targetX = width - 1 - x; targetY = height - 1 - y; break
                case 4: targetY = height - 1 - y; break
                case 5: targetX = y; targetY = x; break
                case 6: targetX = height - 1 - y; targetY = x; break
                case 7: targetX = height - 1 - y; targetY = width - 1 - x; break
                case 8: targetX = y; targetY = width - 1 - x; break
            }
            const sourceOffset = (y * width + x) * 4
            const targetOffset = (targetY * targetWidth + targetX) * 4
            original.copy(rotated, targetOffset, sourceOffset, sourceOffset + 4)
        }
    }
    return nativeImage.createFromBitmap(rotated, { width: targetWidth, height: targetHeight })
}
