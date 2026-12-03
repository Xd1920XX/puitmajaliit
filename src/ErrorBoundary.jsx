import { Component } from 'react'

// Catches render + lifecycle errors from the 3D viewer so a bad GLB
// doesn't take the whole app down. Keeps the sidebar usable while
// surfacing a retry button.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, info: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    this.setState({ info })
    // eslint-disable-next-line no-console
    console.error('ErrorBoundary caught:', error, info)
  }

  reset = () => {
    this.setState({ error: null, info: null })
  }

  render() {
    if (this.state.error) {
      const { error, info } = this.state
      const message = error?.message || String(error)
      const stack = error?.stack || ''
      const componentStack = info?.componentStack || ''
      return (
        <div className="viewer-error" role="alert">
          <h3>Vaate kuvamisel tekkis viga</h3>
          <p>Palun proovi uuesti või lae leht uuesti.</p>
          <button type="button" className="btn btn-primary" onClick={this.reset}>
            Proovi uuesti
          </button>
          <details className="viewer-error-details">
            <summary>Tehnilised detailid</summary>
            <p className="viewer-error-msg"><strong>{message}</strong></p>
            {stack && <pre className="viewer-error-stack">{stack}</pre>}
            {componentStack && (
              <pre className="viewer-error-stack">{componentStack}</pre>
            )}
            <p className="viewer-error-hint">
              Palun kopeeri see tekst ja saada kliendile tagasisideks.
            </p>
          </details>
        </div>
      )
    }
    return this.props.children
  }
}
