import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import sampleText from './sample'
import { analyseText } from './pipeline'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode><App result={analyseText(sampleText)} /></StrictMode>,
)
