import { Checkbox } from './ui/checkbox'

export default function GradePicker({ grades, value, onChange }: { grades: number[]; value: number[]; onChange: (v: number[]) => void }) {
  const toggle = (g: number) => onChange(value.includes(g) ? value.filter(x => x !== g) : [...value, g].sort((a, b) => a - b))
  return (
    <div className="flex gap-2 flex-wrap">
      {grades.map(g => (
        <label key={g} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${value.includes(g) ? 'border-red-200 bg-red-50 text-red-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
          <Checkbox checked={value.includes(g)} onChange={() => toggle(g)} />Lớp {g}
        </label>
      ))}
    </div>
  )
}
