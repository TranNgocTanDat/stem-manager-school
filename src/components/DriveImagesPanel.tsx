import { useState } from 'react'

type DriveImageItem = { grade: number; title: string; driveImageUrl?: string }

function imageSources(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return []
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return []

  const host = url.hostname.toLowerCase()
  if (host === 'drive.google.com' || host.endsWith('.drive.google.com')) {
    const filePath = url.pathname.split('/file/d/')[1]?.split('/')[0]
    const fileId = filePath ?? (
      ['/open', '/uc', '/thumbnail'].includes(url.pathname) ? url.searchParams.get('id') : null
    )
    if (fileId) {
      const id = encodeURIComponent(fileId)
      return [
        'https://drive.google.com/uc?export=view&id=' + id,
        'https://drive.google.com/thumbnail?id=' + id + '&sz=w1200',
      ]
    }
    return []
  }

  return [value]
}

function DriveImagePreview({ url, title }: { url: string; title: string }) {
  const sources = imageSources(url)
  const [sourceIndex, setSourceIndex] = useState(0)
  const [failed, setFailed] = useState(false)

  if (sources.length === 0 || failed) {
    return <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-500">Không tải được ảnh xem trước. Bạn vẫn có thể mở link Drive bên dưới.</p>
  }

  return <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
    <img
      src={sources[sourceIndex]}
      alt={'Ảnh minh họa: ' + title}
      loading="lazy"
      className="max-h-64 w-full object-contain"
      onError={() => {
        if (sourceIndex + 1 < sources.length) setSourceIndex(index => index + 1)
        else setFailed(true)
      }}
    />
    <p className="border-t border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-500">Nhấn chuột phải vào ảnh để sao chép.</p>
  </div>
}

export function DriveImagesPanel({ items }: { items: DriveImageItem[] }) {
  const images = items.filter((item): item is DriveImageItem & { driveImageUrl: string } => Boolean(item.driveImageUrl?.trim()))

  return (
    <aside className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h4 className="font-semibold text-slate-900">Hình ảnh bài học</h4>
      <p className="mt-1 text-xs text-slate-500">Ảnh được xem trước tại đây. Khi dùng tool Zalo, ảnh từ link Drive công khai sẽ được dán riêng vào tin nhắn; ảnh không nằm trong phần văn bản sao chép.</p>
      {images.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">Tuần này chưa có link hình ảnh.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {images.map((item, index) => (
            <li key={item.grade + '-' + item.title + '-' + item.driveImageUrl + '-' + index} className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-sm font-medium text-slate-800">Khối {item.grade}: {item.title}</p>
              <DriveImagePreview url={item.driveImageUrl} title={item.title} />
              <a className="mt-2 inline-flex max-w-full items-center gap-1 break-all text-sm text-red-700 underline underline-offset-2 hover:text-red-800" href={item.driveImageUrl} target="_blank" rel="noreferrer">
                Mở link hình ảnh trên Drive ↗
              </a>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
