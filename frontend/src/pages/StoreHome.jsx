import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import WorkspaceGallery from '../components/WorkspaceGallery'

export default function StoreHome() {
    const { user, loading } = useAuth()
    if (user) return <Navigate to="/dashboard" replace />
    if (loading) return <p role="status">Opening workspace…</p>
    return <>
        <header className="store-intro"><h1>Aether. <span>Explore your data.</span></h1>
            <p>Upload a dataset, ask a question, and turn the answer into a chart.</p></header>
        <WorkspaceGallery />
    </>
}
