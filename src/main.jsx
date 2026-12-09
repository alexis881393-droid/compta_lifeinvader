import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initFx } from './lib/fx'
import { DialogHost } from './lib/dialog'

initFx()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <DialogHost />
  </StrictMode>,
)
