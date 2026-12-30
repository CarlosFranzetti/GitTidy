import { ASSET_SIZES, type AssetKind } from './brand'

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * Draws an SVG document to a PNG. GitHub's social preview and Instagram both
 * reject SVG, so every asset is rasterised before it is offered for download.
 */
export function rasterizeSvg(svg: string, kind: AssetKind): Promise<Blob> {
  return imageToPng(svgToDataUrl(svg), kind)
}

export function imageToPng(source: string, kind: AssetKind): Promise<Blob> {
  const { width, height } = ASSET_SIZES[kind]

  return new Promise((resolve, reject) => {
    const image = new Image()

    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('This browser cannot draw images.'))
        return
      }
      context.drawImage(image, 0, 0, width, height)
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Could not export the image.'))),
        'image/png',
      )
    }
    image.onerror = () => reject(new Error('Could not render the image.'))
    image.src = source
  })
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  // Revoking immediately can cancel the download in Safari.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
