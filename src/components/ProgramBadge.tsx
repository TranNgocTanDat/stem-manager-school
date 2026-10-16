import type { Registration } from '../types'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
export default function ProgramBadges({ reg }: { reg: Registration }) {
  const cls = 'inline-block rounded px-2 py-0.5 text-xs font-medium mr-1'
  return (
    <>
      {reg.stem && <span className={`${cls} bg-brand-soft text-brand`}>STEM · {stemProgramLabels(reg.stem)}</span>}
      {reg.digital && <span className={`${cls} bg-amber-100 text-amber-800`}>Công dân số · {PROGRAM_LABEL[reg.digital.program]}</span>}
    </>
  )
}
