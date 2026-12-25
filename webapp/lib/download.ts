export function triggerDownload(url: string, fileName?: string) {
  const anchor = document.createElement('a')
  anchor.href = url
  if (fileName) anchor.download = fileName
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

export function triggerSequentialDownloads(
  files: { url: string; fileName: string }[],
  gapMs = 220,
) {
  files.forEach((file, index) => {
    window.setTimeout(() => triggerDownload(file.url, file.fileName), index * gapMs)
  })
}
