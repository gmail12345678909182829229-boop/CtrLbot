import { t } from './i18n'

export const IMAGES = 'image/png,image/jpeg,image/gif,image/webp'

/** Reads the picked image the way Discord wants it, as a data URL. */
export function readImage(field: HTMLInputElement, use: (data: string, file: File) => void, toast: (text: string, kind: 'error') => void, maxKB = 8192): void {
  const f = field.files?.[0]
  field.value = ''
  if (!f) return
  if (f.size > maxKB * 1024)
    return toast(maxKB < 1024 ? t('This image is too large: {n} KB at most.', { n: maxKB }) : t('This image is too large: {n} MB at most.', { n: maxKB / 1024 }), 'error')
  const reader = new FileReader()
  reader.onload = () => use(reader.result as string, f)
  reader.readAsDataURL(f)
}
