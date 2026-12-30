/**
 * ============================================================
 * App.jsx — Root component with sidebar layout
 * ============================================================
 * Sidebar + main content layout with animated background.
 * ============================================================
 */

import React, { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { DashboardProvider } from './context/DashboardContext'
import ProtectedRoute from './components/ProtectedRoute'
import Navbar from './components/Navbar'
import {BrandOpening} from './components/Identity'
import ErrorBoundary from './components/ErrorBoundary'
import Explorer, {guides} from './components/Explorer'
import CommandMenu from './components/CommandMenu'
const Workspace = lazy(()=>import('./pages/Workspace'))
import StoreHome from './pages/StoreHome'
import Login from './pages/Login'
import Register from './pages/Register'
import ChatSidebar from './components/ChatSidebar'

const AccountProfile = lazy(() => import('./pages/AccountProfile'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Upload = lazy(() => import('./pages/Upload'))
const DataCleaning = lazy(() => import('./pages/DataCleaning'))
const Query = lazy(() => import('./pages/Query'))
const History = lazy(() => import('./pages/History'))
const DataProfile = lazy(() => import('./pages/DataProfile'))
const MultiQuery = lazy(() => import('./pages/MultiQuery'))
const Forecast = lazy(() => import('./pages/Forecast'))
const Compare = lazy(() => import('./pages/Compare'))
const Alerts = lazy(() => import('./pages/Alerts'))
const WhatIf = lazy(() => import('./pages/WhatIf'))

function App() {
    return (
        <AuthProvider>
            <BrandOpening/>
            <DashboardProvider>
                <BrowserRouter>
                    {/* Animated mesh background */}
                    <div className="mesh-bg" />

                    <div className="app-container">
                        <Navbar /><CommandMenu />
                        <main className="main-content">
                          <ErrorBoundary>
                            <div className="page-animate">
                            <Suspense fallback={<p role="status">Opening Aether AI…</p>}>
                            <Routes>
                                <Route path="/demo" element={<Explorer />} />
                                {Object.keys(guides).map(slug=><Route key={slug} path={'/'+slug} element={<Explorer key={slug} />} />)}
                                <Route path="/overview" element={<ProtectedRoute><Explorer /></ProtectedRoute>} />
                                <Route path="/workspace" element={<ProtectedRoute><Workspace /></ProtectedRoute>} />
                                <Route path="/snapshot" element={<Workspace shared />} />
                                <Route path="/" element={<StoreHome />} />
                                <Route path="/account" element={<ProtectedRoute><AccountProfile /></ProtectedRoute>} />
                                <Route path="/login" element={<Login />} />
                                <Route path="/register" element={<Register />} />

                                {/* Protected routes — require JWT */}
                                <Route path="/dashboard" element={
                                    <ProtectedRoute><Dashboard /></ProtectedRoute>
                                } />
                                <Route path="/upload" element={
                                    <ProtectedRoute><Upload /></ProtectedRoute>
                                } />
                                <Route path="/cleaning" element={
                                    <ProtectedRoute><DataCleaning /></ProtectedRoute>
                                } />
                                <Route path="/query" element={
                                    <ProtectedRoute><Query /></ProtectedRoute>
                                } />
                                <Route path="/history" element={
                                    <ProtectedRoute><History /></ProtectedRoute>
                                } />
                                <Route path="/profile" element={
                                    <ProtectedRoute><DataProfile /></ProtectedRoute>
                                } />
                                <Route path="/multi-query" element={
                                    <ProtectedRoute><MultiQuery /></ProtectedRoute>
                                } />
                                <Route path="/forecast" element={
                                    <ProtectedRoute><Forecast /></ProtectedRoute>
                                } />
                                <Route path="/compare" element={
                                    <ProtectedRoute><Compare /></ProtectedRoute>
                                } />
                                <Route path="/alerts" element={
                                    <ProtectedRoute><Alerts /></ProtectedRoute>
                                } />
                                <Route path="/what-if" element={
                                    <ProtectedRoute><WhatIf /></ProtectedRoute>
                                } />

                                {/* Default redirect */}
                                <Route path="*" element={<Navigate to="/dashboard" replace />} />
                            </Routes>
                            </Suspense>
                            </div>
                          </ErrorBoundary>
                        </main>
                        <ChatSidebar />
                    </div>
                </BrowserRouter>
            </DashboardProvider>
        </AuthProvider>
    )
}

export default App
