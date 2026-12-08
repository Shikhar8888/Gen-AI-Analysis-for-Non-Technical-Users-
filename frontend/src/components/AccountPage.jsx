import React, { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { loginUser, registerUser, verifyEmail } from '../api/auth'
import { useAuth } from '../hooks/useAuth'
import '../styles/account.css'

const sales = [
    ['Jan', 24], ['Feb', 28], ['Mar', 26], ['Apr', 34], ['May', 38], ['Jun', 42],
]

function WorkspacePreview() {
    return (
        <aside className="workspace-preview" aria-label="Example analysis">
            <div className="preview-heading">
                <span className="preview-caption">Workspace preview</span>
                <h2>How did sales change this year?</h2>
            </div>
            <figure className="sample-report">
                <figcaption>Monthly sales <span>Sample data</span></figcaption>
                <p className="report-total">$42,000 <span>in June</span></p>
                <div className="sample-plot" role="img" aria-label="Monthly sales in thousands of dollars, January 24, February 28, March 26, April 34, May 38, June 42">
                    {sales.map(([month, amount]) => (
                        <div className="sample-column" key={month}>
                            <div className="bar-track"><i style={{ height: (amount / 46 * 100) + '%' }} /></div>
                            <span>{month}</span>
                        </div>
                    ))}
                </div>
                <p className="sample-insight">Sales grew <strong>75%</strong> from January to June.</p>
            </figure>
        </aside>
    )
}

function errorMessage(error) {
    const detail = error.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map(item => item.msg.replace(/^Value error, /, '')).join(' ')
    return error.isAxiosError ? 'We couldn’t reach the sign-in service. Please try again.' : error.message
}

export default function AccountPage({ registering = false }) {
    const { user, loading, openSession } = useAuth()
    const [username, setUsername] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [visible, setVisible] = useState(false)
    const [challenge, setChallenge] = useState(null)
    const [code, setCode] = useState('')
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [notice, setNotice] = useState('')

    if (user) return <Navigate to="/dashboard" replace />

    const requestCodeOrSignIn = () => registering
        ? registerUser(username.trim(), email.trim(), password)
        : loginUser(username.trim(), password)

    async function submit(event, resend = false) {
        event.preventDefault()
        if (busy) return
        setError('')
        setNotice('')
        setBusy(true)
        try {
            const result = challenge && !resend
                ? await verifyEmail(challenge.challenge_id, code)
                : await requestCodeOrSignIn()
            if (typeof result?.challenge_id === 'string' && typeof result?.email === 'string') {
                setCode('')
                setChallenge(result)
                if (resend) setNotice('A new code is on its way.')
            } else {
                await openSession(result)
            }
        } catch (err) {
            setError(errorMessage(err))
        } finally {
            setBusy(false)
        }
    }

    const title = challenge ? 'Check your inbox' : registering ? 'Create your account' : 'Welcome back'
    const action = challenge ? 'Verify and continue' : registering ? 'Send verification code' : 'Sign in'
    return (
        <div className="account-shell">
            <section className="account-form-panel" aria-labelledby="account-title">
                <div className="account-form-inner">
                    <h1 id="account-title">{title}</h1>
                    <p className="account-intro">{challenge
                        ? <>Enter the 8-digit code sent to <strong>{challenge.email}</strong>. It expires in 10 minutes.</>
                        : registering ? 'Use an email address you can open to verify your account.'
                            : 'Sign in to your Aether analysis workspace.'}</p>
                    <form className="account-form" onSubmit={submit}>
                        {challenge ? (
                            <label>Verification code
                                <input autoFocus key="code" value={code} onChange={e => setCode(e.target.value)} inputMode="numeric"
                                    autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} placeholder="00000000" required />
                            </label>
                        ) : <>
                            <label>{registering ? 'Username' : 'Email or username'}
                                <input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none"
                                    spellCheck={false} minLength={registering ? 3 : 1} maxLength={registering ? 30 : 100}
                                    pattern={registering ? '[a-zA-Z0-9_ ]{3,30}' : undefined}
                                    title={registering ? '3–30 letters, numbers, spaces or underscores' : undefined}
                                    placeholder={registering ? 'Choose a username' : 'Enter your email or username'} required />
                            </label>
                            {registering && <label>Email address
                                <input value={email} onChange={e => setEmail(e.target.value)} type="email"
                                    autoComplete="email" maxLength={100} placeholder="you@example.com" required />
                            </label>}
                            <label htmlFor="account-password">Aether password</label>
                            <div className="account-password">
                                <input id="account-password" type={visible ? 'text' : 'password'}
                                    value={password} onChange={e => setPassword(e.target.value)}
                                    autoComplete={registering ? 'new-password' : 'current-password'}
                                    minLength={registering ? 12 : 1} placeholder={registering ? 'At least 12 characters' : 'Enter your password'} required />
                                <button type="button" aria-label={visible ? 'Hide password' : 'Show password'}
                                    onClick={() => setVisible(v => !v)}>{visible ? 'Hide' : 'Show'}</button>
                            </div>
                        </>}
                        {error && <p className="account-error" role="alert">{error}</p>}
                        {notice && <p role="status">{notice}</p>}
                        <button className="account-submit" disabled={busy || loading}>
                            {busy ? 'Please wait…' : action} <span aria-hidden="true">→</span>
                        </button>
                    </form>
                    {challenge ? <div className="account-alternatives">
                        <button type="button" disabled={busy} onClick={e => submit(e, true)}>Send another code</button>
                        <button type="button" disabled={busy} onClick={() => { setChallenge(null); setCode(''); setError(''); setNotice('') }}>Back</button>
                    </div> : <p className="account-switch">
                        {registering ? 'Already have an account?' : 'New to Aether?'}{' '}
                        <Link to={registering ? '/login' : '/register'}>{registering ? 'Sign in' : 'Create an account'}</Link>
                    </p>}
                </div>
            </section>
            <WorkspacePreview />
        </div>
    )
}
