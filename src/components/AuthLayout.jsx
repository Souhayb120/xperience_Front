import MatchAnimation from './MatchAnimation'

// login / sign-up: a photo with the matching animation on the left, the form on the right
export default function AuthLayout({ title, intro, children }) {
  return (
    <div className="auth-split">
      <aside className="auth-visual">
        {/* lazy: phones hide this panel, so they never download it. Photo: Cedric Fauntleroy on Pexels (free licence) */}
        <div className="auth-photo-wrap">
          <img className="auth-photo" loading="lazy" src="/images/login.webp" alt="" width="1200" height="1800" />
        </div>
        <div className="auth-visual-inner">
          <div>
            <p className="auth-visual-title">Votre CV rencontre les bonnes offres.</p>
            <p className="auth-visual-text">
              Xperience lit vos compétences et classe les offres de tous les métiers selon votre CV.
            </p>
          </div>
          <MatchAnimation />
        </div>
      </aside>

      <section className="auth-panel">
        <div className="auth-form">
          {title && <h1>{title}</h1>}
          {intro && <div className="muted">{intro}</div>}
          {children}
        </div>
      </section>
    </div>
  )
}
