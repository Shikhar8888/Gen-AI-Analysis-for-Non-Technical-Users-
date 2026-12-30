import React, { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import NotificationBell from './NotificationBell'
import PalettePicker from './PalettePicker'
import {Identity,platform} from './Identity'
import { NAV_GROUPS } from './workspaceTools'

const titles = {
    ...Object.fromEntries(NAV_GROUPS.flatMap(group=>group.items).map(item=>[item.to,item.label])),
    '/login':'Sign in','/register':'Create account','/account':'Profile','/snapshot':'Shared report',
    '/demo':'Sample report','/overview':'Instant report',
}

export default function Navbar() {
    const { user } = useAuth()
    const { pathname, search, state } = useLocation()
    const menu = useRef(null)
    const colors = useRef(null)
    const [isDark, setIsDark] = useState(() => {
        const saved = localStorage.getItem('theme')
        return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
    })

    useEffect(() => {
        document.documentElement.dataset.theme = isDark ? '' : 'light'
        localStorage.setItem('theme', isDark ? 'dark' : 'light')
    }, [isDark])

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'instant' })
    }, [pathname, search])

    useEffect(()=>{
        const name=titles[pathname] || pathname.slice(1).replaceAll('-',' ').replace(/\b\w/g,c=>c.toUpperCase())
            .replace(/\b(Ai|Csv|Pdf)\b/g,word=>word.toUpperCase())
        document.title=name ? name+' · '+platform : platform
    },[pathname])

    useEffect(() => {
        function dismiss(event) {
            for (const panel of [menu.current,colors.current]) {
                if (!panel?.open) continue
                if (event.type === 'keydown') {
                    if (event.key !== 'Escape') return
                    panel.querySelector('summary').focus()
                } else if (panel.contains(event.target)) continue
                panel.open = false
            }
        }
        function closeOnHistoryNavigation() {
            if (menu.current) menu.current.open = false
            if (colors.current) colors.current.open = false
        }
        window.addEventListener('popstate', closeOnHistoryNavigation)
        document.addEventListener('pointerdown', dismiss)
        document.addEventListener('keydown', dismiss)
        document.addEventListener('focusin', dismiss)
        return () => {
            window.removeEventListener('popstate', closeOnHistoryNavigation)
            document.removeEventListener('pointerdown', dismiss)
            document.removeEventListener('keydown', dismiss)
            document.removeEventListener('focusin', dismiss)
        }
    }, [])

    return <header className="store-bar">
        <nav className="store-nav" aria-label="Main navigation">
            <Link className="store-brand" to={user ? '/dashboard' : '/'} aria-label={platform+(user?' dashboard':' home')}>
                <Identity/>
            </Link>
            <NavLink className="nav-extra nav-first" to={user?'/dashboard':'/'}>{user?'Dashboard':'Overview'}</NavLink>
            <details ref={menu} className="store-tools">
                <summary>Tools <svg viewBox="0 0 12 8" width="11" height="8" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m1 1 5 5 5-5"/></svg></summary>
                <div className="tools-menu">
                    {NAV_GROUPS.map(group => <section key={group.title}>
                        <h2>{group.title}</h2>
                        {group.items.map(item => <NavLink key={item.to} to={item.to} onClick={() => { menu.current.open = false }}>{item.label}</NavLink>)}
                    </section>)}
                </div>
            </details>
            <NavLink className="nav-extra" to={user?'/query':'/demo'}>{user?'Query':'Sample report'}</NavLink>
            {user && <NavLink className="nav-extra" to="/forecast">Forecast</NavLink>}
            <div className="store-actions">
                <PalettePicker panel={colors}/>
                {user ? <>
                    <NotificationBell />
                    <button className="theme-control" onClick={() => setIsDark(value => !value)}
                        title={isDark ? 'Light mode' : 'Dark mode'} aria-label={isDark ? 'Light mode' : 'Dark mode'}>{isDark ? '☀' : '☾'}</button>
                    <NavLink className="profile-link" to="/account" aria-label={'Open profile for ' + user.username}>
                        <span className="avatar">{user.username[0].toUpperCase()}</span><span>Profile</span>
                    </NavLink>
                </> : <>
                    <Link state={state} to="/login" className="nav-login">Sign in</Link>
                    <Link state={state} to="/register" className="nav-register">Create account <span aria-hidden="true">↗</span></Link>
                </>}
            </div>
        </nav>
    </header>
}
