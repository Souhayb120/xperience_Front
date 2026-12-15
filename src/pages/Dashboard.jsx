import { Fragment, lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { OfferTable } from '../components/Offers'
import { SkeletonCard, SkeletonGrid, SkeletonLines } from '../components/Skeleton'

// the chart library is heavy: the numbers and tables show first, the charts follow
const BarChartCard = lazy(() => import('../components/BarChartCard'))
const DonutChartCard = lazy(() => import('../components/BarChartCard').then((m) => ({ default: m.DonutChartCard })))
const chartSkeleton = <SkeletonCard lines={10} />

// "Mon espace": one home per role
export default function Dashboard() {
  const { user } = useAuth()

  return (
    <div className="wrap page">
      <div className="page-head">
        <div>
          <h1>Mon espace</h1>
          <p className="muted" style={{ margin: 0 }}>{ROLE_LABELS[user.role]}</p>
        </div>
      </div>

      {user.role === 'CANDIDATE' && <CandidateHome />}
      {user.role === 'SCHOOL' && <SchoolHome />}
      {user.role === 'ADMIN' && <AdminHome />}
    </div>
  )
}

const ROLE_LABELS = {
  CANDIDATE: 'Espace candidat',
  SCHOOL: 'Espace école',
  ADMIN: 'Administration',
}

// load one endpoint and remember data / error
function useLoad(path) {
  const [state, setState] = useState({ data: null, error: '' })
  useEffect(() => {
    api(path)
      .then((data) => setState({ data, error: '' }))
      .catch((e) => setState({ data: null, error: e.message }))
  }, [path])
  return state
}

function Loading({ error }) {
  return error
    ? <p className="alert alert-error" role="alert">{error}</p>
    : <SkeletonGrid />
}

// ---------- candidate ----------
// the numbers of the candidate's matching offers (GET /api/me/matches/dashboard) + their profile
function CandidateHome() {
  const { data: profile, error } = useLoad('/me/profile')
  if (!profile) return <Loading error={error} />
  if (!profile.hasResume) {
    return (
      <div className="dash-grid">
        <section className="card stack" aria-labelledby="cv-title">
          <h2 id="cv-title" style={{ fontSize: 'var(--fs-xl)' }}>Ajoutez votre CV</h2>
          <p className="muted">Xperience lit vos compétences dans votre CV, puis vous montre ici vos statistiques et les nouvelles offres qui vous correspondent.</p>
          <div><Link to="/mes-offres" className="btn btn-primary">Ajouter mon CV</Link></div>
        </section>
        <ProfileCard profile={profile} />
      </div>
    )
  }
  return <CandidateStats profile={profile} />
}

function CandidateStats({ profile }) {
  const { data: stats, error } = useLoad('/me/matches/dashboard')
  if (!stats) return <Loading error={error} />

  if (stats.totalMatches === 0) {
    return (
      <div className="dash-grid">
        <section className="card stack" aria-labelledby="none-title">
          <h2 id="none-title" style={{ fontSize: 'var(--fs-xl)' }}>Pas encore d'offre pour votre CV</h2>
          <p className="muted">De nouvelles offres arrivent chaque jour : la cloche en haut vous prévient dès qu'une offre vous correspond.</p>
          <div><Link to="/offres" className="btn btn-ghost">Voir toutes les offres</Link></div>
        </section>
        <ProfileCard profile={profile} />
      </div>
    )
  }

  const tiles = [
    { label: 'Offres pour votre CV', value: stats.totalMatches },
    { label: 'Forte correspondance (70 % et +)', value: stats.strongMatches },
    { label: 'Score moyen', value: `${stats.averageScore} %` },
    { label: 'Meilleur score', value: `${stats.bestScore} %` },
  ]
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '1.75rem' }}>
      {stats.newMatches.count > 0 && (
        <OfferSection id="new-title" offers={stats.newMatches.offers} linkText="Voir mes offres"
                      title={stats.newMatches.count === 1
                        ? 'Une nouvelle offre correspond à votre CV'
                        : `${stats.newMatches.count} nouvelles offres correspondent à votre CV`}
                      text="Vous ne les avez pas encore vues." />
      )}

      <ul className="stat-tiles" aria-label="Vos chiffres">
        {tiles.map(({ label, value }) => (
          <li key={label} className="stat-tile">
            <strong>{value}</strong>
            <span>{label}</span>
          </li>
        ))}
      </ul>

      <OfferSection id="top-title" offers={stats.topMatches} title="Vos meilleures offres" linkText="Voir toutes mes offres"
                    text="Le score est indicatif, pas une garantie de recrutement." />

      {/* the score chart leads (best band in lime); function and city are smaller ranked lists */}
      <div className="dash-main">
        <Suspense fallback={chartSkeleton}>
          <BarChartCard title="Vos offres par score" data={stats.scoreBands} highlight={0} height={260} />
        </Suspense>
        <ProfileCard profile={profile} />
      </div>

      <div className="grid-2" style={{ alignItems: 'start', gap: '1.5rem' }}>
        <RankCard title="Vos offres par fonction" data={stats.byCategory} />
        <RankCard title="Vos offres par ville" data={stats.byCity} />
      </div>
    </div>
  )
}

// a short ranked list with a thin bar per line (data = [{ label, count }], biggest first)
function RankCard({ title, data }) {
  const max = data[0]?.count || 1
  return (
    <section className="card chart-card" aria-label={title}>
      <h2 style={{ fontSize: 'var(--fs-base)', margin: 0 }}>{title}</h2>
      {data.length === 0 ? <p className="muted" style={{ margin: 0 }}>Aucune offre pour le moment.</p> : (
        <ul className="rank-list">
          {data.map((d) => (
            <li key={d.label}>
              <span>{d.label}</span>
              <span className="rank-count">{d.count} offre{d.count > 1 ? 's' : ''}</span>
              <span className="rank-bar" aria-hidden="true"><i style={{ width: `${(d.count / max) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// a title, a link to "Mes offres" and a short table of offers
function OfferSection({ id, title, text, linkText, offers }) {
  return (
    <section className="stack" aria-labelledby={id}>
      <div className="page-head" style={{ margin: 0 }}>
        <div>
          <h2 id={id} style={{ fontSize: 'var(--fs-lg)', margin: 0 }}>{title}</h2>
          <p className="muted" style={{ margin: 0 }}>{text}</p>
        </div>
        <Link to="/mes-offres" className="btn btn-ghost btn-sm">{linkText}</Link>
      </div>
      <OfferTable offers={offers} label={title} back="/espace" />
    </section>
  )
}

function ProfileCard({ profile }) {
  return (
    <section className="card stack" aria-labelledby="profil-title">
      <h2 id="profil-title" style={{ fontSize: 'var(--fs-lg)', margin: 0 }}>Mon profil</h2>
      <dl className="kv">
        <dt>Ville</dt><dd>{profile.city ?? 'À compléter'}</dd>
        <dt>Expérience</dt><dd>{profile.yearsExperience != null ? `${profile.yearsExperience} ${profile.yearsExperience > 1 ? 'ans' : 'an'}` : 'À compléter'}</dd>
        <dt>École</dt><dd>{profile.school ? `${profile.school.name} (${profile.school.city})` : 'Aucune'}</dd>
      </dl>
      <div className="row">
        {profile.skills.length > 0
          ? profile.skills.map((skill) => <span key={skill} className="chip chip-brand">{skill}</span>)
          : <span className="muted">Aucune compétence trouvée dans votre CV.</span>}
      </div>
      <div><Link to="/profil" className="btn btn-ghost btn-sm">Modifier mon profil</Link></div>
    </section>
  )
}

// ---------- school ----------
function SchoolHome() {
  const { data: school, error } = useLoad('/school/me')
  const [copied, setCopied] = useState(false)
  if (!school) return <Loading error={error} />

  async function copyCode() {
    await navigator.clipboard.writeText(school.code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
    <div className="dash-grid">
      <section className="card stack" style={{ textAlign: 'center' }} aria-labelledby="code-title">
        <h2 id="code-title" style={{ fontSize: 'var(--fs-xl)' }}>Le code de {school.name}</h2>
        <p className="big-code">{school.code}</p>
        <div>
          <button className="btn btn-primary" onClick={copyCode}>{copied ? 'Code copié' : 'Copier le code'}</button>
        </div>
        <p className="muted">Donnez ce code à vos étudiants : ils l'ajoutent à l'inscription ou dans leur profil.</p>
      </section>
      <section className="card stack" aria-labelledby="ecole-title">
        <h2 id="ecole-title" style={{ fontSize: 'var(--fs-xl)' }}>Votre école</h2>
        <dl className="kv">
          <dt>Nom</dt><dd>{school.name}</dd>
          <dt>Ville</dt><dd>{school.city}</dd>
          <dt>Contact</dt><dd>{school.contactName}</dd>
          <dt>Email</dt><dd>{school.email}</dd>
        </dl>
      </section>
    </div>
    <SchoolStudents />
    </>
  )
}

// the students who joined with the school's code, each with their best offers
function SchoolStudents() {
  const { data, error } = useLoad('/school/students?size=50')
  const [open, setOpen] = useState(null)        // id of the student whose offers are shown
  const [matches, setMatches] = useState({})     // id -> list of matches
  const [matchesError, setMatchesError] = useState('')

  async function toggle(id) {
    if (open === id) return setOpen(null)
    setOpen(id)
    setMatchesError('')
    if (!matches[id]) {
      try {
        const result = await api(`/school/students/${id}/matches?size=5`)
        setMatches((m) => ({ ...m, [id]: result.content }))
      } catch (e) { setMatchesError(e.message) }
    }
  }

  if (!data) return <div style={{ marginTop: '2rem' }}><Loading error={error} /></div>

  return (
    <section style={{ marginTop: '2.5rem' }} aria-labelledby="etudiants-title">
      <h2 id="etudiants-title" style={{ fontSize: 'var(--fs-xl)' }}>
        Vos étudiants <span className="muted">({data.page.totalElements})</span>
      </h2>
      {data.content.length === 0 && (
        <div className="card empty">Aucun étudiant pour le moment. Partagez votre code pour qu'ils vous rejoignent.</div>
      )}
      {data.content.length > 0 && (
        <div className="table-wrap card">
          <table className="data-table cards-on-phone" aria-labelledby="etudiants-title">
            <thead>
              <tr>
                <th scope="col">Étudiant</th><th scope="col">Ville</th><th scope="col">Expérience</th>
                <th scope="col">Compétences</th><th scope="col">CV</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data.content.map((student) => (
                <Fragment key={student.id}>
                  <tr>
                    <td data-label="Étudiant">{student.fullName}<br /><small className="muted cell-email">{student.email}</small></td>
                    <td data-label="Ville">{student.city ?? <span className="muted">n.c.</span>}</td>
                    <td data-label="Expérience">
                      {student.yearsExperience != null
                        ? `${student.yearsExperience} ${student.yearsExperience > 1 ? 'ans' : 'an'}`
                        : <span className="muted">n.c.</span>}
                    </td>
                    {/* the first skills only: the opened row lists them all */}
                    <td data-label="Compétences">
                      {student.skills.length > 0
                        ? <span>{student.skills.slice(0, 3).join(', ')}{student.skills.length > 3 && <span className="muted"> + {student.skills.length - 3}</span>}</span>
                        : <span className="muted">Aucune</span>}
                    </td>
                    <td data-label="CV"><span className={`chip ${student.hasResume ? 'chip-brand' : ''}`}>{student.hasResume ? 'Oui' : 'Non'}</span></td>
                    <td className="cell-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggle(student.id)}
                              aria-expanded={open === student.id}
                              aria-label={`${open === student.id ? 'Masquer' : 'Voir'} ses offres : ${student.fullName}`}>
                        {open === student.id ? 'Masquer ses offres' : 'Voir ses offres'}
                      </button>
                    </td>
                  </tr>
                  {open === student.id && (
                    <tr className="row-detail">
                      <td colSpan={6}>
                        <div className="stack">
                          {student.skills.length > 3 && (
                            <div className="row">{student.skills.map((s) => <span key={s} className="chip">{s}</span>)}</div>
                          )}
                          {matchesError && <p className="alert alert-error" role="alert">{matchesError}</p>}
                          {!matches[student.id] && !matchesError && <div role="status" aria-busy="true"><span className="visually-hidden">Chargement…</span><SkeletonLines count={3} /></div>}
                          {matches[student.id]?.length === 0 && <p className="muted">Aucune offre ne correspond encore à son profil.</p>}
                          {matches[student.id]?.length > 0 && (
                            <OfferTable offers={matches[student.id]} label={`Meilleures offres de ${student.fullName}`} linked={false} />
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// ---------- admin ----------
function AdminHome() {
  const users = useLoad('/admin/users?size=1')
  const schools = useLoad('/admin/schools?size=1')

  const tiles = [
    { label: 'Utilisateurs', state: users },
    { label: 'Écoles', state: schools },
  ]
  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <div className="dash-grid">
        {tiles.map(({ label, state }) => (
          <section key={label} className="card stack">
            <h2 style={{ fontSize: 'var(--fs-lg)', margin: 0 }}>{label}</h2>
            <p className="big-code" style={{ letterSpacing: 0, margin: 0, fontSize: '1.9rem' }}>
              {state.data ? state.data.page.totalElements : state.error ? 'n.c.' : '…'}
            </p>
          </section>
        ))}
      </div>
      <AdminStats />
    </div>
  )
}

// charts of the visible offers + the newest candidates (GET /api/admin/stats)
function AdminStats() {
  const { data: stats, error } = useLoad('/admin/stats')
  if (!stats) return <Loading error={error} />

  return (
    <>
      <div className="grid-2" style={{ alignItems: 'start', gap: '1.5rem' }}>
        <Suspense fallback={chartSkeleton}><BarChartCard title="Offres par ville" data={stats.offersByCity} /></Suspense>
        <Suspense fallback={chartSkeleton}><DonutChartCard title="Offres par fonction" data={stats.offersByCategory} /></Suspense>
      </div>

      <section className="stack" aria-labelledby="latest-title">
        <div className="page-head" style={{ margin: 0 }}>
          <h2 id="latest-title" style={{ fontSize: 'var(--fs-xl)', margin: 0 }}>Derniers candidats inscrits</h2>
          <Link to="/admin/utilisateurs" className="btn btn-ghost btn-sm">Voir tous les utilisateurs</Link>
        </div>
        {stats.latestCandidates.length === 0 ? (
          <p className="empty">Aucun candidat inscrit pour le moment.</p>
        ) : (
          <div className="table-wrap card">
            <table className="data-table cards-on-phone">
              <thead><tr><th scope="col">Nom</th><th scope="col">Email</th><th scope="col">Ville</th><th scope="col">École</th><th scope="col">CV</th><th scope="col">Inscrit le</th></tr></thead>
              <tbody>
                {stats.latestCandidates.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Nom">{c.fullName}</td>
                    <td data-label="Email" className="cell-email">{c.email}</td>
                    <td data-label="Ville">{c.city ?? <span className="muted">n.c.</span>}</td>
                    <td data-label="École">{c.schoolName ?? <span className="muted">n.c.</span>}</td>
                    <td data-label="CV"><span className={`chip ${c.hasResume ? 'chip-brand' : ''}`}>{c.hasResume ? 'Oui' : 'Non'}</span></td>
                    <td data-label="Inscrit le">{new Date(c.createdAt).toLocaleDateString('fr-MA')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
