import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

const preference = matchMedia('(prefers-reduced-motion: reduce)')
function listen(callback) {
    preference.addEventListener('change',callback)
    return () => preference.removeEventListener('change',callback)
}
export function useReducedMotion() {
    return useSyncExternalStore(listen, () => preference.matches)
}

// Only spend animation frames while the feature is in view.
export function usePlayback(container, threshold = 0) {
    const [paused, setPaused] = useState(false)
    const reduced = useReducedMotion()
    const [visible, setVisible] = useState(false)

    useEffect(()=>{
        let onScreen = false
        const updateVisibility = ()=>setVisible(onScreen && !document.hidden)
        const observer = new IntersectionObserver(([entry])=>{
            onScreen = entry.isIntersecting && entry.intersectionRatio >= threshold
            updateVisibility()
        }, {threshold})
        observer.observe(container.current)
        document.addEventListener('visibilitychange',updateVisibility)
        return ()=>{
            observer.disconnect()
            document.removeEventListener('visibilitychange',updateVisibility)
        }
    },[container,threshold])
    return {paused,setPaused,reduced,visible,playing:visible && !paused && !reduced}
}

// Project light streaks outwards from the vanishing point of each shot.
export function TrackMotion({scene,playing,boost}) {
    const canvas = useRef(null)
    const throttle = useRef(false)
    useEffect(()=>{throttle.current=boost},[boost])
    useEffect(()=>{
        const surface = canvas.current
        const ctx = surface.getContext('2d')
        if (!ctx) return
        ctx.clearRect(0,0,surface.width,surface.height)
        if(!playing) return
        const container = surface.parentElement.parentElement
        let w,h,frame,last=0,nextBurst=1.3,velocity=0,distance=0
        let targetX=0,targetY=0,x=0,y=0
        const particles = []
        const resize = ()=>{
            const scale = Math.min(window.devicePixelRatio,1.5)
            w=surface.clientWidth
            h=surface.clientHeight
            surface.width=Math.round(w*scale)
            surface.height=Math.round(h*scale)
            ctx.setTransform(scale,0,0,scale,0,0)
            particles.length=0
        }
        const observer = new ResizeObserver(resize)
        observer.observe(surface)
        resize()
        const move = event=>{
            if(event.pointerType !== 'mouse') return
            const box = container.getBoundingClientRect()
            targetX=((event.clientX-box.left)/box.width-.5)*18
            targetY=((event.clientY-box.top)/box.height-.5)*12
        }
        const reset = ()=>{targetX=0;targetY=0}
        container.addEventListener('pointermove',move)
        container.addEventListener('pointerleave',reset)

        const draw = time=>{
            frame=requestAnimationFrame(draw)
            if(time-last<13) return
            const dt=Math.min((time-last)/1000,.05)
            last=time
            velocity+=((throttle.current?1:0)-velocity)*(1-Math.exp(-dt*6))
            distance+=dt*(1+velocity*2.8)
            const ease=1-Math.exp(-6*dt)
            if (Math.abs(targetX-x)+Math.abs(targetY-y)>.01) {
                x+=(targetX-x)*ease
                y+=(targetY-y)*ease
                surface.parentElement.style.setProperty('--drift',`translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`)
            }
            ctx.clearRect(0,0,w,h)

            // Brief showers from the trailing edge of the floor.
            if(scene===0 && distance>nextBurst) {
                nextBurst=distance+1.6+Math.random()*2
                for(let n=0;n<18;n++) particles.push({
                    x:w*.78, y:h*.84, vx:w*(.22+Math.random()*.58), vy:-h*(.08+Math.random()*.49),
                    life:.24+Math.random()*.42
                })
            }
            for(let n=particles.length-1;n>=0;n--){
                const p=particles[n]
                p.life-=dt
                if(p.life<0 || p.x>w) {particles.splice(n,1); continue}
                p.vy+=h*dt*1.25
                p.x+=p.vx*dt
                p.y+=p.vy*dt
                ctx.strokeStyle='rgba(255,190,97,'+Math.min(.94,p.life*3)+')'
                ctx.lineWidth=1.6
                ctx.beginPath()
                ctx.moveTo(p.x,p.y)
                ctx.lineTo(p.x-p.vx*.014,p.y-p.vy*.014)
                ctx.stroke()
            }

            if(velocity>.01){
                const originX=w*(scene===1?.78:.65), originY=h*.52
                for(let i=0;i<38;i++){
                    const theta=i*2.4
                    const phase=(distance*(.29+i%5*.038)+i*.618)%1
                    const r=.14+.84*phase*phase
                    const dx=w*Math.cos(theta),dy=h*Math.sin(theta)
                    ctx.globalAlpha=velocity*phase*.76
                    ctx.strokeStyle=i%4?'#ecf6ff':'#d8ff16'
                    ctx.lineWidth=.5+2*phase
                    ctx.beginPath()
                    ctx.moveTo(originX+dx*r*.66,originY+dy*r*.66)
                    ctx.lineTo(originX+dx*r,originY+dy*r)
                    ctx.stroke()
                }
                ctx.globalAlpha=1
            }
            if(scene===1){
                // A passing floodlight across the visor.
                const phase=(distance%3.4)/3.4
                if(phase>.55)return
                const cx=w*(.46+phase)
                const glow=ctx.createRadialGradient(cx,h*.46,0,cx,h*.46,h*.18)
                glow.addColorStop(0,'rgba(193,224,255,.32)')
                glow.addColorStop(1,'rgba(193,224,255,0)')
                ctx.fillStyle=glow
                ctx.fillRect(cx-h*.18,h*.28,h*.36,h*.36)
                return
            }
            for(let i=0;i<17;i++){
                const t=(distance*(.42+(i%5)*.17)+i*.618)%1
                const left=.12+t*1.06
                const slope=scene===2?.62:i<8?.1:.14
                const top=scene===2 ? (i<8?1.31:.49)-left*slope+(i%8)*.029 : (i<8 ? .90-(left-.4)*slope+i*.018 : .17-(left-.4)*slope+(i-8)*.022)
                const length=(.046+(i%4)*.045)*(1+.8*velocity)
                const streak=ctx.createLinearGradient(w*(left-length),0,w*left,0)
                streak.addColorStop(0,'rgba(255,255,255,0)')
                streak.addColorStop(1,i%3?'rgba(234,242,247,.5)':'rgba(204,255,19,.84)')
                ctx.lineWidth=i%3?1:1.8
                ctx.strokeStyle=streak
                ctx.beginPath()
                ctx.moveTo(w*(left-length),h*(top+length*slope))
                ctx.lineTo(w*left,h*top)
                ctx.stroke()
            }
        }
        frame=requestAnimationFrame(draw)
        return ()=>{
            cancelAnimationFrame(frame)
            observer.disconnect()
            container.removeEventListener('pointermove',move)
            container.removeEventListener('pointerleave',reset)
            surface.parentElement.style.removeProperty('--drift')
        }
    },[scene,playing])
    return <canvas ref={canvas}/>
}
