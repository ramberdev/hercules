import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'
import { unlockAudio } from './lib/feedback'
import { StoreProvider } from './store'

document.addEventListener('pointerdown', unlockAudio)
document.addEventListener('keydown', unlockAudio)
// Просим браузер не вычищать данные при нехватке места.
void navigator.storage?.persist?.().catch(() => {})

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="mx-auto max-w-[480px] p-6 text-center">
        <h1 className="h2">Экран не открылся</h1>
        <p className="my-4 text-dim">Данные на месте, они хранятся в браузере. Перезагрузи приложение.</p>
        <button type="button" className="btn btn-main" onClick={() => location.reload()}>Перезагрузить</button>
      </main>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <StoreProvider>
        <App />
      </StoreProvider>
    </ErrorBoundary>
  </StrictMode>,
)
