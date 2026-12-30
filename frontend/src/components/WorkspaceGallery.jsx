import React from 'react'
import { Link } from 'react-router-dom'
import { NAV_GROUPS } from './workspaceTools'
import racing from '../assets/aether-racing.webp'
import driver from '../assets/aether-driver.webp'
import track from '../assets/aether-track.webp'

const features = [
    { to: '/upload', art: racing, label: 'Upload', title: 'Bring your data', action: 'Upload a file' },
    { to: '/query', art: driver, label: 'Query', title: 'Ask a question', action: 'Open Query' },
    { to: '/forecast', art: track, label: 'Forecast', title: 'Look ahead', action: 'Explore forecasts' },
]

export default function WorkspaceGallery() {
    return <section className="gallery-section" aria-labelledby="explore-title">
        <div className="eyebrow">Workspace</div>
        <h2 id="explore-title">Explore the tools<span>.</span></h2>
        <div className="feature-tiles">{features.map((feature,index) =>
            <Link to={feature.to} key={feature.to} className="feature-tile">
                <img src={feature.art} loading="lazy" alt="" />
                <span className="feature-kind"><i aria-hidden="true">0{index+1}</i>{feature.label}</span>
                <h3>{feature.title}</h3>
                <strong>{feature.action} <span aria-hidden="true">↗</span></strong>
            </Link>)}</div>
        <nav className="tool-categories" aria-label="Workspace shortcuts">
            {NAV_GROUPS.map(group => group.items.filter(item => item.to !== '/dashboard').map(item =>
                <Link key={item.to} to={item.to} data-group={group.title}>
                    <span className="category-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" aria-hidden="true"><path d={item.path} /></svg></span>
                    {item.label}
                </Link>))}
        </nav>
    </section>
}
