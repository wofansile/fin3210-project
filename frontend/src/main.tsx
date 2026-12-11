import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@fontsource/instrument-serif/400-italic.css'
import './styles.css'
import { Shell, Welcome } from './shell'
import { BROWSER_DEMO } from './api'
import { SessionProvider } from './state'
import { Brand } from './ui'

const Advisor = lazy(() => import('./advisor').then(module => ({ default: module.Advisor })))
const Analysis = lazy(() => import('./analysis').then(module => ({ default: module.Analysis })))
const AssistantPage = lazy(() => import('./assistant-page').then(module => ({ default: module.AssistantPage })))
const ChallengePage = lazy(() => import('./commercial-pages').then(module => ({ default: module.ChallengePage })))
const Dashboard = lazy(() => import('./dashboard').then(module => ({ default: module.Dashboard })))
const MembershipPage = lazy(() => import('./commercial-pages').then(module => ({ default: module.MembershipPage })))
const ProfilePage = lazy(() => import('./profile').then(module => ({ default: module.ProfilePage })))
const RewardsPage = lazy(() => import('./commercial-pages').then(module => ({ default: module.RewardsPage })))
const Sandbox = lazy(() => import('./sandbox').then(module => ({ default: module.Sandbox })))
const Validation = lazy(() => import('./validation').then(module => ({ default: module.Validation })))

const Router = BROWSER_DEMO ? HashRouter : BrowserRouter
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <SessionProvider>
        <Suspense fallback={<div className="splash"><Brand /></div>}>
        <Routes>
          <Route path="/" element={<Welcome />} />
          <Route element={<Shell />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/advisor" element={<Advisor />} />
            <Route path="/analysis" element={<Analysis />} />
            <Route path="/sandbox" element={<Sandbox />} />
            <Route path="/validation" element={<Validation />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/challenge" element={<ChallengePage />} />
            <Route path="/rewards" element={<RewardsPage />} />
            <Route path="/membership" element={<MembershipPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </SessionProvider>
    </Router>
  </StrictMode>,
)
