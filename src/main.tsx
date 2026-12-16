import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'
import { unlockAudio } from './lib/feedback'
import { connectCloud } from './lib/cloud-telegram'
import { connectTelegram, inTelegram } from './lib/telegram'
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
        <p className="my-4 text-dim">Данные на месте, они сохранены. Перезагрузи приложение.</p>
        <button type="button" className="btn btn-main" onClick={() => location.reload()}>Перезагрузить</button>
      </main>
    )
  }
}

const root = createRoot(document.getElementById('root')!)

/** Внутри Telegram сначала забираем записи из облака. Если связи нет, открываемся с тем, что есть на устройстве. */
const start = async () => {
  if (inTelegram) root.render(<p className="grid min-h-dvh place-items-center text-dim" role="status">Загружаю записи…</p>)
  const cloud = connectCloud(await connectTelegram())
  if (cloud) await Promise.race([cloud.sync(), new Promise((r) => setTimeout(r, 7000))])
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <StoreProvider cloud={cloud}>
          <App />
        </StoreProvider>
      </ErrorBoundary>
    </StrictMode>,
  )
}
void start()
