import { useEffect, useState } from 'react'
import { api, apiErrorMessage, resultOf } from '../api/client'
import { hasAccessToken } from '../api/data'
import StemEventCatalogManager from '../components/StemEventCatalogManager'
import { PageHeader } from '../components/ui/page-header'

export default function CurriculumEvents() {
  const [canManageEvents, setCanManageEvents] = useState(false)
  const [error, setError] = useState('')

  const loadRole = async () => {
    if (!hasAccessToken()) {
      setCanManageEvents(false)
      return
    }
    try {
      const response = await api.get('/users/myInfo')
      const user = resultOf<{ roles?: string[] }>(response.data)
      setCanManageEvents(!!user.roles?.some(role =>
        ['ADMIN', 'ROLE_ADMIN', 'ADMIN_SCHOOL', 'ROLE_ADMIN_SCHOOL'].includes(role),
      ))
      setError('')
    } catch (e) {
      setCanManageEvents(false)
      setError(apiErrorMessage(e))
    }
  }

  useEffect(() => {
    void loadRole()
    window.addEventListener('stem-api-auth', loadRole)
    return () => window.removeEventListener('stem-api-auth', loadRole)
  }, [])

  return <div className="space-y-5">
    <PageHeader title="Danh mục Event" description="Quản lý các dịp Event dùng chung và nội dung bài học theo từng khối lớp." />
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <StemEventCatalogManager isAdmin={canManageEvents && hasAccessToken()} />
  </div>
}
