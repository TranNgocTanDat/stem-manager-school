// Dữ liệu giả cho Công dân số: 10 bài mỗi khối. Thay bằng bài học thật khi có.
export const makePlaceholder = (): Record<number, string[]> =>
  Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, Array.from({ length: 10 }, (_, n) => `Công dân số lớp ${i + 1} - Bài ${n + 1}`)]))
