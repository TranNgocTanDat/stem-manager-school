export default function GradePicker({ grades, value, onChange }: { grades: number[]; value: number[]; onChange: (v: number[]) => void }) {
  const toggle = (g: number) => onChange(value.includes(g) ? value.filter(x => x !== g) : [...value, g].sort((a, b) => a - b))
  return (
    <div className="flex gap-2 flex-wrap">
      {grades.map(g => (
        <label key={g} className={`border rounded px-3 py-1.5 cursor-pointer text-sm ${value.includes(g) ? 'border-brand bg-brand-soft' : 'border-slate-300 bg-white'}`}>
          <input type="checkbox" className="mr-2" checked={value.includes(g)} onChange={() => toggle(g)} />Lớp {g}
        </label>
      ))}
    </div>
  )
}
