export interface RawCourse { code: string; prefix: string; grade?: number; module?: number; part: number; lessons: string[] }

// Đọc bảng: mỗi dòng "Mã khóa | bài 1 | bài 2 ..." (hoặc cách nhau bằng Tab). Dòng không đúng mã khóa (tiêu đề, dòng trống) sẽ bị bỏ qua.
export function parseStemTable(text: string): RawCourse[] {
  const out: RawCourse[] = []
  for (const line of text.split('\n')) {
    const cells = line.split(/\t|\|/).map(c => c.trim().replace(/^"([\s\S]*)"$/, '$1'))
    const m = /^(Tink|Rover|Straw|Rio)-([GM])(\d+)\.(\d+)$/.exec(cells[0] ?? '')
    if (!m) continue
    out.push({
      code: cells[0], prefix: m[1],
      grade: m[2] === 'G' ? +m[3] : undefined,
      module: m[2] === 'M' ? +m[3] : undefined,
      part: +m[4],
      lessons: [...cells.slice(1).filter(Boolean), 'Event tổng kết học phần'],
    })
  }
  return out
}
