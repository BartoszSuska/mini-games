import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './games/common/common.css'
import App from './App.tsx'

// Animation test harness: `await cardTest.runSolitaire()` in the console (dev server only).
if (import.meta.env.DEV) {
  void import('./dev/cardTestHarness.ts')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
