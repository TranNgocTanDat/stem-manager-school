type DriveImageItem = { grade: number; title: string; driveImageUrl?: string }

export function DriveImagesPanel({ items }: { items: DriveImageItem[] }) {
  const images = items.filter((item): item is DriveImageItem & { driveImageUrl: string } => Boolean(item.driveImageUrl?.trim()))

  return (
    <aside className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h4 className="font-semibold text-slate-900">Link hình ảnh bài học</h4>
      <p className="mt-1 text-xs text-slate-500">Các link này nằm riêng, không được đưa vào nội dung sao chép.</p>
      {images.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">Tuần này chưa có link hình ảnh.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {images.map((item, index) => (
            <li key={`${item.grade}-${item.title}-${item.driveImageUrl}-${index}`} className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-sm font-medium text-slate-800">Khối {item.grade}: {item.title}</p>
              <a className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-sm text-red-700 underline underline-offset-2 hover:text-red-800" href={item.driveImageUrl} target="_blank" rel="noreferrer">
                Mở link hình ảnh ↗
              </a>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
