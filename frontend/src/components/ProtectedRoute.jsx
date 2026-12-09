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
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '4rem' }}>
                <div className="spinner" />
            </div>
        )
    }

    if (!user) {
        return <Navigate to="/login" replace state={{ returnTo: pathname + search }} />
    }

    return children
}

export default ProtectedRoute
