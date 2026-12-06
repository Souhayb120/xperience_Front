import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, Mic, MicOff, Volume2 } from 'lucide-react'
import { api } from '../api/client'

// Mock interview (voice): a strict recruiter (Gemini) asks 6 questions about the CV and this offer.
// The browser reads each question aloud (speechSynthesis) and writes down the answer (SpeechRecognition,
// Chrome/Edge); the text box always works too. The conversation lives here and is sent at each turn.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition

export default function Interview() {
  const { id } = useParams()
  const { state } = useLocation()
  const [job, setJob] = useState(null)
  const [turns, setTurns] = useState([])
  const [current, setCurrent] = useState(null)   // { question, number, total }
  const [answer, setAnswer] = useState('')
  const [review, setReview] = useState(null)
  const [phase, setPhase] = useState('intro')    // intro | loading | speaking | listening | idle | review
  const [error, setError] = useState('')
  const voice = useFrenchVoice()
  const answerRef = useRef('')
  const recognition = useRef(null)
  const session = useRef(0)   // changes when we stop: late callbacks of an old voice or mic are ignored

  useEffect(() => {
    api(`/jobs/${id}`).then(setJob).catch((e) => setError(e.status === 404 ? "Cette offre n'existe plus." : e.message))
  }, [id])
  useEffect(() => stopAll, [])   // leaving the page cuts the voice and the mic

  function updateAnswer(text) {
    answerRef.current = text
    setAnswer(text)
  }

  function stopAll() {
    session.current += 1
    window.speechSynthesis?.cancel()
    recognition.current?.abort()
    recognition.current = null
  }

  async function send(nextTurns, finish = false) {
    stopAll()
    setPhase('loading')
    setError('')
    try {
      const res = await api(`/me/interview/${id}`, { method: 'POST', body: { turns: nextTurns, finish } })
      setTurns(nextTurns)
      if (res.done) {
        setReview(res.review)
        setPhase('review')
        return
      }
      setCurrent(res)
      updateAnswer('')
      speak(res.question)
    } catch (e) {
      setError(e.message)
      setPhase(current ? 'idle' : 'intro')   // the typed answer stays: the candidate can send it again
    }
  }

  function speak(text) {
    const synth = window.speechSynthesis
    if (!synth) return listen()
    const id = ++session.current
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'fr-FR'
    if (voice) utterance.voice = voice
    utterance.onend = utterance.onerror = () => { if (session.current === id) listen() }
    setPhase('speaking')
    synth.speak(utterance)
  }

  function listen() {
    if (!Recognition) return setPhase('idle')
    const id = ++session.current
    const rec = new Recognition()
    rec.lang = 'fr-FR'
    rec.continuous = true
    rec.interimResults = true
    const before = answerRef.current ? answerRef.current.trimEnd() + ' ' : ''
    rec.onresult = (e) => {
      let text = ''
      for (const result of e.results) text += result[0].transcript
      updateAnswer(before + text.trimStart())
    }
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      session.current += 1   // no restart on a real error
      setPhase('idle')
      setError(e.error === 'not-allowed' ? 'Micro refusé : autorisez-le dans le navigateur, ou répondez par écrit.' : 'La dictée a échoué : répondez par écrit.')
    }
    // Chrome stops listening after a silence: start again while it is still the candidate's turn
    rec.onend = () => { if (session.current === id) listen() }
    recognition.current = rec
    setPhase('listening')
    rec.start()
  }

  function pauseMic() {
    stopAll()
    setPhase('idle')
  }

  const answerTurn = () => [...turns, { question: current.question, answer: answer.trim() }]
  const restart = () => { stopAll(); setTurns([]); setCurrent(null); setReview(null); updateAnswer(''); setPhase('intro') }
  const back = `/offres/${id}`

  return (
    <div className="wrap page interview">
      <Link to={back} state={state} className="back-link"><ArrowLeft size={16} aria-hidden="true" /> Retour à l'offre</Link>

      <section className="card interview-card" aria-labelledby="interview-title">
        <header>
          <h1 id="interview-title">Simulation d'entretien</h1>
          {job && <p className="muted">{job.title}{job.company ? ` · ${job.company}` : ''}</p>}
        </header>

        {error && <p className="alert alert-error" role="alert">{error} {error.includes('CV') && <Link to="/profil">Ajouter mon CV</Link>}</p>}

        {phase === 'intro' && (
          <div className="interview-intro">
            <p>Un recruteur exigeant vous pose 6 questions sur votre CV et cette offre, à l'oral. Il relance si une réponse est vague.
              À la fin, vous recevez une note et un conseil pour chaque réponse.</p>
            <p className="muted">Mettez des écouteurs, puis répondez à voix haute ou par écrit.
              {!Recognition && ' Votre navigateur ne gère pas la dictée : répondez par écrit (Chrome ou Edge la gèrent).'}</p>
            <p className="muted">Votre CV et vos réponses sont envoyés à Gemini (Google). Avec la dictée, votre navigateur peut aussi envoyer votre voix à son service de reconnaissance.</p>
            <button type="button" className="btn btn-primary" onClick={() => send([])}>Commencer l'entretien</button>
          </div>
        )}

        {current && phase !== 'intro' && phase !== 'review' && (
          <div className="interview-turn">
            <p className="muted">Question {current.number} sur {current.total}</p>
            <p className="interview-question" aria-live="polite">{phase === 'loading' ? 'Le recruteur réfléchit…' : current.question}</p>
            <p className="interview-status muted" aria-live="polite">
              {phase === 'speaking' && 'Le recruteur parle…'}
              {phase === 'listening' && 'À vous : parlez, puis cliquez sur « J\'ai terminé ».'}
              {phase === 'idle' && 'Micro coupé : écrivez ou reprenez le micro.'}
            </p>

            <label htmlFor="answer" className="visually-hidden">Votre réponse</label>
            <textarea id="answer" className="textarea" value={answer} placeholder="Votre réponse s'écrit ici pendant que vous parlez…"
                      onChange={(e) => updateAnswer(e.target.value)} onFocus={() => phase === 'listening' && pauseMic()}
                      disabled={phase === 'loading'} maxLength={3000} />

            <div className="interview-actions">
              <button type="button" className="btn btn-primary" disabled={phase === 'loading' || !answer.trim()}
                      onClick={() => send(answerTurn())}>J'ai terminé</button>
              {Recognition && (phase === 'listening'
                ? <button type="button" className="btn btn-ghost" onClick={pauseMic}><MicOff size={16} aria-hidden="true" /> Couper le micro</button>
                : <button type="button" className="btn btn-ghost" disabled={phase === 'loading'} onClick={listen}><Mic size={16} aria-hidden="true" /> Reprendre le micro</button>)}
              <button type="button" className="btn btn-ghost" disabled={phase === 'loading'} onClick={() => speak(current.question)}>
                <Volume2 size={16} aria-hidden="true" /> Réécouter
              </button>
              <button type="button" className="btn btn-ghost" disabled={phase === 'loading' || (turns.length === 0 && !answer.trim())}
                      onClick={() => send(answer.trim() ? answerTurn() : turns, true)}>Terminer l'entretien</button>
            </div>
          </div>
        )}

        {phase === 'review' && review && (
          <div className="interview-review" aria-live="polite">
            <p className="ats-verdict-title">{review.verdict} <span className="score-badge">{review.score} %</span></p>
            {review.summary && <p>{review.summary}</p>}
            {review.strengths.length > 0 && (
              <div><h2>Vos points forts</h2><ul className="ats-list">{review.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>
            )}
            {review.improvements.length > 0 && (
              <div><h2>À travailler avant le vrai entretien</h2><ol className="ats-actions">{review.improvements.map((s) => <li key={s}>{s}</li>)}</ol></div>
            )}
            <div>
              <h2>Question par question</h2>
              <ol className="interview-answers">
                {review.answers.map((a, i) => (
                  <li key={i}>
                    <p><strong>{a.question}</strong> <span className="chip">{a.score}/10</span></p>
                    <p className="muted">Votre réponse : {a.answer || '(aucune réponse)'}</p>
                    {a.feedback && <p>{a.feedback}</p>}
                  </li>
                ))}
              </ol>
            </div>
            <div className="interview-actions">
              <button type="button" className="btn btn-primary" onClick={restart}>Recommencer</button>
              <Link to={back} state={state} className="btn btn-ghost">Retour à l'offre</Link>
            </div>
            <p className="muted">Évaluation indicative par Gemini (Google), pas une garantie de recrutement.</p>
          </div>
        )}
      </section>
    </div>
  )
}

// the best French voice of the device: "Natural"/"Online" (Edge) sound human, then Google's, then any French one
function useFrenchVoice() {
  const [voice, setVoice] = useState(null)
  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const pick = () => {
      const french = synth.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('fr'))
      setVoice(french.find((v) => /natural|online/i.test(v.name)) ?? french.find((v) => /google/i.test(v.name)) ?? french[0] ?? null)
    }
    pick()
    synth.addEventListener('voiceschanged', pick)   // Chrome loads its voices later
    return () => synth.removeEventListener('voiceschanged', pick)
  }, [])
  return voice
}
