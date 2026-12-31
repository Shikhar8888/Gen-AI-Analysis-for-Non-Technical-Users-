import React, {useState} from 'react'

const tones = ['#7967ed','#20b6a3','#ee916e','#5293ef','#ca71ba','#c8983f','#4f72ae','#81ac69']

function ColumnTypes({distribution}) {
    const [selected,setSelected] = useState(null)
    const types = Object.entries(distribution).filter(([,n]) => n > 0)
    const total = types.reduce((sum,[,n]) => sum+n,0)
    const focus = types.findIndex(([name]) => name === selected)
    let offset = 0
    return <div className="column-types">
        <div className="type-ring" aria-hidden="true">
            <svg viewBox="0 0 110 110" fill="none" strokeWidth="14">
                <circle cx="55" cy="55" r="44" stroke="var(--report-rule)"/>
                {types.map(([name,count],i) => {
                    const start = offset
                    const size = 100*count/total
                    offset+=size
                    return <circle cx="55" cy="55" r="44" pathLength="100" key={name}
                        stroke={tones[i%tones.length]} strokeDasharray={`${size} 100`} strokeDashoffset={-start}
                        opacity={focus===-1 || i===focus ? 1 : .26} strokeWidth={focus===i ? 17 : 14}/>
                })}
            </svg>
            <strong>{focus < 0 ? total : types[focus][1]}</strong>
            <small>{focus < 0 ? 'Columns' : (types[focus][1]*100/total).toLocaleString(undefined,{maximumFractionDigits:1})+'%'}</small>
        </div>
        <div className="type-key">
            {types.map(([name,count],i)=><button key={name} type="button"
                style={{'--type-color':tones[i%tones.length]}} aria-pressed={name===selected}
                onClick={()=>setSelected(selected===name ? null : name)}>
                <span>{name}</span><b>{count}</b>
            </button>)}
        </div>
    </div>
}

export default function ProfileCharts({profile}) {
    const missing = (profile.missing_values || []).filter(item=>item.missing_count>0)
        .sort((a,b)=>b.missing_count-a.missing_count)
    const rows = profile.overview?.rows
    return <div className="grid-2 quality-pair">
        <section className="card">
            <h3>Missing values by column</h3>
            {missing.length ? <div className="quality-bars">
                {missing.map(({column,missing_count:count},index)=>
                    <div key={column}>
                        <span>{column}</span><b>{count.toLocaleString()}{rows ? ' of '+rows.toLocaleString() : ''}</b>
                        <div aria-hidden="true"><i style={{width:100*count/(rows || missing[0].missing_count)+'%','--n':Math.min(index,7)}}/></div>
                    </div>)}
            </div> : <p className="quality-clear">
                <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="16" cy="16" r="14"/><path d="m9 16 5 5 9-10" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                No missing values detected
            </p>}
        </section>
        <section className="card">
            <h3>Data type distribution</h3>
            <ColumnTypes key={JSON.stringify(profile.data_types?.distribution)} distribution={profile.data_types?.distribution || {}}/>
        </section>
    </div>
}
