import React from 'react'

// Side elevation, facing right. Each hub rotates around its own axle.
const Wheel = ({x}) => (
    <g transform={`translate(${x} 148)`}>
        <circle r="71" fill="url(#slick)" stroke="#646a71" strokeWidth="1.5"/>
        <circle r="63" fill="none" stroke="var(--race)" strokeWidth="3"/>
        <circle r="49" fill="#080a0c" stroke="#4c545e" strokeWidth="2"/>
        <circle r="39" fill="url(#alloy)"/>
        <circle r="32" fill="#13171a"/>
        <g className="rotor">
            {Array.from({length:10},(_,i)=><path key={i} transform={`rotate(${36*i})`}
                fill="#363c43" stroke="#757e86" strokeWidth=".8" d="M-4-7 -1-42 6-43 3-7Z"/>)}
            <path d="M-45-32A55 55 0 0 1 3-55M45 32A55 55 0 0 1-3 55" stroke="#adb3b9" fill="none" strokeWidth="4"/>
        </g>
        <circle r="12" fill="#151919" stroke="#778188" strokeWidth="2"/>
        <circle r="6" fill="var(--race)"/>
    </g>
)

export default function FormulaCar() {
    return <svg className="formula" viewBox="0 0 1000 238" aria-hidden="true">
        <defs>
            <linearGradient id="carbon" x1="0" y1="0" x2=".1" y2="1">
                <stop stopColor="#7b8285"/><stop offset=".22" stopColor="#242a2d"/>
                <stop offset=".56" stopColor="#0f1114"/><stop offset=".89" stopColor="#030405"/><stop offset="1" stopColor="#4d5459"/>
            </linearGradient>
            <linearGradient id="paint" x1="0" y1="0" x2=".4" y2="1">
                <stop stopColor="var(--paint-highlight)"/><stop offset=".5" stopColor="var(--race)"/>
                <stop offset=".85" stopColor="var(--paint-body)"/><stop offset="1" stopColor="var(--paint-shade)"/>
            </linearGradient>
            <radialGradient id="slick" cx=".5" cy=".53" r=".56">
                <stop offset=".68" stopColor="#17191b"/><stop offset=".85" stopColor="#090a0c"/>
                <stop offset=".92" stopColor="#222528"/><stop offset="1" stopColor="#5a6065"/>
            </radialGradient>
            <linearGradient id="alloy" x1="0" y1="0" x2=".2" y2="1">
                <stop stopColor="#c1c6cc"/><stop offset=".5" stopColor="#44494e"/><stop offset="1" stopColor="#838992"/>
            </linearGradient>
        </defs>
        <ellipse cx="492" cy="218" rx="481" ry="10" fill="#010205" opacity=".84"/>
        <path d="M46 71 120 154 220 156 262 203 90 201 31 184 27 158 81 159 34 80Z" fill="url(#carbon)"/>
        <path d="M6 18 111 18 95 46 90 104 57 118 25 87Z" fill="url(#carbon)" stroke="#859092" strokeWidth="1.5"/>
        <path d="M5 17H113L108 25H6ZM25 80 95 47 94 57 28 88Z" fill="url(#paint)"/>
        <path d="M36 169H18" stroke="#ff4212" strokeWidth="7"/>
        <path d="M161 140 342 52 412 17 452 17 467 76 598 93 723 112 943 173 941 194 706 152 614 199 233 200Z"
            fill="url(#carbon)" stroke="#91999c" strokeWidth="1.5"/>
        <path d="M188 132 341 55 409 60 373 73 268 112Z" fill="url(#paint)"/>
        <path d="M389 39 413 13H449Q465 12 459 44L419 47Z" fill="url(#paint)"/>
        <path d="M436 18H453L457 39 434 37Z" fill="#121518"/>
        <path d="M451 27 495 64 542 75 555 103 480 107Z" fill="#020408"/>
        <path d="M474 82Q478 30 518 52L536 80 519 98H477Z" fill="url(#paint)" stroke="#111"/>
        <path d="M490 61 525 59 536 76 493 71Z" fill="#10151b"/>
        <path d="M488 62 527 61" stroke="#99dcf7" strokeWidth="2"/>
        <path d="M455 66Q512 47 560 58L579 95M539 95 559 58" fill="none" stroke="#0c1013" strokeWidth="10"/>
        <path d="M455 62Q512 43 561 54L579 91" fill="none" stroke="#90969c" strokeWidth="2"/>
        <path d="M551 92 608 87 731 111 944 172 945 185 715 129 584 112Z" fill="url(#paint)"/>
        <path d="M581 89 580 76 611 74" fill="none" stroke="#17191b" strokeWidth="5"/>
        <path d="M597 69H623L628 76H596Z" fill="#d1fb09"/>
        <path d="M228 192 265 165Q308 108 423 99L545 93Q584 93 598 112L652 175 603 205H184Z"
            fill="url(#carbon)" stroke="#626a6d" strokeWidth="1.6"/>
        <path d="M206 196 338 181Q443 170 473 101L559 97Q580 97 598 118L624 151 602 142 540 118Q468 197 318 199Z"
            fill="url(#paint)"/>
        <path d="M508 105 553 103 585 122 565 149 531 153Z" fill="#080a0e"/>
        <path d="M288 155 327 116 372 109 314 156Z" fill="var(--race)"/>
        <path d="M359 110 385 107 401 152H383L373 126 346 155 323 156Z" fill="#f7f9fa"/>
        <path d="M233 191 345 204 636 176 665 187 647 210 97 210 63 189Z" fill="url(#carbon)"/>
        <path d="M262 209 645 207 666 190" fill="none" stroke="var(--race)" strokeWidth="3"/>
        <path d="M666 139 806 151 646 176M711 140 824 155 728 182" fill="none" stroke="#14171b" strokeWidth="8"/>
        <path d="M872 205 880 158 924 162 983 182 993 211H860Z" fill="url(#carbon)" stroke="#868c90"/>
        <path d="M884 163 978 184 981 192 886 171ZM876 207H993V212H876Z" fill="url(#paint)"/>
        <Wheel x={171}/><Wheel x={802}/>
    </svg>
}
