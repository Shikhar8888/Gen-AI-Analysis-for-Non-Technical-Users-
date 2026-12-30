import React from 'react'
import { Link } from 'react-router-dom'
import { NAV_GROUPS } from './workspaceTools'

const features = [
    { to: '/upload', label: 'Upload', title: 'Import a spreadsheet', action: 'Upload a file' },
    { to: '/query', label: 'Query', title: 'Ask about your data', action: 'Open Query' },
    { to: '/forecast', label: 'Forecast', title: 'Project future values', action: 'Open Forecast' },
]

export default function WorkspaceGallery() {
    return <section className="gallery-section" aria-labelledby="explore-title">
        <h2 id="explore-title">Workspace tools</h2>
        <div className="feature-tiles">{features.map((feature,index) =>
            <Link to={feature.to} key={feature.to} className="feature-tile">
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
