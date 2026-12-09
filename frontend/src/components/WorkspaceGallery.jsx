import React from 'react'
import { Link } from 'react-router-dom'
import { NAV_GROUPS } from './workspaceTools'

const features = [
    { to: '/upload', style: 'files', label: 'Upload', title: 'Bring your data.', action: 'Upload a file' },
    { to: '/query', style: 'query', label: 'Query', title: 'Ask in plain English.', action: 'Ask a question' },
    { to: '/forecast', style: 'forecast', label: 'Forecast', title: 'See what’s ahead.', action: 'Explore forecasts' },
]

function CardVisual({ kind }) {
    if (kind === 'files') return <div className="file-art" aria-hidden="true"><div className="sheet-back" /><div className="sheet-front"><b>CSV</b><div className="sheet-grid" /></div></div>
    if (kind === 'query') return <div className="bars-art" aria-hidden="true">{[32, 53, 43, 67, 58, 86, 100].map(height => <i key={height} style={{height: height + '%'}} />)}</div>
    return <svg className="forecast-art" viewBox="0 0 280 116" aria-hidden="true">
        <path d="M0 102 Q40 110 73 81 T132 66 L160 57 Q190 32 218 29 T280 2 L280 65 Q223 58 160 57 L132 66 Q90 77 73 81 T0 102" fill="#967bf5" opacity=".28"/>
        <path d="M0 102 Q40 110 73 81 T132 66 L160 57" fill="none" stroke="#8062d5" strokeWidth="5" />
        <path d="M160 57 Q210 30 280 16" fill="none" stroke="#8062d5" strokeWidth="4" strokeDasharray="6 6" /><circle cx="160" cy="57" r="6" fill="#513591" />
    </svg>
}

export default function WorkspaceGallery() {
    return <>
        <nav className="tool-categories" aria-label="Workspace shortcuts">
            {NAV_GROUPS.flatMap(group => group.items).filter(item => item.to !== '/dashboard').map(item =>
                <Link key={item.to} to={item.to}><span className="category-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" aria-hidden="true"><path d={item.path} /></svg></span>{item.label}</Link>)}
        </nav>
        <section className="gallery-section" aria-labelledby="explore-title">
            <h2 id="explore-title">Explore the tools.</h2>
            <div className="feature-tiles">{features.map(feature =>
                <Link to={feature.to} key={feature.to} className={'feature-tile tile-' + feature.style}>
                    <span>{feature.label}</span><h3>{feature.title}</h3><CardVisual kind={feature.style} />
                    <strong>{feature.action} <span aria-hidden="true">→</span></strong>
                </Link>)}</div>
        </section>
    </>
}
