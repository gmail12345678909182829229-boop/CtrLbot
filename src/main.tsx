import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/onest'
import './styles.css'
import App from './App'
import Crash from './components/Crash'
import './install'
import { startGlass } from './glass'
import { enableLongPress } from './touch'

enableLongPress()

createRoot(document.getElementById('root')!).render(<StrictMode><Crash><App /></Crash></StrictMode>)
startGlass()
