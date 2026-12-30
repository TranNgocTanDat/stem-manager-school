import { api, resultOf } from './client'
import type { MaterialProof } from '../components/MaterialPhoto'

export type MaterialSchool = { schoolId: string; schoolName: string; registrationId: string; academicYear: string }
export type MaterialRow = { registrationId: string; planId: string; lessonId: string; schoolName: string; academicYear: string; grade: number; weekStart: string; weekEnd: string; studyDate?: string; term: number; weekNo?: number; lessonNo: number; title: string; packed?: MaterialProof; delivered?: MaterialProof }
export type Dispatch = { id: string; registrationId: string; fromDate: string; toDate: string; packed: MaterialProof; delivered?: MaterialProof }
export const materialSchools = async () => resultOf<MaterialSchool[]>((await api.get('/materials/schools')).data) ?? []
export const materialRows = async (id: string) => resultOf<MaterialRow[]>((await api.get('/materials/registrations/' + id)).data) ?? []
export const materialBatches = async (id: string) => resultOf<Dispatch[]>((await api.get('/materials/registrations/' + id + '/dispatches')).data) ?? []
export const coversWeek = (batch: Dispatch, monday: string, friday: string) => batch.fromDate <= friday && batch.toDate >= monday
export const coversMaterial = (batch: Pick<Dispatch, 'fromDate' | 'toDate'>, row: MaterialRow) => row.studyDate
  ? batch.fromDate <= row.studyDate && row.studyDate <= batch.toDate
  : batch.fromDate <= row.weekEnd && batch.toDate >= row.weekStart
