import React from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import WorkspaceGallery from '../components/WorkspaceGallery'

export default function StoreHome() {
    const { user, loading } = useAuth()
    if (user) return <Navigate to="/dashboard" replace />
    if (loading) return <p role="status">Opening workspace…</p>
    return <>
        <header className="edition-hero">
            <div className="hero-cross" aria-hidden="true">✳</div>
            <div className="edition-copy">
                <h1>Ask your<br />data.<br /><em>See the story.</em></h1>
                <p>Turn your spreadsheet into answers and charts with Gemini.</p>
                <div className="edition-actions">
                    <Link to="/upload">Upload a dataset <span aria-hidden="true">↗</span></Link>
                    <a href="#explore-title">Explore tools <span aria-hidden="true">↓</span></a>
                </div>
            </div>
            <div className="pie-pal" aria-hidden="true"><div className="pal-disk"><b /><i /><i /></div><div className="pal-foot left" /><div className="pal-foot right" /></div>
        </header>
        <WorkspaceGallery />
    </>
}
