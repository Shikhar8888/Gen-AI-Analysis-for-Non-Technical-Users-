import React from 'react'

export const platform = 'Aether AI · Data Analytics Platform'

export function Identity() {
    return <span className="identity">
        <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="currentColor"/>
            <path d="M9 22v-5m7 5V10m7 12v-9" fill="none" stroke="var(--on-action)" strokeWidth="3.5" strokeLinecap="round"/>
        </svg>
        <span className="identity-type">
            <span className="identity-name">Aether AI</span>
            <span className="identity-description">Data Analytics Platform</span>
        </span>
    </span>
}
