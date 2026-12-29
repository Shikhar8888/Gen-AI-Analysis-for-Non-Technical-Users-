/**
 * Auth API — Login, Register, Refresh, and profile endpoints
 */

import axiosClient from './axiosClient'

// Start loading the sign-in options when a visitor arrives. Reuse that request
// on the login page, including if the API is still starting.
let optionsRequest
export function signInOptions() {
    if (!optionsRequest) {
        optionsRequest = axiosClient.get('/connect/options').catch(error => {
            optionsRequest = undefined
            throw error
        })
    }
    return optionsRequest
}

export async function loginUser(username, password) {
    const res = await axiosClient.post('/auth/login', { username, password })
    return res.data
}

export async function registerUser(username, email, password) {
    const res = await axiosClient.post('/auth/register', { username, email, password })
    return res.data
}

export async function getMe(token) {
    const res = await axiosClient.get('/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
    })
    return res.data
}


/**
 * Exchange a refresh token for a new access + refresh token pair.
 */
export async function refreshToken(refreshToken) {
    const res = await axiosClient.post('/auth/refresh', {
        refresh_token: refreshToken,
    })
    return res.data
}
