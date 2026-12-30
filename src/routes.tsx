import { createBrowserRouter } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Schools from './pages/Schools'
import CurriculumStem from './pages/CurriculumStem'
import CurriculumDigital from './pages/CurriculumDigital'
import CurriculumEvents from './pages/CurriculumEvents'
import Settings from './pages/Settings'
import StemPlan from './pages/StemPlan'
import DigitalPlan from './pages/DigitalPlan'
import SchoolDetail from './pages/SchoolDetail'
import Announce from './pages/Announce'
import RegisterWizard from './pages/RegisterWizard'
import Announcements from './pages/Announcements'
import RegionManager from './components/RegionManager'
import Users from './pages/Users'
import Holidays from './pages/Holidays'
import Materials from './pages/Materials'
import WarehouseMaterials from './pages/WarehouseMaterials'
import ReportWorkspace from './pages/ReportWorkspace'
import MyReportWorkPage from './pages/MyReportWorkPage'
import ReportOverviewPage from './pages/reports/ReportOverviewPage'
import ReportStaffPage from './pages/reports/ReportStaffPage'
import ReportWorkPage from './pages/reports/ReportWorkPage'
import ReportKpiPage from './pages/reports/ReportKpiPage'
import ReportGoalsPage from './pages/reports/ReportGoalsPage'
import ReportIssuesPage from './pages/reports/ReportIssuesPage'
import ReportSummaryPage from './pages/reports/ReportSummaryPage'
import ReportWorkGroupsPage from './pages/reports/ReportWorkGroupsPage'
export const router = createBrowserRouter([
  { path: '/', element: <Layout />, children: [
    { index: true, element: <Dashboard /> },
    { path: 'schools', element: <Schools /> },
    { path: 'regions', element: <RegionManager /> },
    { path: 'users', element: <Users /> },
    { path: 'schools/:id', element: <SchoolDetail /> },
    { path: 'schools/:id/stem/:registrationId', element: <StemPlan /> },
    { path: 'schools/:id/digital/:registrationId', element: <DigitalPlan /> },
    { path: 'schools/:id/announce/:registrationId', element: <Announce /> },
    { path: 'announcements', element: <Announcements /> },
    { path: 'holidays', element: <Holidays /> },
    { path: 'materials', element: <Materials /> },
    { path: 'materials/warehouse', element: <WarehouseMaterials /> },
    { path: 'schools/:id/register', element: <RegisterWizard /> },
    { path: 'curriculum/stem', element: <CurriculumStem /> },
    { path: 'curriculum/digital', element: <CurriculumDigital /> },
    { path: 'curriculum/events', element: <CurriculumEvents /> },
    { path: 'settings', element: <Settings /> },
    { path: 'my-work', element: <MyReportWorkPage /> },
    { path: 'reports', element: <ReportWorkspace />, children: [
      { index: true, element: <ReportOverviewPage /> },
      { path: 'staff', element: <ReportStaffPage /> },
      { path: 'work', element: <ReportWorkPage /> },
      { path: 'groups', element: <ReportWorkGroupsPage /> },
      { path: 'kpi', element: <ReportKpiPage /> },
      { path: 'goals', element: <ReportGoalsPage /> },
      { path: 'issues', element: <ReportIssuesPage /> },
      { path: 'report', element: <ReportSummaryPage /> },
    ] },
  ] },
])
