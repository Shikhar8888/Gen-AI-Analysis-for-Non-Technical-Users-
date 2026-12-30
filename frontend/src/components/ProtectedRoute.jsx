/**
 * ProtectedRoute — Wraps routes that require authentication
 */

import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

function ProtectedRoute({ children }) {
    const { user, loading } = useAuth()

    const { pathname, search } = useLocation()

    if (loading) {
        return (
            <div className="workspace-start" role="status">
                <div className="spinner" />
                <strong>Opening your Aether AI workspace…</strong>
                <p>After a quiet period the server can take about a minute to start.</p>
                <a href="/demo">Explore a sample report</a>
            </div>
        )
    }

    if (!user) {
        return <Navigate to="/login" replace state={{ returnTo: pathname + search }} />
    }

    return children
}

export default ProtectedRoute
