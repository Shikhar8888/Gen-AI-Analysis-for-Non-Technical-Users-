import React from 'react'
import {feature} from 'topojson-client'
import world from 'world-atlas/countries-110m.json'

const shapes=feature(world,world.objects.countries).features.map(country=>{
    const geo=country.geometry
    const rings=geo.type==='MultiPolygon'?geo.coordinates.flat():geo.coordinates
    return {name:country.properties.name,path:rings.map(ring=>'M'+ring.map(([lon,lat])=>(lon+180).toFixed(2)+','+(90-lat).toFixed(2)).join('L')+'Z').join(' ')}
})
const countryName=name=>({
    usa:'united states of america','united states':'united states of america',
    us:'united states of america',uk:'united kingdom'
}[name]||name)
export default function CountryMap({rows,x,y}){
    const values=new Map(rows.map(row=>[countryName(String(row[x]).trim().toLowerCase()),row[y]]))
    const min=Math.min(...values.values()),max=Math.max(...values.values())
    const matched=shapes.filter(s=>values.has(s.name.toLowerCase())).length
    return <div className="chart-container"><div className="plot-title"><h4>{y} by country</h4>
        <p>{matched} of {rows.length} names mapped. See the table for every result.</p></div>
        <svg className="plot-map" viewBox="0 0 360 180" width="100%" role="img" aria-label={y+' by country'}>
            {shapes.map(s=>{
                const number=values.get(s.name.toLowerCase())
                const t=max===min?1:(number-min)/(max-min)
                return <path key={s.name} d={s.path} stroke="var(--color-bg-card)" strokeWidth=".3" fillRule="evenodd"
                    fill={number==null?'var(--color-border)':'hsl(247, 75%, '+(80-t*45)+'%)'}>
                    <title>{s.name} · {number??'No match'}</title></path>
            })}
        </svg><small>Light {min} <span style={{display:'inline-block',width:72,height:8,borderRadius:5,background:'linear-gradient(90deg,hsl(247,75%,80%),hsl(247,75%,35%))'}}/> Dark {max} · Natural Earth via World Atlas</small>
    </div>
}
