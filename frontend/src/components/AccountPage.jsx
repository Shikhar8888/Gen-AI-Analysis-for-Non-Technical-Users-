import React, { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { loginUser, registerUser, signInOptions } from '../api/auth'
import { useAuth } from '../hooks/useAuth'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import api from '../api/axiosClient'
import {AetherMark} from './Identity'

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
    return (
        <aside className="workspace-preview" aria-label="Sample analysis">
            <h2>How did <em>sales change?</em></h2>
            <figure className="sample-report">
                <figcaption>Monthly sales <span>Sample data</span></figcaption>
                <p className="report-total">$42,000 <span>in June</span></p>
                <div className="sales-trend" role="img" aria-label="Monthly sales in thousands: January 24, February 28, March 26, April 34, May 38, June 42.">
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={sales.map(([month, value]) => ({ month, value }))} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                            <defs><linearGradient id="sales-mist" x2="0" y2="1">
                                <stop stopColor="#aca4ff" stopOpacity=".6"/><stop offset="1" stopColor="#b4aaff" stopOpacity="0"/>
                            </linearGradient></defs>
                            <CartesianGrid stroke="var(--color-border)" vertical={false} strokeDasharray="3 4" />
                            <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{fill:'var(--color-text-muted)',fontSize:12}} />
                            <YAxis width={44} ticks={[0, 15, 30, 45]} domain={[0, 45]} tickFormatter={v => '$' + v + 'k'} tickLine={false} axisLine={false} tick={{fill:'var(--color-text-muted)',fontSize:11}} />
                            <Tooltip isAnimationActive={false} formatter={v => ['$' + (v * 1000).toLocaleString('en-US'), 'Sales']}
                                contentStyle={{background:'var(--color-bg-card)',color:'var(--color-text-primary)',border:'1px solid var(--color-border)',borderRadius:6}} />
                            <Area dataKey="value" type="linear" stroke="#f6e5ff" strokeWidth={2.8} fill="url(#sales-mist)" fillOpacity={1} dot={{ r: 3.5, fill: '#7c6ade', strokeWidth: 2 }} isAnimationActive={false} />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
                <p className="sample-insight">Sales rose <strong>75%</strong> from January to June.</p>
            </figure>
            <Link to="/demo" className="sample-link">Explore a sample report <span aria-hidden="true">→</span></Link>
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

    const action = registering ? 'Create account' : 'Sign in'
    return (
        <div className="account-shell">
            <section className="account-form-panel" aria-labelledby="account-title">
                <div className="account-form-inner">
                    <AetherMark/>
                    <h1 id="account-title">{registering ? 'Create your Aether AI account' : 'Sign in to Aether AI'}</h1>
                    <p className="account-intro">{registering
                        ? 'Use your Gmail address to start analyzing your data.'
                        : 'Access your datasets, reports, and forecasts.'}</p>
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
                        <label htmlFor="account-password">Password</label>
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
                            {busy ? 'Please wait…' : action}
                        </button>
                    </form><GoogleButton openSession={openSession} setError={setError}/>
                    <p className="account-switch">
                        {registering ? 'Already have an account?' : 'New to Aether AI?'}{' '}
                        <Link state={state} to={registering ? '/login' : '/register'}>{registering ? 'Sign in' : 'Create an account'}</Link>
                    </p>
                </div>
            </section>
            <WorkspacePreview />
        </div>
    )
}
