import React, { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { loginUser, registerUser, signInOptions } from '../api/auth'
import { useAuth } from '../hooks/useAuth'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import '../styles/account.css'
import api from '../api/axiosClient'
import {useReducedMotion} from './TrackMotion'

function GoogleButton({openSession,setError}){
    const target=React.useRef(null)
    React.useEffect(()=>{
        let active=true
        signInOptions().then(({data})=>{
            if(!active||!data.google)return
            function render(){
                if(!active)return
                window.google.accounts.id.initialize({client_id:data.google,callback:async({credential})=>{
                    if(!active)return
                    try{const result=await api.post('/connect/google',{credential});await openSession(result.data)}
                    catch(error){setError(errorMessage(error))}
                }})
                window.google.accounts.id.renderButton(target.current,{type:'standard',theme:'outline'})
            }
            if(window.google?.accounts?.id)render()
            else{
                const script=document.createElement('script')
                script.src='https://accounts.google.com/gsi/client'
                script.onload=render
                document.head.appendChild(script)
            }
        }).catch(()=>{})
        return ()=>{active=false}
    },[])
    return <div ref={target}/>
}

const sales = [
    ['Jan', 24], ['Feb', 28], ['Mar', 26], ['Apr', 34], ['May', 38], ['Jun', 42],
]

function WorkspacePreview() {
    const reduced = useReducedMotion()
    return (
        <aside className="workspace-preview" aria-label="Sample analysis">
            <div className="preview-heading">
                <span className="preview-caption">Sample analysis</span>
                <h2>How did sales change this year?</h2>
            </div>
            <figure className="sample-report">
                <figcaption>Monthly sales <span>January – June</span></figcaption>
                <p className="report-total">$42,000 <span>June sales</span></p>
                <div className="sales-trend" role="img" aria-label="Monthly sales in thousands: January 24, February 28, March 26, April 34, May 38, June 42.">
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={sales.map(([month, value]) => ({ month, value }))} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                            <defs>
                                <linearGradient id="sales-fill" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="#c6ef16" stopOpacity={0.34} />
                                    <stop offset="100%" stopColor="#c6ef16" stopOpacity={0.02} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid stroke="#383e40" vertical={false} strokeDasharray="3 5" />
                            <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: '#c5cbd0', fontSize: 11 }} />
                            <YAxis width={44} ticks={[0, 15, 30, 45]} domain={[0, 45]} tickFormatter={v => '$' + v + 'k'} tickLine={false} axisLine={false} tick={{ fill: '#c5cbd0', fontSize: 10 }} />
                            <Tooltip formatter={v => ['$' + (v * 1000).toLocaleString(), 'Sales']} contentStyle={{ color: '#1d1d1f' }} />
                            <Area dataKey="value" type="linear" stroke="#cef508" strokeWidth={3} fill="url(#sales-fill)" fillOpacity={1} dot={{ r: 3.5, fill: "white", strokeWidth: 2 }} isAnimationActive={!reduced} animationDuration={740} />
                        </AreaChart>
                    </ResponsiveContainer>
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
    const { state } = useLocation()
    const returnTo = state?.returnTo || '/dashboard'
    const [username, setUsername] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [visible, setVisible] = useState(false)
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [slow, setSlow] = useState(false)
    React.useEffect(() => {
        if (!busy) return
        const timer = setTimeout(() => setSlow(true), 4000)
        return () => clearTimeout(timer)
    }, [busy])

    if (user) return <Navigate to={returnTo} replace />

    async function submit(event) {
        event.preventDefault()
        if (busy) return
        setError('')
        setBusy(true)
        try {
            const result = registering
                ? await registerUser(username.trim(), email.trim(), password)
                : await loginUser(username.trim(), password)
            await openSession(result)
        } catch (err) {
            setError(errorMessage(err))
        } finally {
            setBusy(false)
            setSlow(false)
        }
    }

    const title = registering ? 'Create your account' : 'Welcome back'
    const action = registering ? 'Create account' : 'Sign in'
    return (
        <div className="account-shell">
            <section className="account-form-panel" aria-labelledby="account-title">
                <div className="account-form-inner">
                    <h1 id="account-title">{title}</h1>
                    <p className="account-intro">{registering ? 'Register with your Gmail address and a password for Aether.'
                            : 'Sign in to your Aether analysis workspace.'}</p>
                    <form className="account-form" onSubmit={submit}>
                        <label>{registering ? 'Username' : 'Email or username'}
                            <input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none"
                                spellCheck={false} minLength={registering ? 3 : 1} maxLength={registering ? 30 : 100}
                                pattern={registering ? '[a-zA-Z0-9_ ]{3,30}' : undefined}
                                title={registering ? '3–30 letters, numbers, spaces or underscores' : undefined}
                                placeholder={registering ? 'Choose a username' : 'Enter your email or username'} required />
                        </label>
                        {registering && <label>Gmail address
                            <input value={email} onChange={e => setEmail(e.target.value)} type="email"
                                autoComplete="email" maxLength={100} placeholder="your.name@gmail.com"
                                pattern="(?=[A-Za-z0-9.]{6,30}@)[A-Za-z0-9]+([.][A-Za-z0-9]+)*@[Gg][Mm][Aa][Ii][Ll][.][Cc][Oo][Mm]"
                                title="Use a Gmail address with 6–30 letters, numbers or single periods before @gmail.com." required />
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
                        {error && <p className="account-error" role="alert">{error}</p>}
                        {slow && <p role="status">Connecting to the workspace. This can take up to a minute after a quiet period. Keep this tab open.</p>}
                        <button className="account-submit" disabled={busy || loading}>
                            {busy ? 'Please wait…' : action} <span aria-hidden="true">→</span>
                        </button>
                    </form><GoogleButton openSession={openSession} setError={setError}/>
                    <p className="account-switch">
                        {registering ? 'Already have an account?' : 'New to Aether?'}{' '}
                        <Link state={state} to={registering ? '/login' : '/register'}>{registering ? 'Sign in' : 'Create an account'}</Link>
                    </p>
                </div>
            </section>
            <WorkspacePreview />
        </div>
    )
}
