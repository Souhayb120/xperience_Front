import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, CircleAlert, CircleCheck, CircleX, MapPin, Phone, ScanSearch, TrendingDown, TrendingUp } from 'lucide-react'
import { api } from '../api/client'
import { CompanyLogo } from '../components/Offers'
import { SkeletonCard } from '../components/Skeleton'

// one offer, opened from the list. Candidates apply outside the app: the offer's link, or by email.
export default function JobDetail() {
  const { id } = useParams()
  const { state } = useLocation()
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')
  const [, setParams] = useSearchParams()

  // "Tester mon CV": ?ats=1 makes the ATS section show the saved test or start one; then scroll to it
  function openAts() {
    setParams({ ats: '1' }, { replace: true, state })
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById('ats-scan')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  }

  useEffect(() => {
    api(`/jobs/${id}`).then(setJob).catch((e) => setError(e.status === 404 ? "Cette offre n'existe plus." : e.message))
  }, [id])

  useEffect(() => { if (job) document.title = `${job.title} | Xperience` }, [job])

  const applyHref = job && (job.url || (job.applyEmail ? `mailto:${job.applyEmail}` : null))

  return (
    <div className="wrap page offer-detail">
      {/* back to the same list, with its filters and page */}
      <Link to={state?.back ?? '/offres'} className="back-link"><ArrowLeft size={16} aria-hidden="true" /> Retour aux offres</Link>

      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {!job && !error && <div role="status" aria-busy="true"><span className="visually-hidden">Chargement…</span><SkeletonCard logo lines={6} /></div>}

      {job && (
        <article className="card offer-detail-card">
          <header className="offer-detail-head">
            <CompanyLogo company={job.company} />
            <div>
              <h1>{job.title}</h1>
              {job.company && <p className="offer-company">{job.company}</p>}
            </div>
          </header>

          <p className="offer-meta">
            {job.city && <span className="offer-place"><MapPin size={14} aria-hidden="true" />{job.city}</span>}
            {job.contractType && <span className="chip">{job.contractType}</span>}
            {job.category && <span className="chip">{job.category}</span>}
            {job.postedAt && <time dateTime={job.postedAt}>Publiée le {new Date(job.postedAt).toLocaleDateString('fr-MA', { day: 'numeric', month: 'long', year: 'numeric' })}</time>}
          </p>

          {/* opened from "Mes offres", "Mon espace" or the bell: the score shown there */}
          {state?.score != null && (
            <p className="offer-match">
              <span className="score-badge">{state.score} %</span>
              <span>
                de correspondance avec votre CV
                {state.matchingSkills?.length > 0 && <span className="muted">, en commun : {state.matchingSkills.join(', ')}</span>}
              </span>
            </p>
          )}

          {/* some sources leave 3-5 empty lines between paragraphs: one is enough */}
          {job.summary && <p className="offer-summary">{job.summary.replace(/\n\s*\n\s*(\n\s*)+/g, '\n\n')}</p>}

          {job.skills?.length > 0 && (
            <p className="match-skills">Compétences : {job.skills.map((s) => <span key={s} className="chip chip-brand">{s}</span>)}</p>
          )}

          {applyHref ? (
            <div className="offer-apply">
              <a className="btn btn-primary" href={applyHref} target="_blank" rel="noopener noreferrer">Postuler</a>
              <span className="muted">Vous postulez sur le site de l'offre.</span>
            </div>
          ) : (
            <p className="muted">Pas de lien de candidature pour cette offre.</p>
          )}

          {/* the two coaching tools, right under "Postuler" (which stays the one primary button) */}
          <section className="prep" aria-labelledby="prep-title">
            <h2 id="prep-title">Préparez votre candidature</h2>
            <div className="prep-tools">
              <button type="button" className="prep-tool" onClick={openAts}>
                <ScanSearch className="prep-icon" size={26} aria-hidden="true" />
                <span className="prep-text">
                  <strong>Tester mon CV (ATS)</strong>
                  <span>Ce que le logiciel du recruteur lit dans votre CV, et quoi corriger</span>
                </span>
                <ChevronRight className="prep-arrow" size={18} aria-hidden="true" />
              </button>
              <Link to={`/entretien/${job.id}`} state={state} className="prep-tool">
                <Phone className="prep-icon" size={26} aria-hidden="true" />
                <span className="prep-text">
                  <strong>Simuler l'entretien</strong>
                  <span>Un appel vocal avec un recruteur exigeant, puis une note par réponse</span>
                </span>
                <ChevronRight className="prep-arrow" size={18} aria-hidden="true" />
              </Link>
            </div>
          </section>

          <AtsScan jobId={job.id} />
        </article>
      )}
    </div>
  )
}

// The ATS test (CVmove style): can an ATS read the CV, what the offer asks next to what the CV shows,
// then what to change in the CV. The last test of the offer is saved: shown again for free until the CV changes.
// A new test = one Gemini call (limited per day). Opened from "Mes offres" with ?ats=1 it starts by itself.
const STATUS = {
  ok: { label: 'Couvert', icon: CircleCheck, className: 'ats-ok' },
  partiel: { label: 'À renforcer', icon: CircleAlert, className: 'ats-partial' },
  manquant: { label: 'Manquant', icon: CircleX, className: 'ats-missing' },
}

function AtsScan({ jobId }) {
  const [params] = useSearchParams()
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)   // looking for the saved test: no new test meanwhile
  const autoStart = params.get('ats') === '1'

  const scan = useCallback(() => {
    setLoading(true)
    setError('')
    api(`/me/ats/${jobId}`, { method: 'POST' })
      .then(setReport)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [jobId])

  // the saved test first (free); none yet and opened with ?ats=1: run one
  useEffect(() => {
    let active = true
    setChecking(true)
    api(`/me/ats/${jobId}`)
      .then((saved) => {
        if (!active) return
        if (saved) setReport(saved)
        else if (autoStart) scan()
      })
      .catch(() => { if (active && autoStart) scan() })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [jobId, autoStart, scan])

  const failed = report?.checks?.filter((c) => !c.ok) ?? []

  // nothing tested yet: the "Tester mon CV (ATS)" card above is the one way to start (no second button)
  if (!report && !error && !loading && !autoStart) return <section id="ats-scan" aria-hidden="true" />

  return (
    <section id="ats-scan" className="ats-scan" aria-labelledby="ats-title" aria-busy={loading}>
      <div className="ats-head">
        <h2 id="ats-title">Test ATS de votre CV</h2>
        <button type="button" className="btn btn-ghost" onClick={scan} disabled={loading || checking}>
          {loading ? 'Analyse en cours…' : report ? 'Relancer le test' : 'Tester mon CV pour cette offre'}
        </button>
      </div>
      {error && (
        <p className="alert alert-error" role="alert">
          {error} {error.includes('CV') && <Link to="/profil">Ajouter mon CV</Link>}
        </p>
      )}

      {report && !loading && (
        <div className="ats-report" aria-live="polite">
          <div className="ats-verdict">
            <span className={`ats-grade ats-grade-${report.grade}`} aria-label={`Note ${report.grade}`}>{report.grade}</span>
            <div>
              <p className="ats-verdict-title">{report.verdict} <span className="score-badge">{report.score} %</span></p>
              {report.summary && <p className="muted">{report.summary}</p>}
            </div>
          </div>
          {report.previousScore != null && (
            <p className={`ats-progress ${report.score >= report.previousScore ? 'ats-ok' : 'ats-missing'}`}>
              {report.score >= report.previousScore ? <TrendingUp size={16} aria-hidden="true" /> : <TrendingDown size={16} aria-hidden="true" />}
              Avec votre CV précédent : {report.previousGrade} ({report.previousScore} %), maintenant {report.grade} ({report.score} %),
              {' '}{report.score >= report.previousScore ? '+' : ''}{report.score - report.previousScore} points
            </p>
          )}
          <p className="muted ats-meta">
            Testé le {new Date(report.testedAt).toLocaleDateString('fr-MA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
            {' · '}{report.remainingToday} {report.remainingToday > 1 ? 'tests restants' : 'test restant'} aujourd'hui
          </p>

          {report.checks?.length > 0 && (
            <div>
              <h3>Lisibilité ATS de votre CV <span className="muted">({report.checks.length - failed.length}/{report.checks.length})</span></h3>
              <p className="muted">Un ATS ne regarde pas votre CV : il en extrait le texte. Voici ce qu'il arrive à lire.</p>
              <ul className="ats-checks">
                {/* problems first, each with what to do */}
                {[...failed, ...report.checks.filter((c) => c.ok)].map((c) => (
                  <li key={c.label} className={c.ok ? 'ats-ok' : 'ats-missing'}>
                    {c.ok ? <CircleCheck size={16} aria-hidden="true" /> : <CircleX size={16} aria-hidden="true" />}
                    <span>
                      <strong>{c.label}</strong>
                      <span className="visually-hidden">{c.ok ? ' : réussi' : ' : à corriger'}</span>
                      {!c.ok && <span className="ats-advice">{c.advice}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.actions.length > 0 && (
            <div>
              <h3>À faire pour optimiser votre CV</h3>
              <ol className="ats-actions">{report.actions.map((a) => <li key={a}>{a}</li>)}</ol>
            </div>
          )}

          {report.requirements.length > 0 && (
            <div>
              <h3>L'offre demande, votre CV montre</h3>
              <div className="ats-table-wrap">
                <table className="ats-table">
                  <thead><tr><th scope="col">L'offre demande</th><th scope="col">Votre CV</th><th scope="col">Statut</th></tr></thead>
                  <tbody>
                    {report.requirements.map((r) => {
                      const st = STATUS[r.status] ?? STATUS.partiel
                      return (
                        <tr key={r.requirement}>
                          <td>{r.requirement}</td>
                          <td>{r.cv}</td>
                          <td><span className={`ats-status ${st.className}`}><st.icon size={16} aria-hidden="true" />{st.label}</span></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(report.missingKeywords.length > 0 || report.skillsMissing.length > 0 || report.skillsFound.length > 0) && (
            <div>
              <h3>Mots-clés</h3>
              {report.skillsFound.length > 0 && (
                <p className="match-skills">Trouvés dans votre CV : {report.skillsFound.map((s) => <span key={s} className="chip chip-brand">{s}</span>)}</p>
              )}
              {(report.skillsMissing.length > 0 || report.missingKeywords.length > 0) && (
                <p className="match-skills">À ajouter si c'est vrai : {[...report.skillsMissing, ...report.missingKeywords].map((k) => <span key={k} className="chip chip-warn">{k}</span>)}</p>
              )}
            </div>
          )}

          {report.strengths.length > 0 && (
            <div>
              <h3>Vos points forts pour cette offre</h3>
              <ul className="ats-list">{report.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          )}

          <p className="muted">Analyse indicative par Gemini (Google) : chaque entreprise règle son ATS à sa façon, ce n'est pas une garantie de recrutement.</p>
        </div>
      )}
    </section>
  )
}
