import { createBrowserRouter } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Schools from './pages/Schools'
import CurriculumStem from './pages/CurriculumStem'
import CurriculumDigital from './pages/CurriculumDigital'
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
    { path: 'schools/:id/register', element: <RegisterWizard /> },
    { path: 'curriculum/stem', element: <CurriculumStem /> },
    { path: 'curriculum/digital', element: <CurriculumDigital /> },
    { path: 'settings', element: <Settings /> },
  ] },
])
