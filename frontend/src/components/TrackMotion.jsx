import { useEffect, useRef, useState } from 'react'

// Only spend animation frames while the feature is in view.
export function usePlayback(container) {
    const [paused, setPaused] = useState(false)
    const [reduced, setReduced] = useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
    const [visible, setVisible] = useState(!document.hidden)

    useEffect(()=>{
        const preference = matchMedia('(prefers-reduced-motion: reduce)')
        const updateMotion = ()=>setReduced(preference.matches)
        let onScreen = true
        const updateVisibility = ()=>setVisible(onScreen && !document.hidden)
        const observer = new IntersectionObserver(([entry])=>{
            onScreen = entry.isIntersecting
            updateVisibility()
        })
        observer.observe(container.current)
        document.addEventListener('visibilitychange',updateVisibility)
        preference.addEventListener('change',updateMotion)
        return ()=>{
            observer.disconnect()
            document.removeEventListener('visibilitychange',updateVisibility)
            preference.removeEventListener('change',updateMotion)
        }
    },[container])
    return {paused,setPaused,reduced,playing:visible && !paused && !reduced}
}

// Light trails follow the perspective of the road. Each shot has its own
// vanishing point. Draw at most 32 small paths regardless of screen density.
export function TrackMotion({scene,playing}) {
    const canvas = useRef(null)
    useEffect(()=>{
        const surface = canvas.current
        const ctx = surface.getContext('2d')
        if (!ctx) return
        ctx.clearRect(0,0,surface.width,surface.height)
        if(!playing) return
        const container = surface.parentElement.parentElement
        let w,h,frame,last=0,elapsed=0,nextBurst=1.3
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
            if(time-last<15) return
            const dt=Math.min((time-last)/1000,.05)
            last=time
            elapsed+=dt
            const ease=1-Math.exp(-6*dt)
            if (Math.abs(targetX-x)+Math.abs(targetY-y)>.01) {
                x+=(targetX-x)*ease
                y+=(targetY-y)*ease
                surface.parentElement.style.setProperty('--drift',`translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`)
            }
            ctx.clearRect(0,0,w,h)

            // Brief showers from the trailing edge of the floor.
            if(scene===0 && elapsed>nextBurst) {
                nextBurst=elapsed+2.2+Math.random()*2.8
                for(let n=0;n<18;n++) particles.push({
                    x:w*.869, y:h*.852, vx:w*(.22+Math.random()*.58), vy:-h*(.08+Math.random()*.61),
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
                ctx.lineWidth=1.4
                ctx.beginPath()
                ctx.moveTo(p.x,p.y)
                ctx.lineTo(p.x-p.vx*.014,p.y-p.vy*.014)
                ctx.stroke()
            }

            if(scene===1){
                // A passing floodlight across the visor.
                const phase=(elapsed%4)/4
                if(phase>.55)return
                const cx=w*(.46+phase)
                const glow=ctx.createRadialGradient(cx,h*.46,0,cx,h*.46,h*.18)
                glow.addColorStop(0,'rgba(193,224,255,.17)')
                glow.addColorStop(1,'rgba(193,224,255,0)')
                ctx.fillStyle=glow
                ctx.fillRect(cx-h*.18,h*.28,h*.36,h*.36)
                return
            }
            for(let i=0;i<11;i++){
                const t=(elapsed*(.4+(i%5)*.17)+i*.618)%1
                const left=(scene===2?.62:.1)+t*.96
                const top=scene===2 ? 1.37-left*.62+i*.027 : (i<5 ? .95-(left-.4)*.1+i*.018 : .21-(left-.4)*.14+(i-4)*.023)
                const length=.035+(i%4)*.034
                const streak=ctx.createLinearGradient(w*(left-length),0,w*left,0)
                streak.addColorStop(0,'rgba(255,255,255,0)')
                streak.addColorStop(1,i%3?'rgba(234,242,247,.28)':'rgba(204,255,19,.62)')
                ctx.lineWidth=i%3?.8:1.5
                ctx.strokeStyle=streak
                ctx.beginPath()
                ctx.moveTo(w*(left-length),h*(top+length*(scene===2?.62:i<5?.1:.14)))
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
