import React from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import WorkspaceGallery from '../components/WorkspaceGallery'

export default function StoreHome() {
    const { user, loading } = useAuth()
    if (user) return <Navigate to="/dashboard" replace />
    if (loading) return <p role="status">Opening workspace…</p>
    return <>
        <header className="studio-poster">
            <div className="poster-copy"><h1>Aether. <span>Explore your data.</span></h1>
                <p>Upload a dataset, ask a question, and see the numbers behind the answer.</p>
                <Link className="poster-link" to="/upload">Upload a dataset <span aria-hidden="true">↗</span></Link>
            </div>
            <div className="poster-art" aria-hidden="true">
                <div className="poster-orbit" /><div className="poster-plot">
                    <div className="plot-eyes"><i /><i /></div>
                    <div className="plot-bars"><i /><i /><i /><i /><i /></div>
                </div><div className="poster-spark">✳</div>
            </div>
        </header>
        <WorkspaceGallery />
    </>
}
