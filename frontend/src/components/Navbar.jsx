/**
 * ============================================================
 * Sidebar Navigation — Aether Flow V2
 * ============================================================
 * Collapsible vertical sidebar with:
 *   - Icon + label nav items grouped by function
 *   - Collapse to icon-only (64px) mode
 *   - Active glow indicator
 *   - Theme toggle + notification bell + user section
 *   - Graceful mobile overlay
 * ============================================================
 */

import React, { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import NotificationBell from './NotificationBell'

const NAV_GROUPS = [
    {
        title: 'Overview',
        items: [
            { to: '/dashboard', label: 'Dashboard', path: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z' },
            { to: '/upload', label: 'Upload', path: 'M12 16V3m-5 5 5-5 5 5 M4 15v5h16v-5' },
            { to: '/cleaning', label: 'Cleaning', path: 'm4 19 10-10 3 3L7 22H4z M6 3v6 M3 6h6 M18 3v4 M16 5h4' },
        ]
    },
    {
        title: 'Analysis',
        items: [
            { to: '/query', label: 'Query', path: 'M20 4H4v13h4v4l5-4h7z M8 9h8m-8 4h5' },
            { to: '/multi-query', label: 'Join', path: 'M3 4h11v12H3z M14 8h7v12H10v-4' },
            { to: '/forecast', label: 'Forecast', path: 'M3 3v17h18 M6 15l5-6 4 3 6-8m-5 0h5v5' },
            { to: '/compare', label: 'Compare', path: 'M4 20V11h3v9z M10 20V4h3v16z M16 20V8h3v12z' },
            { to: '/what-if', label: 'What-If', path: 'M4 7h8m5 0h3 M4 17h3m5 0h8 M12 4h4v6h-4z M7 14h4v6H7z' },
        ]
    },
    {
        title: 'Monitor',
        items: [
            { to: '/alerts', label: 'Alerts', path: 'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20a2 2 0 0 0 4 0' },
            { to: '/history', label: 'History', path: 'M3 10a9 9 0 1 1 1 7 M3 4v6h6 M12 7v5l4 2' },
            { to: '/profile', label: 'Profile', path: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 21v-2a8 8 0 0 1 16 0v2z' },
        ]
    }
]

function Navbar() {
    const { user, logout } = useAuth()
    const location = useLocation()
    const [collapsed, setCollapsed] = useState(false)
    const [mobileOpen, setMobileOpen] = useState(false)

    // ── Theme Toggle ──────────────────────────────────────
    const [isDark, setIsDark] = useState(() => {
        const saved = localStorage.getItem('theme')
        return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
    })

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', isDark ? '' : 'light')
        localStorage.setItem('theme', isDark ? 'dark' : 'light')
    }, [isDark])

    // Close mobile menu on route change
    useEffect(() => {
        setMobileOpen(false)
    }, [location.pathname])

    const isActive = (path) => location.pathname === path

    // Non-authenticated: show minimal top bar
    if (!user) {
        return (
            <nav className="account-nav" aria-label="Account">
                <Link to="/login" className="aether-wordmark">
                    <span className="aether-mark" aria-hidden="true"><i /><i /><i /></span> Aether
                </Link>
                <span>Analysis workspace</span>
            </nav>
        )
    }

    return (
        <>
            {/* Mobile toggle */}
            <button className="sidebar-mobile-toggle" onClick={() => setMobileOpen(v => !v)} aria-label="Toggle menu" aria-expanded={mobileOpen} aria-controls="workspace-navigation">
                <span className={`hamburger-icon ${mobileOpen ? 'open' : ''}`}>
                    <span /><span /><span />
                </span>
            </button>

            {/* Mobile overlay */}
            {mobileOpen && <div className="sidebar-overlay" onClick={() => setMobileOpen(false)} />}

            {/* Sidebar */}
            <aside id="workspace-navigation" className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
                {/* Brand */}
                <div className="sidebar-brand">
                    <Link to="/dashboard" aria-label="Aether dashboard" style={{ textDecoration: 'none' }}>
                        <span className="aether-mark" aria-hidden="true"><i /><i /><i /></span>
                        {!collapsed && <span className="sidebar-brand-text">Aether</span>}
                    </Link>
                </div>

                {/* Collapse Toggle */}
                <button className="sidebar-collapse-btn" onClick={() => setCollapsed(c => !c)} title={collapsed ? 'Expand' : 'Collapse'}>
                    {collapsed ? '▸' : '◂'}
                </button>

                {/* Navigation Groups */}
                <nav className="sidebar-nav">
                    {NAV_GROUPS.map((group) => (
                        <div key={group.title} className="sidebar-group">
                            {!collapsed && <div className="sidebar-group-title">{group.title}</div>}
                            {group.items.map((item) => (
                                <Link
                                    key={item.to}
                                    to={item.to}
                                    aria-label={item.label}
                                    aria-current={isActive(item.to) ? 'page' : undefined}
                                    className={`sidebar-item ${isActive(item.to) ? 'active' : ''}`}
                                    title={collapsed ? item.label : undefined}
                                >
                                    <span className="sidebar-item-icon" aria-hidden="true">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                                            <path d={item.path} />
                                        </svg>
                                    </span>
                                    {!collapsed && <span className="sidebar-item-label">{item.label}</span>}
                                    {isActive(item.to) && <span className="sidebar-active-dot" />}
                                </Link>
                            ))}
                        </div>
                    ))}
                </nav>

                {/* Bottom Actions */}
                <div className="sidebar-footer">
                    <div className="sidebar-footer-actions">
                        <NotificationBell />
                        <button
                            className="sidebar-theme-btn"
                            onClick={() => setIsDark(d => !d)}
                            title={isDark ? 'Light mode' : 'Dark mode'}
                        >
                            {isDark ? '☀' : '🌙'}
                        </button>
                    </div>

                    {/* User */}
                    {!collapsed && (
                        <div className="sidebar-user">
                            <div className="sidebar-user-avatar">
                                {user.username?.[0]?.toUpperCase() || '?'}
                            </div>
                            <div className="sidebar-user-info">
                                <div className="sidebar-user-name">{user.username}</div>
                                <button className="sidebar-logout" onClick={logout}>Sign out</button>
                            </div>
                        </div>
                    )}
                    {collapsed && (
                        <button className="sidebar-theme-btn" onClick={logout} title="Sign out" style={{ color: 'var(--color-danger)', marginTop: '0.5rem' }}>
                            ⏻
                        </button>
                    )}
                </div>
            </aside>
        </>
    )
}

export default Navbar
