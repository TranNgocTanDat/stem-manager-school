import { create } from 'zustand'
import type { School, Registration, StemPlanItem, DigitalPlanItem, LessonProgress, Announcement, SchoolClosure, Region, Holiday, RegistrationStemEvent } from '../types'

export interface DB { schools: School[]; registrations: Registration[]; stemPlans: StemPlanItem[]; digitalPlans: DigitalPlanItem[]; progress: LessonProgress[]; announcements: Announcement[]; schoolClosures: SchoolClosure[]; regions: Region[]; holidays: Holiday[]; stemEventAssignments: RegistrationStemEvent[] }
interface Store extends DB { update: (fn: (db: DB) => Partial<DB>) => void; reset: () => void; replaceFromServer: (db: DB) => void }

const emptyDB = (): DB => ({ schools: [], registrations: [], stemPlans: [], digitalPlans: [], progress: [], announcements: [], schoolClosures: [], regions: [], holidays: [], stemEventAssignments: [] })

export const useAppStore = create<Store>(set => ({
  ...emptyDB(),
  update: fn => set(state => ({ ...state, ...fn(state) })),
  reset: () => set(emptyDB()),
  replaceFromServer: db => set({ ...emptyDB(), ...db }),
}))
