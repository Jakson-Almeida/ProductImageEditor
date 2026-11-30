/** Abre o seletor de arquivos do navegador e devolve o arquivo escolhido (ou null se cancelado). */
export async function pickFile(accept: string): Promise<File | null> {
  return (await pickFiles(accept, false))[0] ?? null
}

/** Como `pickFile`, mas permite escolher vários arquivos. Devolve uma lista vazia se cancelado. */
export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    input.style.display = 'none'
    input.addEventListener('change', () => {
      resolve([...(input.files ?? [])])
      input.remove()
    })
    input.addEventListener('cancel', () => {
      resolve([])
      input.remove()
    })
    document.body.appendChild(input)
    input.click()
  })
}

/* Seletores de arquivo nativos (File System Access API), ausentes em parte dos navegadores. */

export interface PickerType {
  description: string
  accept: Record<string, string[]>
}

interface PickerWindow {
  showSaveFilePicker?: (options: { suggestedName?: string; types?: PickerType[] }) => Promise<FileSystemFileHandle>
  showOpenFilePicker?: (options: { types?: PickerType[]; multiple?: boolean }) => Promise<FileSystemFileHandle[]>
}

/** Os seletores nativos disponíveis neste navegador (cada um pode faltar). */
export function pickers(): PickerWindow {
  const host = window as unknown as PickerWindow
  return {
    showSaveFilePicker: host.showSaveFilePicker?.bind(window),
    showOpenFilePicker: host.showOpenFilePicker?.bind(window),
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export async function writeToHandle(handle: FileSystemFileHandle, data: Blob | Uint8Array<ArrayBuffer>) {
  const writable = await handle.createWritable()
  await writable.write(data)
  await writable.close()
}

/**
 * Salva um arquivo deixando o usuário escolher o destino quando o navegador permite;
 * senão, baixa pela pasta de downloads. `makeBlob` só roda depois de o destino ser escolhido.
 */
export async function saveBlobAs(
  makeBlob: () => Promise<Blob>,
  suggestedName: string,
  type: PickerType,
): Promise<{ fileName: string; blob: Blob } | null> {
  const { showSaveFilePicker } = pickers()
  if (showSaveFilePicker) {
    let handle: FileSystemFileHandle
    try {
      handle = await showSaveFilePicker({ suggestedName, types: [type] })
    } catch (error) {
      if (isAbortError(error)) return null
      throw error
    }
    const blob = await makeBlob()
    await writeToHandle(handle, blob)
    return { fileName: handle.name, blob }
  }
  const blob = await makeBlob()
  downloadBlob(blob, suggestedName)
  return { fileName: suggestedName, blob }
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** "pasta/foto.final.png" -> "foto.final" */
export function baseName(fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() ?? fileName
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

/** Remove caracteres que não podem aparecer em nomes de arquivo. */
export function safeFileName(name: string, fallback = 'imagem'): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  return cleaned || fallback
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const decimal = (value: number, digits: number) => value.toFixed(digits).replace('.', ',')
  if (bytes < 1024 * 1024) return `${decimal(bytes / 1024, bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${decimal(bytes / (1024 * 1024), bytes < 10 * 1024 * 1024 ? 2 : 1)} MB`
}
