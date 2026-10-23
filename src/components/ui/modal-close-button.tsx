import { X } from 'lucide-react'
import { Button } from './button'

export function ModalCloseButton({ onClick, label = 'Đóng cửa sổ' }: { onClick: () => void; label?: string }) {
  return <Button type="button" size="icon" variant="ghost" aria-label={label} title={label} onClick={onClick}><X aria-hidden="true" className="h-4 w-4" /></Button>
}
