// Dữ liệu giả cho Công dân số: 36 bài mỗi khối trong một năm học. Thay bằng bài học thật khi có.
export const makePlaceholder = (): Record<number, string[]> =>
  Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, Array.from({ length: 36 }, (_, n) => `Công dân số lớp ${i + 1} - Bài ${n + 1}`)]))
