import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Home from './home/Home'

// The 3D studio loads on demand so the home page stays light.
const App = lazy(() => import('./App'))

// #workbench opens the studio; anything else shows the home page.
// The studio stays mounted after its first visit so unsaved edits survive a trip home.
const isStudio = () => window.location.hash.startsWith('#workbench')
function Root() {
  const [studio, setStudio] = useState(isStudio)
  const [visited, setVisited] = useState(isStudio)
  useEffect(() => {
    const sync = () => { const next = isStudio(); setStudio(next); if (next) setVisited(true); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  return <>
    {!studio && <Home />}
    {visited && <div style={studio ? undefined : { display: 'none' }}><Suspense fallback={<p style={{ padding: 24, font: '14px system-ui' }}>Loading the studio…</p>}><App /></Suspense></div>}
  </>
}
createRoot(document.getElementById('root')!).render(<Root />)
