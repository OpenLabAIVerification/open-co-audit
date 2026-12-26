import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/martian-mono/index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { keepFocus } from './focus.ts'
import './style.css'

const root = document.getElementById('root')!
keepFocus(root)
createRoot(root).render(<StrictMode><App /></StrictMode>)
