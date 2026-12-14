import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import RequireAuth from './components/RequireAuth'
import Landing from './pages/Landing'
import NotFound from './pages/NotFound'

// each page is its own file, downloaded when it is opened (Layout shows a skeleton meanwhile); the home page comes at once
const Jobs = lazy(() => import('./pages/Jobs'))
const JobDetail = lazy(() => import('./pages/JobDetail'))
const Browse = lazy(() => import('./pages/Browse'))
const Login = lazy(() => import('./pages/Login'))
const RegisterCandidate = lazy(() => import('./pages/RegisterCandidate'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Profile = lazy(() => import('./pages/Profile'))
const Matches = lazy(() => import('./pages/Matches'))
const Interview = lazy(() => import('./pages/Interview'))
const admin = (name) => lazy(() => import('./pages/AdminPages').then((m) => ({ default: m[name] })))
const AdminUsers = admin('AdminUsers')
const AdminSchools = admin('AdminSchools')
const AdminJobs = admin('AdminJobs')
const AdminCareerSites = admin('AdminCareerSites')

// every page, in one place (French URLs: the site is in French)
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        {/* the offers are for candidates only (the home page shows their counts) */}
        <Route path="offres" element={<RequireAuth role="CANDIDATE"><Jobs /></RequireAuth>} />
        <Route path="offres/:id" element={<RequireAuth role="CANDIDATE"><JobDetail /></RequireAuth>} />
        <Route path="stages" element={<RequireAuth role="CANDIDATE"><Jobs internships /></RequireAuth>} />
        <Route path="metiers" element={<RequireAuth role="CANDIDATE"><Browse /></RequireAuth>} />
        <Route path="connexion" element={<Login />} />
        <Route path="inscription" element={<RegisterCandidate />} />
        <Route
          path="espace"
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        />
        <Route path="profil" element={<RequireAuth role="CANDIDATE"><Profile /></RequireAuth>} />
        <Route path="entretien/:id" element={<RequireAuth role="CANDIDATE"><Interview /></RequireAuth>} />
        <Route path="mes-offres" element={<RequireAuth role="CANDIDATE"><Matches /></RequireAuth>} />
        <Route path="admin/utilisateurs" element={<RequireAuth role="ADMIN"><AdminUsers /></RequireAuth>} />
        <Route path="admin/ecoles" element={<RequireAuth role="ADMIN"><AdminSchools /></RequireAuth>} />
        <Route path="admin/offres" element={<RequireAuth role="ADMIN"><AdminJobs /></RequireAuth>} />
        <Route path="admin/sites-carrieres" element={<RequireAuth role="ADMIN"><AdminCareerSites /></RequireAuth>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
