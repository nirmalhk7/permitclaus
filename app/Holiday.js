const flakes = [
  [4, 9, 4], [15, 16, 7], [25, 6, 4], [35, 12, 6],
  [45, 4, 3], [56, 11, 7], [68, 6, 4], [79, 13, 5],
  [89, 7, 4], [96, 19, 8], [8, 28, 6], [19, 32, 4],
  [32, 26, 7], [50, 20, 4], [63, 29, 6], [76, 22, 4],
  [88, 33, 7], [3, 49, 5], [13, 60, 8], [23, 49, 3],
  [36, 57, 5], [62, 54, 4], [73, 62, 7], [92, 56, 4],
  [8, 79, 4], [28, 74, 6], [46, 85, 4], [68, 81, 6],
  [83, 76, 4], [96, 84, 7]
]

export function Snow() {
  return <div className="holiday-snow" data-holiday="snow" aria-hidden="true">
    {flakes.map(([x, y, size], index) => <span key={`${x}-${y}`} style={{
      left: `${x}%`, top: `${y}%`, width: size, height: size,
      animationDuration: `${3 + index % 4 * 0.55}s`
    }}/>)}
  </div>
}

export function Ornament({kind, className = ''}) {
  const deer = kind === 'reindeer'
  return <svg className={`holiday-ornament ${className}`} data-holiday={kind} aria-hidden="true"
    viewBox={deer ? '0 0 48 24' : '0 0 24 24'} fill="none" stroke="#12634e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'hat' && <>
      <path fill="#db263d" d="M3 9Q13-6 20 16H6Q7 9 3 9Z"/>
      <rect fill="white" x="4" y="15" width="18" height="5" rx="2"/>
      <circle fill="white" cx="4" cy="9" r="2.5"/>
    </>}
    {kind === 'mistletoe' && <>
      <path fill="#26805e" d="M12 12Q1 12 2 4Q10 4 12 12Q14 4 22 4Q23 12 12 12Z"/>
      <path d="M12 12V3"/>
      <g fill="#cd263c" stroke="none"><circle cx="9" cy="15" r="2.6"/><circle cx="15" cy="15" r="2.6"/><circle cx="12" cy="20" r="2.4"/></g>
    </>}
    {kind === 'candy-canes' && <g transform="rotate(26 12 12)">
      <path stroke="#ce263c" strokeWidth="5" d="M8 9a4 4 0 0 1 8 0v11"/>
      <path stroke="white" strokeWidth="2" strokeLinecap="butt" d="M10 4l1 4m6-3-4 3m5 2-4 2m4 3-4 2"/>
    </g>}
    {deer && [0,23].map(x => <g key={x} transform={`translate(${x} ${x ? 0 : 3})`}>
      <path d="M2 11l3 2 9-1 2-6 5 1m-5-1-4-3V1m4 5V1m-2 3-5-1M6 13l-4 6m6-6-1 5m6-6 6 4m-4-5 6 1"/>
      <path strokeWidth="4" d="M6 13l7-1"/>
      <circle cx="21" cy="7" r="1.6" stroke="none" fill="#d8293c"/>
    </g>)}
  </svg>
}

export function HolidayScene({children}) {
  return <div className={children ? 'holiday-scene' : 'holiday-trim'}>
    {children}
    <Ornament kind="mistletoe"/>
    <Ornament kind="candy-canes"/>
    <Ornament kind="reindeer"/>
  </div>
}
