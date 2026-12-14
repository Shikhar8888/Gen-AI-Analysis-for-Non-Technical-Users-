import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { getMyDatasets } from '../api/datasets'
import { askQuery } from '../api/queries'
import { sendChatMessage } from '../api/chat'

const ChartRenderer = lazy(() => import('./ChartRenderer'))

function ChatConversation({ dataset, onClose }) {
    const [messages, setMessages] = useState([])
    const [input, setInput] = useState('')
    const [loading, setLoading] = useState(false)
    const [sessionId] = useState(() => 'chat_' + crypto.randomUUID())
    const timeline = useRef(null)
    const latest = useRef(null)

    useEffect(() => {
        if (latest.current && timeline.current) timeline.current.scrollTop = latest.current.offsetTop
    }, [messages, loading])

    async function submit(event) {
        event.preventDefault()
        const question = input.trim()
        if (!question || loading) return
        setInput('')
        setMessages(previous => [...previous, { role: 'user', content: question }])
        setLoading(true)
        try {
            let answer
            if (dataset) {
                const response = await askQuery(dataset, question, 'auto', sessionId)
                answer = response.success
                    ? { content: response.insights?.summary || response.explanation, data: response.result.data, viz: response.visualization }
                    : { content: response.errors?.join(' ') || 'The calculation could not be completed.' }
            } else {
                const response = await sendChatMessage(question, sessionId)
                answer = { content: response.response }
            }
            setMessages(previous => [...previous, { role: 'assistant', ...answer }])
        } catch (error) {
            const detail = error.response?.data?.detail
            setMessages(previous => [...previous, { role: 'assistant', content: typeof detail === 'string' ? detail : 'Could not load the answer. Please try again.' }])
        } finally {
            setLoading(false)
        }
    }

    return <>
        <div className="chat-messages" role="log" aria-label="Conversation" ref={timeline}>
            {messages.length === 0 && <p className="chat-start">{dataset ? 'Ask a question about this file to see calculated values and charts here.' : 'Ask for help using Aether, or select a file above to analyze its data.'}</p>}
            {messages.map((msg, index) => <div key={index} ref={index === messages.length - 1 ? latest : undefined} className={'chat-msg ' + msg.role}>
                <div className={'chat-msg-bubble' + (msg.viz ? ' with-chart' : '')}>
                    <p>{msg.content}</p>
                    {msg.viz && <Suspense fallback={<p role="status">Drawing result…</p>}>
                        <ChartRenderer data={msg.data} visualization={msg.viz} compact />
                        {msg.data.length > 1 && !['metric', 'table'].includes(msg.viz.chart_type) &&
                            <details className="result-values">
                                <summary>{msg.viz.row_count > msg.data.length
                                    ? 'Preview ' + msg.data.length + ' of ' + msg.viz.row_count.toLocaleString() + ' rows'
                                    : 'View the calculated values'}</summary>
                                <ChartRenderer data={msg.data} visualization={{ chart_type: 'table' }} compact />
                            </details>}
                    </Suspense>}
                </div>
            </div>)}
            {loading && <p role="status">{dataset ? 'Calculating…' : 'Thinking…'}</p>}
        </div>
        {dataset && <Link className="chat-workbench" to={'/query?dataset=' + encodeURIComponent(dataset)} onClick={onClose}>Open full query workspace ↗</Link>}
        <form className="chat-input-area" onSubmit={submit}>
            <input className="chat-input" aria-label="Chat question" placeholder={dataset ? 'Ask about this file…' : 'Ask for help…'} value={input} onChange={e => setInput(e.target.value)} disabled={loading} />
            <button className="chat-send-btn" type="submit" aria-label="Send question" disabled={loading || !input.trim()}>↑</button>
        </form>
    </>
}

function WorkspaceChat() {
    const [open, setOpen] = useState(false)
    const [datasets, setDatasets] = useState([])
    const [selection, setSelection] = useState(null)
    const [loadError, setLoadError] = useState(false)
    const [ready, setReady] = useState(false)
    const { search } = useLocation()
    const current = new URLSearchParams(search).get('dataset')
    useEffect(() => {
        if (!open) return
        let active = true
        setReady(false)
        setLoadError(false)
        getMyDatasets().then(rows => {
            if (active) setDatasets(rows.filter(row => row.in_memory))
        }).catch(() => { if (active) setLoadError(true) }).finally(() => { if (active) setReady(true) })
        return () => { active = false }
    }, [open, current])
    const preferred = selection?.page === current ? selection.dataset : current
    const dataset = preferred === '' ? '' : datasets.find(row => row.dataset_id === preferred)?.dataset_id || datasets[0]?.dataset_id || ''
    return <>
        <button id="chat-bubble" className="chat-bubble" title="AI Chat Assistant" aria-label={open ? 'Close data chat' : 'Open data chat'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '×' : 'Ask ↗'}</button>
        <section className="chat-panel" aria-label="Data chat" hidden={!open}>
            <header className="chat-header"><strong>Data chat</strong><button className="btn-icon" aria-label="Close chat panel" onClick={() => setOpen(false)}>×</button></header>
            <label className="chat-source">Data source<select className="input-field" value={dataset} onChange={e => setSelection({page: current, dataset: e.target.value})}>
                <option value="">Workspace help</option>
                {datasets.map(row => <option key={row.dataset_id} value={row.dataset_id}>{row.filename}</option>)}
            </select></label>
            {loadError && <p role="alert">Your file list could not load. Reopen chat to retry.</p>}
            {ready || datasets.length > 0 ? <ChatConversation key={dataset} dataset={dataset} onClose={() => setOpen(false)} /> : <p role="status">Loading files…</p>}
        </section>
    </>
}

export default function ChatSidebar() {
    const { user } = useAuth()
    return user ? <WorkspaceChat key={user.id ?? user.username} /> : null
}
