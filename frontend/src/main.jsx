import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles/variables.css'
import './styles/global.css'
import './styles/store.css'
import './styles/studio.css'
import './styles/edition.css'
import './styles/explorer.css'
import './styles/workspace.css'
import '@fontsource/barlow-condensed/latin-900-italic.css'
import '@fontsource-variable/space-grotesk'
import './styles/racing.css'
import './styles/raceMotion.css'
import './styles/palettes.css'
import './styles/galleryFinish.css'
import './styles/reportFinish.css'
import './styles/identity.css'

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
)
