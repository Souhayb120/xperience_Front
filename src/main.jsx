import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import App from './App'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/manrope'
import './styles/global.css'

// after a deploy, a tab opened before asks for page files that no longer exist: reload once to get the new version
// (not offline, not twice in 10 s: a network problem must not loop, PageErrorBoundary shows it)
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('xperience.reloadedAt'))
  if (!navigator.onLine || Date.now() - last < 10_000) return
  sessionStorage.setItem('xperience.reloadedAt', Date.now())
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
