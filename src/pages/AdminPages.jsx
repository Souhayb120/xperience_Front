import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import Field from '../components/Field'
import ConfirmDialog from '../components/ConfirmDialog'
import { TableSkeleton } from '../components/Skeleton'

// The ADMIN pages: users, schools, offers, career sites. Each list loads a page of 20 from the API.

// "Are you sure?" before a delete: ask({ title, text, yesLabel, action }) opens the dialog, Oui runs action
function useConfirm() {
  const [question, ask] = useState(null)
  const dialog = question && (
    <ConfirmDialog title={question.title} text={question.text} yesLabel={question.yesLabel}
                   onYes={() => { ask(null); void question.action() }} onNo={() => ask(null)} />
  )
  return [dialog, ask]
}

function usePagedList(path) {
  const [page, setPage] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const separator = path.includes('?') ? '&' : '?'

  const load = useCallback(() => {
    api(`${path}${separator}page=${page}&size=20`).then(setResult).catch((e) => setError(e.message))
  }, [path, separator, page])

  useEffect(() => { load() }, [load])
  return { result, error, setError, page, setPage, reload: load }
}

function Pager({ result, page, setPage }) {
  const total = result?.page?.totalPages ?? 0
  if (total <= 1) return null
  return (
    <nav className="pager" aria-label="Pages">
      <button className="btn btn-ghost btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Page précédente</button>
      <span className="muted">Page {page + 1} sur {total}</span>
      <button className="btn btn-ghost btn-sm" disabled={page + 1 >= total} onClick={() => setPage(page + 1)}>Page suivante</button>
    </nav>
  )
}

const ROLE_NAMES = { CANDIDATE: 'Candidat', SCHOOL: 'École', ADMIN: 'Administrateur' }
const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-MA') : '')

// ---------- users ----------
export function AdminUsers() {
  const { result, error, setError, page, setPage, reload } = usePagedList('/admin/users')

  const [dialog, ask] = useConfirm()

  const remove = (user) => ask({
    title: `Supprimer le compte de ${user.fullName} ?`, text: 'Son profil et son CV seront supprimés.', yesLabel: 'Oui, supprimer',
    action: async () => {
      try { await api(`/admin/users/${user.id}`, { method: 'DELETE' }); reload() } catch (e) { setError(e.message) }
    },
  })

  return (
    <div className="wrap page">
      {dialog}
      <div className="page-head">
        <h1>Utilisateurs</h1>
        <span className="muted">{result ? `${result.page.totalElements} compte(s)` : ''}</span>
      </div>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <div className="table-wrap card">
        <table className="data-table cards-on-phone">
          <thead><tr><th scope="col">Nom</th><th scope="col">Email</th><th scope="col">Téléphone</th><th scope="col">Rôle</th><th scope="col">Inscrit le</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            {result?.content.map((user) => (
              <tr key={user.id}>
                <td data-label="Nom">{user.fullName}</td>
                <td data-label="Email" className="cell-email">{user.email}</td>
                <td data-label="Téléphone">{user.phoneNumber || <span className="muted">n.c.</span>}</td>
                <td data-label="Rôle"><span className="chip">{ROLE_NAMES[user.role]}</span></td>
                <td data-label="Inscrit le">{formatDate(user.createdAt)}</td>
                <td className="cell-actions">
                  {/* schools are deleted from their own page (with their data) */}
                  {user.role === 'CANDIDATE' && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(user)} aria-label={`Supprimer ${user.fullName}`}>Supprimer</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!result && !error && <TableSkeleton />}
      </div>
      <Pager result={result} page={page} setPage={setPage} />
    </div>
  )
}

// ---------- schools ----------
const EMPTY_SCHOOL = { name: '', city: '', contactName: '', email: '', phoneNumber: '', password: '' }

export function AdminSchools() {
  const { result, error, setError, page, setPage, reload } = usePagedList('/admin/schools')
  const [form, setForm] = useState(EMPTY_SCHOOL)
  const [errors, setErrors] = useState({})
  const [showForm, setShowForm] = useState(false)
  const [created, setCreated] = useState(null)

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  async function create(event) {
    event.preventDefault()
    setErrors({}); setError(''); setCreated(null)
    try {
      const school = await api('/admin/schools', { method: 'POST', body: form })
      setCreated(school); setForm(EMPTY_SCHOOL); setShowForm(false); reload()
    } catch (e) { setErrors(e.fields ?? {}); setError(e.message) }
  }

  const [dialog, ask] = useConfirm()

  const newCode = (school) => ask({
    title: `Nouveau code pour ${school.name} ?`, text: "L'ancien code ne marchera plus. Les étudiants déjà liés restent liés.",
    yesLabel: 'Oui, nouveau code',
    action: async () => {
      try { await api(`/admin/schools/${school.id}/new-code`, { method: 'POST' }); reload() } catch (e) { setError(e.message) }
    },
  })

  const remove = (school) => ask({
    title: `Supprimer l'école ${school.name} ?`, text: 'Son compte est supprimé aussi. Ses étudiants restent inscrits.',
    yesLabel: 'Oui, supprimer',
    action: async () => {
      try { await api(`/admin/schools/${school.id}`, { method: 'DELETE' }); reload() } catch (e) { setError(e.message) }
    },
  })

  return (
    <div className="wrap page">
      {dialog}
      <div className="page-head">
        <h1>Écoles</h1>
        <button className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
          {showForm ? 'Fermer' : 'Ajouter une école'}
        </button>
      </div>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {created && (
        <p className="alert alert-info" role="status">
          École « {created.name} » créée. Son code : <strong>{created.code}</strong>
        </p>
      )}

      {showForm && (
        <form className="card form" onSubmit={create} noValidate style={{ marginBottom: '1.5rem' }}>
          <div className="grid-2" style={{ alignItems: 'start', gap: '1rem' }}>
            <Field label="Nom de l'école" name="name" value={form.name} onChange={update} error={errors.name} />
            <Field label="Ville" name="city" value={form.city} onChange={update} error={errors.city} />
            <Field label="Nom du contact" name="contactName" value={form.contactName} onChange={update} error={errors.contactName} />
            <Field label="Email de connexion" name="email" type="email" value={form.email} onChange={update} error={errors.email} />
            <Field label="Téléphone" name="phoneNumber" type="tel" value={form.phoneNumber} onChange={update} error={errors.phoneNumber} />
            <Field label="Mot de passe" name="password" type="password" hint="8 caractères minimum" value={form.password} onChange={update} error={errors.password} />
          </div>
          <div><button className="btn btn-primary" type="submit">Créer l'école</button></div>
        </form>
      )}

      <div className="table-wrap card">
        <table className="data-table cards-on-phone">
          <thead><tr><th scope="col">École</th><th scope="col">Ville</th><th scope="col">Code</th><th scope="col">Contact</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            {result?.content.map((school) => (
              <tr key={school.id}>
                <td data-label="École">{school.name}</td>
                <td data-label="Ville">{school.city}</td>
                <td data-label="Code"><code className="code">{school.code}</code></td>
                <td data-label="Contact"><span>{school.contactName}<br /><small className="muted cell-email">{school.email}</small></span></td>
                <td className="cell-actions">
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => newCode(school)}>Nouveau code</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(school)} aria-label={`Supprimer l'école ${school.name}`}>Supprimer</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!result && !error && <TableSkeleton />}
        {result?.content.length === 0 && <p className="empty">Aucune école pour le moment.</p>}
      </div>
      <Pager result={result} page={page} setPage={setPage} />
    </div>
  )
}

// ---------- offers ----------
const SOURCE_NAMES = { carriere: 'Carrières entreprises', linkedin: 'LinkedIn' }
const SORTS = [
  ['date-desc', 'Plus récentes'],
  ['date-asc', 'Plus anciennes'],
  ['title-asc', 'Titre A → Z'],
  ['title-desc', 'Titre Z → A'],
]
const PERIODS = [[1, "Aujourd'hui"], [7, '7 jours'], [15, '15 jours'], [30, '1 mois'], [60, '2 mois']]
const MAX_DAYS = 62
const IMPORT_SOURCES = ['carriere', 'linkedin']   // the only offer sources (2026-12-07)
const isoDay = (date) => date.toISOString().slice(0, 10)

export function AdminJobs() {
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ q: '', city: '', category: '', source: '', sort: 'date-desc' })
  const [choices, setChoices] = useState({ cities: [], categories: [], sources: [] })

  const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()
  const { result, error, setError, page, setPage, reload } = usePagedList(`/admin/jobs?${params}`)

  const loadChoices = useCallback(() => { api('/admin/jobs/filters').then(setChoices).catch(() => {}) }, [])
  useEffect(() => { loadChoices() }, [loadChoices])

  // the search box waits 300 ms after the last key before asking the server
  useEffect(() => {
    const timer = setTimeout(() => setFilters((f) => (f.q === search ? f : { ...f, q: search })), 300)
    return () => clearTimeout(timer)
  }, [search])
  useEffect(() => { setPage(0) }, [params, setPage])

  const setFilter = (e) => setFilters({ ...filters, [e.target.name]: e.target.value })
  const reset = () => { setSearch(''); setFilters({ q: '', city: '', category: '', source: '', sort: 'date-desc' }) }

  const [dialog, ask] = useConfirm()

  const remove = (job) => ask({
    title: 'Supprimer cette offre ?', text: `« ${job.title} » ne sera plus montrée aux candidats.`, yesLabel: 'Oui, supprimer',
    action: async () => {
      try { await api(`/admin/jobs/${job.id}`, { method: 'DELETE' }); reload() } catch (e) { setError(e.message) }
    },
  })

  return (
    <div className="wrap page">
      {dialog}
      <div className="page-head">
        <h1>Offres</h1>
        <span className="muted">{result ? `${result.page.totalElements} offre(s)` : ''}</span>
      </div>

      {/* one tab per source: career sites and LinkedIn offers are kept apart, each with its own import */}
      <div className="source-tabs" role="tablist" aria-label="Source des offres">
        {['', ...IMPORT_SOURCES, ...choices.sources.filter((s) => !IMPORT_SOURCES.includes(s))].map((s) => (
          <button key={s || 'all'} type="button" role="tab" aria-selected={filters.source === s}
                  className={`source-tab${filters.source === s ? ' active' : ''}`}
                  onClick={() => setFilters({ ...filters, source: s })}>
            {s ? SOURCE_NAMES[s] ?? s : 'Toutes'}
          </button>
        ))}
      </div>

      {IMPORT_SOURCES.includes(filters.source)
        ? <ImportPanel key={filters.source} source={filters.source} onImported={() => { reload(); loadChoices() }} />
        : <p className="muted import-hint">Pour importer des offres, ouvrez l'onglet Carrières entreprises ou LinkedIn.</p>}

      <div className="card filters" role="search">
        <input className="input" type="search" placeholder="Rechercher un titre ou une entreprise…"
               aria-label="Rechercher" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="select" name="city" aria-label="Ville" value={filters.city} onChange={setFilter}>
          <option value="">Toutes les villes</option>
          {choices.cities.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="select" name="category" aria-label="Fonction" value={filters.category} onChange={setFilter}>
          <option value="">Toutes les fonctions</option>
          {choices.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="select" name="sort" aria-label="Trier" value={filters.sort} onChange={setFilter}>
          {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button className="btn btn-ghost btn-sm" onClick={reset}>Effacer</button>
      </div>

      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <div className="table-wrap card">
        <table className="data-table cards-on-phone">
          <thead><tr><th scope="col">Offre</th><th scope="col">Ville</th><th scope="col">Fonction</th><th scope="col">Source</th><th scope="col">Publiée le</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            {result?.content.map((job) => (
              <tr key={job.id}>
                <td data-label="Offre">
                  <span>
                    {job.url ? <a href={job.url} target="_blank" rel="noopener noreferrer">{job.title}</a> : job.title}
                    {job.company && <><br /><small className="muted">{job.company}</small></>}
                  </span>
                </td>
                <td data-label="Ville">{job.city ?? <span className="muted">n.c.</span>}</td>
                <td data-label="Fonction">{job.category ?? <span className="muted">n.c.</span>}</td>
                <td data-label="Source"><span className="chip">{SOURCE_NAMES[job.source] ?? job.source}</span></td>
                <td data-label="Publiée le">{job.postedAt ? new Date(job.postedAt).toLocaleDateString('fr-MA') : <span className="muted">n.c.</span>}</td>
                <td className="cell-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(job)} aria-label={`Supprimer l'offre ${job.title}`}>Supprimer</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!result && !error && <TableSkeleton />}
        {result?.content.length === 0 && <p className="empty">Aucune offre ne correspond à ces filtres.</p>}
      </div>
      <Pager result={result} page={page} setPage={setPage} />
    </div>
  )
}

// imports the offers of one source published in a chosen period, from the oldest to the newest.
// LinkedIn: one Apify run (1-2 minutes, paid beyond the free credit).
function ImportPanel({ source, onImported }) {
  const today = new Date()
  const [since, setSince] = useState(isoDay(new Date(today.getTime() - 6 * 86400000)))
  const [state, setState] = useState({ running: false, message: '', error: '' })

  // both dates at midnight UTC, so the difference is a whole number of days
  const days = Math.round((Date.parse(isoDay(today)) - Date.parse(since)) / 86400000) + 1
  const pickPeriod = (n) => setSince(isoDay(new Date(today.getTime() - (n - 1) * 86400000)))

  async function run() {
    setState({ running: true, message: '', error: '' })
    try {
      const { read, added, running } = await api(`/admin/scraper/run?source=${source}&days=${days}`, { method: 'POST' })
      setState({
        running: false, error: '',
        message: running
          ? "Import lancé : il continue sur le serveur pendant 10 à 15 minutes. Rechargez ce tableau ensuite pour voir les nouvelles offres."
          : added > 0
          ? `${added} nouvelle(s) offre(s) ajoutée(s) sur ${read} lue(s).`
          : `Aucune nouvelle offre : les ${read} offres lues sont déjà dans Xperience.`,
      })
      if (added > 0) onImported()
    } catch (e) {
      setState({ running: false, message: '', error: e.message })
    }
  }

  return (
    <section className="card import-panel" aria-labelledby="import-panel-title">
      <div className="import-panel-head">
        <h2 id="import-panel-title">Importer depuis {SOURCE_NAMES[source]}</h2>
        <p className="muted">
          {source === 'linkedin'
            ? "Choisissez la période : une recherche LinkedIn par domaine (RH, finance, IT, commercial, santé, hôtellerie…, 30 offres chacun) via Apify, environ 0,75 $ par import. Les offres déjà connues sont ignorées."
            : 'Choisissez la période : les offres publiées depuis cette date sur les sites carrières actifs (page Sites carrières) sont ajoutées, sans doublons.'}
        </p>
      </div>
      <div className="import-panel-row">
        <div className="row" role="group" aria-label="Période">
          {PERIODS.map(([n, label]) => (
            <button key={n} type="button" className={`btn btn-sm ${days === n ? 'btn-primary' : 'btn-ghost'}`}
                    aria-pressed={days === n} onClick={() => pickPeriod(n)}>{label}</button>
          ))}
        </div>
        <label className="import-since">
          Depuis le
          <input className="input" type="date" value={since} onChange={(e) => setSince(e.target.value)}
                 min={isoDay(new Date(today.getTime() - (MAX_DAYS - 1) * 86400000))} max={isoDay(today)} />
        </label>
        <button className="btn btn-primary" onClick={run} disabled={state.running || days < 1 || days > MAX_DAYS}>
          {state.running ? 'Import en cours…' : `Importer ${days} jour${days > 1 ? 's' : ''}`}
        </button>
      </div>
      {state.message && <p className="alert alert-info" role="status">{state.message}</p>}
      {state.error && <p className="alert alert-error" role="alert">{state.error}</p>}
    </section>
  )
}

// ---------- company career sites ----------
const ATS_NAMES = { SMARTRECRUITERS: 'SmartRecruiters', WORKABLE: 'Workable', JSONLD_PAGE: 'Page carrière' }
const ATS_HINTS = {
  SMARTRECRUITERS: "L'identifiant de l'entreprise dans l'adresse jobs.smartrecruiters.com/IDENTIFIANT",
  WORKABLE: "Le compte dans l'adresse apply.workable.com/COMPTE",
  JSONLD_PAGE: "L'adresse de la page qui liste les offres (https://...)",
}
const EMPTY_SITE = { companyName: '', ats: 'SMARTRECRUITERS', identifier: '' }

export function AdminCareerSites() {
  const [sites, setSites] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(EMPTY_SITE)
  const [errors, setErrors] = useState({})
  const [showForm, setShowForm] = useState(false)
  const [running, setRunning] = useState(null)
  const [message, setMessage] = useState('')

  const load = useCallback(() => { api('/admin/career-sources').then(setSites).catch((e) => setError(e.message)) }, [])
  useEffect(() => { load() }, [load])

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  async function create(event) {
    event.preventDefault()
    setErrors({}); setError('')
    try {
      await api('/admin/career-sources', { method: 'POST', body: form })
      setForm(EMPTY_SITE); setShowForm(false); load()
    } catch (e) { setErrors(e.fields ?? {}); setError(e.message) }
  }

  async function toggle(site) {
    try {
      await api(`/admin/career-sources/${site.id}`, {
        method: 'PUT', body: { companyName: site.companyName, ats: site.ats, identifier: site.identifier, active: !site.active },
      })
      load()
    } catch (e) { setError(e.message) }
  }

  const [dialog, ask] = useConfirm()

  const remove = (site) => ask({
    title: `Ne plus lire le site de ${site.companyName} ?`, text: 'Les offres déjà importées restent.', yesLabel: 'Oui, supprimer',
    action: async () => {
      try { await api(`/admin/career-sources/${site.id}`, { method: 'DELETE' }); load() } catch (e) { setError(e.message) }
    },
  })

  async function run(site) {
    setRunning(site.id); setMessage(''); setError('')
    try {
      const { read, added } = await api(`/admin/career-sources/${site.id}/run?days=30`, { method: 'POST' })
      setMessage(`${site.companyName} : ${added} nouvelle(s) offre(s) sur ${read} lue(s) (30 derniers jours).`)
      load()
    } catch (e) { setError(e.message) } finally { setRunning(null) }
  }

  return (
    <div className="wrap page">
      {dialog}
      <div className="page-head">
        <div>
          <h1>Sites carrières</h1>
          <p className="muted" style={{ margin: 0 }}>
            Les sites carrières d'entreprises au Maroc que Xperience lit chaque jour. Vérifiez les conditions du site avant de l'ajouter.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
          {showForm ? 'Fermer' : 'Ajouter un site'}
        </button>
      </div>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-info" role="status">{message}</p>}

      {showForm && (
        <form className="card form" onSubmit={create} noValidate style={{ marginBottom: '1.5rem' }}>
          <div className="grid-2" style={{ alignItems: 'start', gap: '1rem' }}>
            <Field label="Entreprise" name="companyName" value={form.companyName} onChange={update} error={errors.companyName} />
            <div className="field">
              <label htmlFor="ats">Type de site</label>
              <select id="ats" className="select" name="ats" value={form.ats} onChange={update}>
                {Object.entries(ATS_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          <Field label="Identifiant" name="identifier" hint={ATS_HINTS[form.ats]} value={form.identifier}
                 onChange={update} error={errors.identifier} />
          <div><button className="btn btn-primary" type="submit">Ajouter le site</button></div>
        </form>
      )}

      <div className="table-wrap card">
        <table className="data-table cards-on-phone">
          <thead><tr><th scope="col">Entreprise</th><th scope="col">Type</th><th scope="col">Identifiant</th><th scope="col">Dernier import</th><th scope="col">Statut</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>
            {sites?.map((site) => (
              <tr key={site.id}>
                <td data-label="Entreprise">{site.companyName}</td>
                <td data-label="Type"><span className="chip">{ATS_NAMES[site.ats]}</span></td>
                <td data-label="Identifiant" className="identifier-cell">{site.identifier}</td>
                <td data-label="Dernier import">
                  {site.lastRunAt
                    ? <span>{formatDate(site.lastRunAt)}<br /><small className="muted">{site.lastAdded ?? 0} offre(s) ajoutée(s)</small></span>
                    : <span className="muted">Jamais</span>}
                </td>
                <td data-label="Statut"><span className={`chip ${site.active ? 'chip-brand' : ''}`}>{site.active ? 'Actif' : 'En pause'}</span></td>
                <td className="cell-actions">
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => run(site)} disabled={running !== null} aria-label={`Importer les offres de ${site.companyName}`}>
                      {running === site.id ? 'Import…' : 'Importer'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggle(site)} aria-label={`${site.active ? 'Mettre en pause' : 'Activer'} ${site.companyName}`}>{site.active ? 'Mettre en pause' : 'Activer'}</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(site)} aria-label={`Supprimer ${site.companyName}`}>Supprimer</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!sites && !error && <TableSkeleton />}
        {sites?.length === 0 && <p className="empty">Aucun site carrière. Ajoutez le premier avec le bouton en haut.</p>}
      </div>
    </div>
  )
}
