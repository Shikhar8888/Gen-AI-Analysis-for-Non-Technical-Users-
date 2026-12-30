import api from '../api/axiosClient'

import React, { createContext, useState, useEffect, useCallback } from 'react'
import { useAuth } from '../hooks/useAuth'

export const DashboardContext = createContext(null)

/** Default grid position for a newly added panel */
const defaultLayoutItem = (id, index) => ({
    i: id,
    x: (index % 2) * 6,   // 2 columns in a 12-col grid
    y: Math.floor(index / 2) * 7,
    w: 6,
    h: 7,
    minW: 3,
    minH: 4,
})

export function DashboardProvider({ children }) {
    const { user } = useAuth()
    if (!user) return children
    return <UserDashboard key={user.id} userId={user.id}>{children}</UserDashboard>
}

function UserDashboard({ children, userId }) {
    const panelsKey = `dashboard_panels:${userId}`
    const layoutsKey = `dashboard_layouts:${userId}`
    const [panels, setPanels] = useState(() => {
        // Load from localStorage on mount
        try {
            const stored = localStorage.getItem(panelsKey)
            return stored ? JSON.parse(stored) : []
        } catch {
            return []
        }
    })

    const [layouts, setLayouts] = useState(() => {
        try {
            const stored = localStorage.getItem(layoutsKey)
            return stored ? JSON.parse(stored) : {}
        } catch {
            return {}
        }
    })

    const [sync,setSync]=useState('Opening cloud dashboard…')
    const [ready,setReady]=useState(false)
    const [saving,setSaving]=useState(false)
    const revision=React.useRef(0)
    const last=React.useRef('')
    const conflict=React.useRef(false)
    useEffect(()=>{
        let active=true
        api.get('/studio/board').then(({data})=>{
            if(!active)return
            revision.current=data.revision
            if(data.revision){
                last.current=JSON.stringify({panels:data.panels,layouts:data.layouts})
                setPanels(current=>[...current.filter(p=>p.addedAt>started.current && !data.panels.some(q=>q.id===p.id)),...data.panels])
                setLayouts(data.layouts)
            }else last.current=JSON.stringify({panels:[],layouts:{}})
            setSync('Cloud synced')
            setReady(true)
        }).catch(()=>{if(active)setSync('Offline · browser only')})
        return ()=>{active=false}
    },[])
    const started=React.useRef(new Date().toISOString())
    useEffect(()=>{
        try{
            localStorage.setItem(panelsKey,JSON.stringify(panels))
            localStorage.setItem(layoutsKey,JSON.stringify(layouts))
        }catch{setSync('Browser storage full')}
        if(!ready||saving||conflict.current)return
        const payload=JSON.stringify({panels,layouts})
        if(payload===last.current)return
        const timer=setTimeout(()=>{
            setSaving(true)
            setSync('Saving…')
            last.current=payload
            api.put('/studio/board',{revision:revision.current,panels,layouts}).then(({data})=>{
                revision.current=data.revision
                setSync('Cloud synced')
            }).catch(err=>{
                conflict.current=err.response?.status===409
                setSync(conflict.current?'Edited elsewhere · reload before editing':'Save failed · browser only')
            }).finally(()=>setSaving(false))
        },350)
        return ()=>clearTimeout(timer)
    },[panels,layouts,ready,saving])

    /**
     * Build the react-grid-layout array from panels + saved layouts.
     * Ensures every panel has a layout entry.
     */
    const getGridLayout = useCallback(() => {
        const savedLg = layouts.lg || []
        return panels.map((panel, index) => {
            const existing = savedLg.find((l) => l.i === panel.id)
            return existing || defaultLayoutItem(panel.id, index)
        })
    }, [panels, layouts])

    /**
     * Called by react-grid-layout whenever the user drags or resizes.
     */
    const onLayoutChange = useCallback((currentLayout, allLayouts) => {
        setLayouts(allLayouts)
    }, [])

    /**
     * Add a query result to the dashboard.
     * @param {object} panel - { query, data, visualization, insights, generatedCode }
     */
    const addPanel = (panel) => {
        const newPanel = {
            id: crypto.randomUUID(),
            ...panel,
            addedAt: new Date().toISOString(),
        }
        setPanels((prev) => [newPanel, ...prev])
    }

    /**
     * Remove a panel by ID.
     */
    const removePanel = (panelId) => {
        setPanels((prev) => prev.filter((p) => p.id !== panelId))
        // Also remove from saved layouts
        setLayouts((prev) => {
            const cleaned = {}
            for (const [bp, items] of Object.entries(prev)) {
                cleaned[bp] = items.filter((l) => l.i !== panelId)
            }
            return cleaned
        })
    }

    /**
     * Clear all panels from the dashboard.
     */
    const clearPanels = () => {
        setPanels([])
        setLayouts({})
    }

    return (
        <DashboardContext.Provider value={{
            panels, sync,
            renamePanel: (id,title)=>setPanels(prev=>prev.map(p=>p.id===id?{...p,title}:p)),
            addPanel,
            removePanel,
            clearPanels,
            layouts,
            getGridLayout,
            onLayoutChange,
        }}>
            {children}
        </DashboardContext.Provider>
    )
}
