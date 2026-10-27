import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiErrorMessage } from '../../api/client'
import { localDateISO } from '../../utils/workPeriod'
import { adjustCompletedWorkDeadline, changeWorkDeadline, deleteReportItem, deleteWorkGroup, emptyReportState, loadReportWork, reportPeriods, saveReportItem, saveWorkGroup, type ReportCollection, type ReportItem, type ReportState, type Work, type WorkGroup } from '../../api/reportWork'

type Value = ReportState & { period: string; setPeriod: (value: string) => void; periods: string[]; loading: boolean; loadError: string; refresh: () => Promise<void>; save: (collection: ReportCollection, item: ReportItem) => Promise<void>; remove: (collection: ReportCollection, item: ReportItem) => Promise<void>; saveGroup: (group: Partial<WorkGroup> & { name: string }) => Promise<void>; removeGroup: (group: WorkGroup) => Promise<void>; changeDeadline: (work: Work, newDueDate: string, reason: string) => Promise<void>; adjustCompletedDeadline: (work: Work, newDueDate: string, reason: string) => Promise<void> }
const Context = createContext<Value | null>(null)
export function ReportWorkProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ReportState>(emptyReportState)
  const [period, setPeriod] = useState(() => localDateISO().slice(0, 7))
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const refresh = useCallback(async () => { setLoading(true); setLoadError(''); try { setState(await loadReportWork()) } catch (error) { setLoadError(apiErrorMessage(error)) } finally { setLoading(false) } }, [])
  useEffect(() => { void refresh() }, [refresh])
  const save = useCallback(async (collection: ReportCollection, item: ReportItem) => { const saved = await saveReportItem(collection, item); setState(previous => { const rows = previous[collection] as ReportItem[]; return { ...previous, [collection]: rows.some(row => row.id === saved.id) ? rows.map(row => row.id === saved.id ? saved : row) : [...rows, saved] } }) }, [])
  const remove = useCallback(async (collection: ReportCollection, item: ReportItem) => { await deleteReportItem(collection, item.id); setState(previous => ({ ...previous, [collection]: (previous[collection] as ReportItem[]).filter(row => row.id !== item.id) })) }, [])
  const saveGroup = useCallback(async (group: Partial<WorkGroup> & { name: string }) => { const saved = await saveWorkGroup(group); setState(previous => ({ ...previous, workGroups: previous.workGroups.some(row => row.id === saved.id) ? previous.workGroups.map(row => row.id === saved.id ? saved : row) : [...previous.workGroups, saved] })) }, [])
  const removeGroup = useCallback(async (group: WorkGroup) => { await deleteWorkGroup(group.id); setState(previous => ({ ...previous, workGroups: previous.workGroups.filter(row => row.id !== group.id) })) }, [])
  const changeDeadline = useCallback(async (work: Work, newDueDate: string, reason: string) => { const saved = await changeWorkDeadline(work.id, newDueDate, reason); setState(previous => ({ ...previous, work: previous.work.map(row => row.id === saved.id ? saved : row) })) }, [])
  const adjustCompletedDeadline = useCallback(async (work: Work, newDueDate: string, reason: string) => { const saved = await adjustCompletedWorkDeadline(work.id, newDueDate, reason); setState(previous => ({ ...previous, work: previous.work.map(row => row.id === saved.id ? saved : row) })) }, [])
  const value = useMemo(() => ({ ...state, period, setPeriod, periods: reportPeriods(state), loading, loadError, refresh, save, remove, saveGroup, removeGroup, changeDeadline, adjustCompletedDeadline }), [state, period, loading, loadError, refresh, save, remove, saveGroup, removeGroup, changeDeadline, adjustCompletedDeadline])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useReportWork() { const value = useContext(Context); if (!value) throw new Error('useReportWork phải nằm trong ReportWorkProvider'); return value }
