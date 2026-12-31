import WorkspaceHeader from '../components/WorkspaceHeader'
import React from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function AccountProfile() {
    const { user, logout } = useAuth()
    return <section className="personal-profile">
        <WorkspaceHeader section="Account" title="Your" accent="profile"/>
        <div className="card">
            <div className="profile-heading"><span className="avatar">{user.username[0].toUpperCase()}</span><h2>{user.username}</h2></div>
            <dl><dt>Username</dt><dd>{user.username}</dd><dt>Email address</dt><dd>{user.email}</dd></dl>
            <div className="profile-actions"><Link className="btn btn-primary" to="/dashboard">Open dashboard</Link>
                <button className="btn btn-secondary" onClick={logout}>Sign out</button></div>
        </div>
    </section>
}
