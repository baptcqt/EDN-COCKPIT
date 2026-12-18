import '@fontsource/opendyslexic/400.css';
import '@fontsource/opendyslexic/700.css';
import { StrictMode } from 'react'
import { MotionConfig } from 'framer-motion'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { initDesktopBridge } from './lib/desktopBridge'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </MotionConfig>
  </StrictMode>,
)

// Version bureau : animations CSS en pause quand la fenêtre est réduite ou masquée (pas sur simple perte de focus : double écran)
const syncHidden = () => document.documentElement.classList.toggle('app-hidden', document.hidden)
document.addEventListener('visibilitychange', syncHidden)
syncHidden()

initDesktopBridge()
