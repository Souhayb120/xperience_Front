import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, Mic, MicOff, Phone, PhoneOff } from 'lucide-react'
import { api } from '../api/client'

// Mock interview = a real voice call with a strict recruiter (Gemini Live). Our backend gives a one-use token
// (the recruiter's instructions with the CV and offer are locked in it); the browser then streams the mic to
// Google and plays the recruiter's voice. Google also sends subtitles of both sides: after the call they go
// back to our backend for the review.
const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token='
const OUTPUT_RATE = 24000   // Gemini Live speaks 16-bit PCM at 24 kHz
// Gemini streams its voice in real time (measured: 19-22 s turns, no hole, first word 0.6 s after the request),
// so the store before playing is the only margin against network jitter. It starts small (fast replies) and grows
// by BUFFER_STEP each time the voice runs dry mid-sentence, up to MAX_BUFFER, for the rest of the call:
// a shaky connection gives one gap, then a steady voice; a good one stays fast.
const START_BUFFER = 0.3
const BUFFER_STEP = 0.4
const MAX_BUFFER = 2
const MIC_TAIL_MS = 300   // the mic stays paused this long after the recruiter's last word (room echo)
const decoder = new TextDecoder()
// the recruiter ends with "L'entretien est terminé, merci." (backend END_SENTENCE): we hang up then
const END_WORDS = 'entretien est termine'
// collects the mic samples in ~40 ms chunks and sends them to the page
const MIC_WORKLET = `class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.chunks = []; this.size = 0 }
  process(inputs) {
    const samples = inputs[0][0]
    if (samples) {
      this.chunks.push(new Float32Array(samples)); this.size += samples.length
      if (this.size >= 2048) {
        const out = new Float32Array(this.size); let at = 0
        for (const c of this.chunks) { out.set(c, at); at += c.length }
        this.port.postMessage(out, [out.buffer]); this.chunks = []; this.size = 0
      }
    }
    return true
  }
}
registerProcessor('mic', Mic)`

export default function Interview() {
  const { id } = useParams()
  const { state } = useLocation()
  const [job, setJob] = useState(null)
  const [phase, setPhase] = useState('intro')   // intro | connecting | live | reviewing | failed | review
  const [lines, setLines] = useState([])        // subtitles: [{ who: 'ai' | 'me', text }]
  const [speaking, setSpeaking] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [review, setReview] = useState(null)
  const [error, setError] = useState('')
  const [muted, setMuted] = useState(false)
  const call = useRef(null)        // { ws, ctx, stream, sources, nextTime, ready, voiceMeter, micMeter } while the call is on
  const startId = useRef(0)        // changes when the candidate hangs up while the call is still connecting
  const linesRef = useRef([])
  const turnsRef = useRef([])

  useEffect(() => {
    api(`/jobs/${id}`).then(setJob).catch((e) => setError(e.status === 404 ? "Cette offre n'existe plus." : e.message))
  }, [id])
  useEffect(() => closeCall, [])   // leaving the page hangs up
  useEffect(() => {
    if (phase !== 'live') return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [phase])

  async function start() {
    const myStart = ++startId.current
    setError('')
    setPhase('connecting')
    setMuted(false)
    linesRef.current = []
    setLines([])
    setSeconds(0)
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch {
      setError("Micro refusé : autorisez-le dans le navigateur pour passer l'appel.")
      setPhase('intro')
      return
    }
    let session
    try {
      session = await api(`/me/interview/${id}/call`, { method: 'POST' })
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop())
      setError(e.message)
      setPhase('intro')
      return
    }

    const ctx = new AudioContext()
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([MIC_WORKLET], { type: 'text/javascript' })))
    if (startId.current !== myStart) {   // hung up while connecting
      stream.getTracks().forEach((t) => t.stop())
      void ctx.close()
      return
    }
    const mic = new AudioWorkletNode(ctx, 'mic')
    const silent = ctx.createGain()
    silent.gain.value = 0   // the mic node only runs when connected to the output: connect it, muted
    const micSource = ctx.createMediaStreamSource(stream)
    micSource.connect(mic)
    mic.connect(silent).connect(ctx.destination)
    // the two meters move the orb of the call screen: the recruiter's voice, and the candidate's mic
    const voiceMeter = ctx.createAnalyser()
    voiceMeter.connect(ctx.destination)
    const micMeter = ctx.createAnalyser()
    micSource.connect(micMeter)

    const ws = new WebSocket(LIVE_URL + encodeURIComponent(session.token))
    // pending: voice stored before playing; aiTurn: the recruiter is talking (from its first word to turnComplete)
    const c = { ws, ctx, stream, sources: new Set(), pending: [], started: false, aiTurn: false, quietUntil: 0,
                nextTime: 0, ready: false, voiceMeter, micMeter, buffer: START_BUFFER }
    call.current = c
    ws.binaryType = 'arraybuffer'   // read each message at once, in the order Google sent it (a Blob is read later)
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: session.model } }))
    ws.onmessage = (e) => onMessage(c, JSON.parse(typeof e.data === 'string' ? e.data : decoder.decode(e.data)))
    ws.onclose = () => {
      if (call.current !== c) return
      if (c.ready) return hangUp()   // closed by Google during the call (time limit, error): review what we have
      closeCall()
      setError("Impossible de joindre le recruteur. Réessayez dans un instant.")
      setPhase('intro')
    }
    mic.port.onmessage = (e) => {
      // half-duplex: no mic while the recruiter speaks, or its own voice (speakers) would reach Gemini as an answer
      const recruiterSpeaking = c.aiTurn || c.sources.size > 0 || c.pending.length > 0 || performance.now() < c.quietUntil
      if (c.ready && !recruiterSpeaking && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ realtimeInput: { audio: { data: toBase64(e.data), mimeType: `audio/pcm;rate=${ctx.sampleRate}` } } }))
      }
    }
  }

  function onMessage(c, message) {
    if (call.current !== c) return
    if (message.setupComplete) {
      c.ready = true
      setPhase('live')
      c.ws.send(JSON.stringify({ realtimeInput: { text: 'Bonjour.' } }))   // the recruiter speaks first
      return
    }
    const content = message.serverContent
    if (!content) return
    for (const part of content.modelTurn?.parts ?? []) {
      if (part.inlineData?.data) play(c, part.inlineData.data)
    }
    if (content.inputTranscription?.text) addLine('me', content.inputTranscription.text)
    if (content.outputTranscription?.text) addLine('ai', content.outputTranscription.text)
    if (content.interrupted) flush(c, true)   // never cut the recruiter mid-sentence: play what already came
    if (content.generationComplete || content.turnComplete) flush(c, true)   // the turn is all here: play what is stored
    if (content.turnComplete) {
      c.aiTurn = false
      c.started = false   // the next turn waits for its buffer again (c.buffer: grown if the voice ran dry)
      if (c.sources.size === 0) setSpeaking(false)
    }
    if (content.turnComplete && saidEnd()) {
      // let the last sentence finish, then hang up
      setTimeout(() => { if (call.current === c) hangUp() }, Math.max(0, c.nextTime - c.ctx.currentTime) * 1000 + 400)
    }
  }

  // a piece of the recruiter's voice: queued right after the previous one while the voice is flowing,
  // otherwise stored until there is enough to play without a gap
  function play(c, base64) {
    const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0))
    const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1)
    const buffer = c.ctx.createBuffer(1, pcm.length, OUTPUT_RATE)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768
    c.aiTurn = true
    setSpeaking(true)
    c.pending.push(buffer)
    flush(c, false)
  }

  // plays the stored voice when the voice is already flowing, when enough is stored, or when force (turn complete)
  function flush(c, force) {
    if (c.pending.length === 0) return
    const flowing = c.started && c.nextTime > c.ctx.currentTime
    const stored = c.pending.reduce((sum, b) => sum + b.duration, 0)
    if (!flowing && !force && stored < c.buffer) return
    if (c.started && !flowing && !force) {
      // the voice ran dry mid-sentence (network jitter): keep more in reserve from now on
      c.buffer = Math.min(MAX_BUFFER, c.buffer + BUFFER_STEP)
      console.debug(`[interview] voice ran dry, buffer now ${c.buffer} s`)
    }
    c.nextTime = Math.max(c.nextTime, c.ctx.currentTime + 0.05)
    for (const buffer of c.pending) {
      const source = c.ctx.createBufferSource()
      source.buffer = buffer
      source.connect(c.voiceMeter)
      source.start(c.nextTime)   // right after the previous piece: no gap
      c.nextTime += buffer.duration
      c.sources.add(source)
      source.onended = () => {
        c.sources.delete(source)
        if (c.sources.size === 0) {
          c.quietUntil = performance.now() + MIC_TAIL_MS
          if (!c.aiTurn) setSpeaking(false)
        }
      }
    }
    c.pending = []
    c.started = true
  }

  function addLine(who, text) {
    const all = linesRef.current
    const last = all.at(-1)
    linesRef.current = last?.who === who ? [...all.slice(0, -1), { who, text: last.text + text }] : [...all, { who, text }]
    setLines(linesRef.current)
  }

  function saidEnd() {
    const last = linesRef.current.findLast((l) => l.who === 'ai')
    return !!last && last.text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(END_WORDS)
  }

  function closeCall() {
    const c = call.current
    call.current = null
    if (!c) return
    c.ws.close()
    c.stream.getTracks().forEach((t) => t.stop())
    void c.ctx.close()
    setSpeaking(false)
  }

  function hangUp() {
    if (!call.current?.ready) {   // still connecting: just cancel
      startId.current += 1
      closeCall()
      setPhase('intro')
      return
    }
    closeCall()
    turnsRef.current = toTurns(linesRef.current)
    if (!turnsRef.current.some((t) => t.answer.trim())) {
      setError("Appel terminé sans réponse entendue : pas d'évaluation.")
      setPhase('intro')
      return
    }
    void sendReview()
  }

  function toggleMute() {
    call.current?.stream.getAudioTracks().forEach((t) => { t.enabled = muted })   // a muted track sends silence
    setMuted(!muted)
  }

  // 0..1: how loud the recruiter is (while it speaks) or the candidate's mic (otherwise)
  function level() {
    const c = call.current
    if (!c) return 0
    const meter = c.sources.size > 0 ? c.voiceMeter : c.micMeter
    const samples = new Float32Array(meter.fftSize)
    meter.getFloatTimeDomainData(samples)
    let sum = 0
    for (const v of samples) sum += v * v
    return Math.min(1, Math.sqrt(sum / samples.length) * 5)
  }

  async function sendReview() {
    setError('')
    setPhase('reviewing')
    try {
      setReview(await api(`/me/interview/${id}/review`, { method: 'POST', body: { turns: turnsRef.current } }))
      setPhase('review')
    } catch (e) {
      setError(e.message)
      setPhase('failed')
    }
  }

  const back = `/offres/${id}`
  const onCall = phase === 'connecting' || phase === 'live'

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
            <p>Un recruteur exigeant vous appelle et vous pose 6 questions sur votre CV et cette offre. Répondez à voix haute,
              comme au téléphone : il relance si une réponse est vague. Après l'appel, vous recevez une note et un conseil pour chaque réponse.</p>
            <p className="muted">Installez-vous au calme ; des écouteurs donnent un meilleur son. Le recruteur parle, puis c'est à vous : l'appel dure 10 minutes au plus.</p>
            <p className="muted">Votre CV et votre voix sont envoyés à Gemini (Google) pendant l'appel.</p>
            <button type="button" className="btn btn-primary" onClick={start}><Phone size={16} aria-hidden="true" /> Appeler le recruteur</button>
          </div>
        )}

        <CallScreen open={onCall} phase={phase} speaking={speaking} muted={muted} seconds={seconds}
                    caption={lines.at(-1)} job={job} level={level} onMute={toggleMute} onHangUp={hangUp} />

        {phase === 'reviewing' && <p className="interview-status" aria-live="polite">Le recruteur rédige son évaluation…</p>}
        {phase === 'failed' && <button type="button" className="btn btn-primary" onClick={sendReview}>Réessayer l'évaluation</button>}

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
              <button type="button" className="btn btn-primary" onClick={() => { setReview(null); setPhase('intro') }}>Rappeler</button>
              <Link to={back} state={state} className="btn btn-ghost">Retour à l'offre</Link>
            </div>
            <p className="muted">Évaluation indicative par Gemini (Google), pas une garantie de recrutement.</p>
          </div>
        )}
      </section>
    </div>
  )
}

// The call screen, like the voice mode of ChatGPT or Gemini: a modal (native <dialog>: focus kept inside, Escape
// = hang up) with an orb that follows the real voice level, the last subtitle, and the mute / hang up buttons.
function CallScreen({ open, phase, speaking, muted, seconds, caption, job, level, onMute, onHangUp }) {
  const dialog = useRef(null)
  const orb = useRef(null)
  const levelRef = useRef(level)
  levelRef.current = level

  useEffect(() => {
    const d = dialog.current
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  // the orb's size follows the voice, 60 times a second, without re-rendering React
  useEffect(() => {
    if (!open) return
    let frame
    let smooth = 0
    const tick = () => {
      smooth = smooth * 0.75 + levelRef.current() * 0.25
      orb.current?.style.setProperty('--level', smooth.toFixed(3))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [open])

  const state = phase === 'connecting' ? 'connecting' : speaking ? 'speaking' : muted ? 'muted' : 'listening'
  const status = { connecting: 'Connexion au recruteur…', speaking: 'Le recruteur parle', muted: 'Micro coupé', listening: 'À vous, parlez' }[state]
  const text = caption?.text.trim() ?? ''

  return (
    <dialog ref={dialog} className="call-modal" aria-labelledby="call-title" aria-describedby="call-status"
            onCancel={(e) => { e.preventDefault(); onHangUp() }}>
      <div className="call-screen">
        <header className="call-head">
          <h2 id="call-title">Entretien{job?.company ? ` · ${job.company}` : ''}</h2>
          <p>{job?.title}</p>
          <p className="call-timer">{phase === 'live' ? formatTime(seconds) : '·'}</p>
        </header>

        <div className="call-stage" aria-hidden="true">
          <div ref={orb} className={`call-orb is-${state}`} />
        </div>

        <p id="call-status" className="call-status" aria-live="polite">{status}</p>
        <p className="call-caption">
          {text && <><span>{caption.who === 'ai' ? 'Recruteur' : 'Vous'}</span> {text.length > 180 ? '…' + text.slice(-180) : text}</>}
        </p>

        <div className="call-controls">
          <button type="button" className="call-btn" onClick={onMute} aria-pressed={muted} disabled={phase !== 'live'}>
            <span className="call-btn-icon">{muted ? <MicOff size={24} aria-hidden="true" /> : <Mic size={24} aria-hidden="true" />}</span>
            {muted ? 'Réactiver' : 'Micro'}
          </button>
          <button type="button" className="call-btn call-btn-end" onClick={onHangUp} autoFocus>
            <span className="call-btn-icon"><PhoneOff size={24} aria-hidden="true" /></span>
            Raccrocher
          </button>
        </div>
      </div>
    </dialog>
  )
}

// subtitles -> question / answer pairs for the review; the unanswered end ("L'entretien est terminé") is dropped
function toTurns(lines) {
  const turns = []
  for (const line of lines) {
    if (line.who === 'ai') turns.push({ question: line.text.trim().slice(0, 2000), answer: '' })
    else if (turns.length > 0) turns.at(-1).answer = (turns.at(-1).answer + line.text).slice(0, 3000)
  }
  while (turns.length > 0 && !turns.at(-1).answer.trim()) turns.pop()
  return turns.slice(0, 20).map((t) => ({ ...t, answer: t.answer.trim() }))
}

// mic samples (-1..1) -> 16-bit PCM in base64, what Gemini Live reads
function toBase64(samples) {
  const pcm = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 0x7fff
  const bytes = new Uint8Array(pcm.buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

function formatTime(total) {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
