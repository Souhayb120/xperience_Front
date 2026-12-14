import { Component } from 'react'

// shown instead of a blank screen when a page cannot load (its file, on a bad connection) or breaks.
// A class: React has no hook for this. Réessayer = a full reload, lazy() remembers a failed file.
export default class PageErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="wrap page">
        <div className="card offers-state" role="alert">
          <p>Cette page n'a pas pu s'afficher. Vérifiez votre connexion, puis réessayez.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Réessayer</button>
        </div>
      </div>
    )
  }
}
