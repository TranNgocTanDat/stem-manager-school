import type { Registration } from '../types'
import { PROGRAM_LABEL, stemProgramLabels } from '../data/catalog'
import { Badge } from './ui/badge'
export default function ProgramBadges({ reg }: { reg: Registration }) {
  return (
    <>
      {reg.stem && <Badge variant="secondary" className="mr-1">STEM · {stemProgramLabels(reg.stem)}</Badge>}
      {reg.digital && <Badge variant="outline" className="mr-1 border-rose-200 bg-rose-50 text-rose-800">Công dân số · {PROGRAM_LABEL[reg.digital.program]}</Badge>}
    </>
  )
}
