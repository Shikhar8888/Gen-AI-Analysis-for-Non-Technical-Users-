import React, { createContext, useState, useEffect } from 'react'
import { getMe } from '../api/auth'

export const AuthContext = createContext(null)

function clearSession() {
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
}

async function verifiedProfile(token) {
    const profile = await getMe(token)
    if (!Number.isInteger(profile?.id) || typeof profile.username !== 'string' || !profile.username) {
        throw new Error('The sign-in service returned an unexpected response. Please try again.')
    }
    return profile
}

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [token, setToken] = useState(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        let active = true
        const stored = localStorage.getItem('token')
        if (!stored) {
            setLoading(false)
            return
        }
        verifiedProfile(stored).then(profile => {
            if (active) {
                setUser(profile)
                setToken(stored)
            }
        }).catch(error => {
            if (active && [401,403].includes(error.response?.status)) clearSession()
        }).finally(() => {
            if (active) setLoading(false)
        })
        return () => { active = false }
    }, [])

    const openSession = async (data) => {
        if (typeof data?.access_token !== 'string' || !data.access_token ||
            typeof data.refresh_token !== 'string' || !data.refresh_token) {
            throw new Error('The sign-in service returned an unexpected response. Please try again.')
        }
        const profile = await verifiedProfile(data.access_token)
        localStorage.setItem('token', data.access_token)
        localStorage.setItem('refresh_token', data.refresh_token)
        setToken(data.access_token)
        setUser(profile)
    }

    const logout = () => {
        clearSession()
        setToken(null)
        setUser(null)
    }

    return (
        <AuthContext.Provider value={{ user, token, loading, openSession, logout }}>
            {children}
        </AuthContext.Provider>
    )
}
