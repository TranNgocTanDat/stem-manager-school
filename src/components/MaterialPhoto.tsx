import { useEffect, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, X } from 'lucide-react'
import { api, apiErrorMessage } from '../api/client'
import { Button } from './ui/button'
import { fmtDMY } from '../utils/dates'

export type MaterialProof = { id: string; stage: 'PACKED' | 'DELIVERED'; recordedBy: string; recordedAt: string; dispatch?: boolean; note?: string; fromDate?: string; toDate?: string }

async function preparePhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Không xử lý được ảnh.')
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Không xử lý được ảnh.')), 'image/jpeg', 0.82))
    if (blob.size > 4 * 1024 * 1024) throw new Error('Ảnh quá lớn.')
    return new File([blob], 'minh-chung.jpg', { type: 'image/jpeg' })
  } finally { bitmap.close() }
}

export function PhotoInput({ onChange }: { onChange: (file: File | null) => void }) {
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const urlRef = useRef('')
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current) }, [])
  const choose = async (file?: File) => {
    if (!file) return
    setBusy(true); setError(''); onChange(null)
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = ''; setPreview('')
    try {
      const prepared = await preparePhoto(file)
      urlRef.current = URL.createObjectURL(prepared); setPreview(urlRef.current); onChange(prepared)
    } catch { setError('Không đọc được ảnh. Hãy chọn ảnh JPG hoặc PNG khác.') }
    finally { setBusy(false) }
  }
  return <div className="space-y-3">
    <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { void choose(e.target.files?.[0]); e.target.value = '' }} />
    <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={e => { void choose(e.target.files?.[0]); e.target.value = '' }} />
    <div className="grid grid-cols-2 gap-2">
      <Button className="h-12" disabled={busy} onClick={() => camera.current?.click()}><Camera size={20} /> Chụp ảnh</Button>
      <Button className="h-12" variant="outline" disabled={busy} onClick={() => gallery.current?.click()}><ImageIcon size={20} /> Chọn ảnh</Button>
    </div>
    {busy && <p className="text-sm">Đang xử lý ảnh…</p>}
    {preview && <img src={preview} alt="Ảnh minh chứng xem trước" className="max-h-64 w-full rounded-xl bg-muted object-contain" />}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>
}

export function MaterialPhotoViewer({ proof, close }: { proof: MaterialProof; close: () => void }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true; let objectUrl = ''
    const path = proof.dispatch ? '/materials/dispatches/' + proof.id + '/photos/' + proof.stage : '/materials/photos/' + proof.id
    api.get<Blob>(path, { responseType: 'blob' }).then(r => {
      if (!active) return
      objectUrl = URL.createObjectURL(r.data); setUrl(objectUrl)
    }).catch(e => { if (active) setError(apiErrorMessage(e)) })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [proof])
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Ảnh minh chứng">
    <div className="max-h-[90dvh] w-full max-w-lg space-y-3 overflow-auto rounded-xl bg-card p-4">
      <div className="flex justify-between"><h2 className="font-semibold">Ảnh {proof.stage === 'PACKED' ? 'đã xếp' : 'đã giao'}</h2><button aria-label="Đóng" onClick={close}><X size={20} /></button></div>
      {url ? <img src={url} alt="Minh chứng học liệu" className="max-h-[65vh] w-full object-contain" /> : <p>{error || 'Đang tải ảnh…'}</p>}
      {proof.fromDate && proof.toDate && <p className="text-sm">Khoảng học liệu {fmtDMY(proof.fromDate)} – {fmtDMY(proof.toDate)}</p>}
      <p className="text-sm text-muted-foreground">{proof.recordedBy} · {new Date(proof.recordedAt).toLocaleString('vi-VN')}</p>
    </div>
  </div>
}
