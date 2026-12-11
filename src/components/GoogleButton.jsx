import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

// "Continuer avec Google": Google's own button gives an ID token, the backend checks it and returns our JWT.
// Hidden when VITE_GOOGLE_CLIENT_ID is empty. Google's script is loaded only on the pages that show the button.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve()
  return new Promise((resolve, reject) => {
    let script = document.querySelector(`script[src="${SCRIPT_SRC}"]`)
    if (!script) {
      script = document.createElement('script')
      script.src = SCRIPT_SRC
      script.async = true
      document.head.appendChild(script)
    }
    script.addEventListener('load', () => resolve(), { once: true })
    script.addEventListener('error', () => reject(new Error('Google indisponible')), { once: true })
  })
}

export default function GoogleButton() {
  const { loginWithGoogle } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const box = useRef(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!CLIENT_ID) return
    let cancelled = false
    loadGoogleScript()
      .then(() => {
        if (cancelled || !box.current) return
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: ({ credential }) => {
            setError('')
            loginWithGoogle(credential)
              .then(() => navigate(location.state?.from ?? '/espace', { replace: true }))
              .catch((e) => setError(e.message))
          },
        })
        window.google.accounts.id.renderButton(box.current, {
          text: 'continue_with', locale: 'fr', shape: 'rectangular', width: 300,
        })
      })
      .catch((e) => setError(e.message))
    return () => { cancelled = true }
  }, [loginWithGoogle, navigate, location.state])

  if (!CLIENT_ID) return null
  return (
    <div className="google-login">
      <p className="google-or muted">ou</p>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <div ref={box} />
    </div>
  )
}
