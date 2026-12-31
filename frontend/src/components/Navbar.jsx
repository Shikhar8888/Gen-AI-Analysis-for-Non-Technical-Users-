import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import NotificationBell from './NotificationBell'
import CommandMenu from './CommandMenu'
import {Identity,platform} from './Identity'
import { NAV_GROUPS } from './workspaceTools'

const titles = {
    ...Object.fromEntries(NAV_GROUPS.flatMap(group=>group.items).map(item=>[item.to,item.label])),
    '/login':'Sign in','/register':'Create account','/account':'Profile','/snapshot':'Shared report',
    '/demo':'Sample report','/overview':'Instant report',
}

export default function Navbar({chatSlot}) {
    const { user } = useAuth()
    const { pathname, search, state } = useLocation()
    const menu = useRef(null)
    const [isDark, setIsDark] = useState(() => {
        const saved = localStorage.getItem('theme')
        return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
    })

    useLayoutEffect(() => {
        document.documentElement.dataset.theme = isDark ? '' : 'light'
        const sky = pathname !== '/snapshot'
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content',sky ? '#101443' : isDark ? '#161732' : '#f8f8ff')
        localStorage.setItem('theme', isDark ? 'dark' : 'light')
    }, [isDark,pathname])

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
            const panel = menu.current
            if (!panel?.open) return
            if (event.type === 'keydown') {
                if (event.key !== 'Escape') return
                panel.querySelector('summary').focus()
            } else if (panel.contains(event.target)) return
            panel.open = false
        }
        function closeOnHistoryNavigation() {
            if (menu.current) menu.current.open = false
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
                        {group.items.map(item => <NavLink key={item.to} to={item.to} onClick={() => { menu.current.open = false }}>
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                <path d={item.path}/>
                            </svg>
                            {item.label}
                        </NavLink>)}
                    </section>)}
                </div>
            </details>
            <NavLink className="nav-extra" to={user?'/query':'/demo'}>{user?'Query':'Sample report'}</NavLink>
            {user && <NavLink className="nav-extra" to="/forecast">Forecast</NavLink>}
            <div className="store-actions">
                <CommandMenu/>
                {user ? <>
                    <div className="ask-slot" ref={chatSlot}/>
                    <NotificationBell />
                    <button className="theme-control" onClick={() => setIsDark(value => !value)}
                        title={isDark ? 'Light mode' : 'Dark mode'} aria-label={isDark ? 'Light mode' : 'Dark mode'}>
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            {isDark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></>
                                : <path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>}
                        </svg>
                    </button>
                    <NavLink className="profile-link" to="/account" aria-label={'Open profile for ' + user.username}>
                        <span className="avatar">{user.username[0].toUpperCase()}</span><span>Profile</span>
                    </NavLink>
                </> : <>
                    <Link state={state} to="/login" className="nav-login">Sign in</Link>
                    <Link state={state} to="/register" className="nav-register">
                        <span className="full-label">Create account</span><span className="compact-label">Register</span>
                    </Link>
                </>}
            </div>
        </nav>
    </header>
}
