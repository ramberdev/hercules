import { useCallback, useEffect, useState } from 'react'
import { STORAGE_KEY, type PhotoFile } from './storage'

/** Фото прогресса лежат в IndexedDB: в localStorage для них мало места. */
export interface Photo extends PhotoFile {
  id: number
}
const STORE = 'photos'

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(STORAGE_KEY, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const run = async <T,>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = work(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req?.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const listPhotos = async () => ((await run<Photo[]>('readonly', (s) => s.getAll())) ?? []).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
export const addPhoto = (p: PhotoFile) => run('readwrite', (s) => s.add(p))
export const removePhoto = (id: number) => run('readwrite', (s) => void s.delete(id))
export const replacePhotos = (list: PhotoFile[]) =>
  run('readwrite', (s) => {
    s.clear()
    for (const { date, src } of list) s.add({ date, src })
  })

/** Уменьшает снимок до 1280 px по длинной стороне; метаданные вместе с геометкой при этом теряются. */
export const shrinkImage = async (file: File): Promise<string> => {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1280 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * k)
  canvas.height = Math.round(img.height * k)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  return canvas.toDataURL('image/jpeg', 0.82)
}

export const usePhotos = () => {
  const [photos, setPhotos] = useState<Photo[]>([])
  const reload = useCallback(() => listPhotos().then(setPhotos, () => setPhotos([])), [])
  useEffect(() => void reload(), [reload])
  return { photos, reload }
}
