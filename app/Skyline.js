export default function Skyline() {
  return (
    <svg className="skyline" viewBox="0 -27 320 123" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="194" cy="42" r="19" fill="#ffd88a" stroke="none"/>
      <path d="M16 77Q47 55 81 72T147 69Q175 48 220 66L275 78" fill="#d8eee1" stroke="none"/>
      <path d="M12 82h296M28 88h48m8 0h13m23 0h90m38 0h43M43 93h18m100 0h21"/>
      <path d="M17 78q22-18 49-9m46 9q53-31 89-19M33 45h23m-18-5h9m110-8h16m-12-5h5M254 31q4-4 8 1 3-5 8-3m-122-16q4-2 7 2 3-4 6-3"/>
      <g fill="white">
        <path fill="#d93440" d="M64 82V27h6v55m51 0V9h7v73M29 67l137-7v4L29 70z"/>
        <path d="M31 66Q57 57 64 30m6 0Q95 94 121 12m7 0q7 38 43 48M64 35h6m-6 7h6m-6 8h6m-6 8h6m51-40h7m-7 8h7m-7 8h7m-7 8h7m-7 8h7"/>
      </g>
      <path d="M42 61v5m8-11v10m8-19v19m20-19v18m8-10v10m8-8v7m8-11v11m8-22v21m6-34v34m19-30v29m8-18v17m8-10v10m8-5v5" strokeWidth="1"/>
      <g fill="white">
        <path d="M158 82V62h10V49h11v15h9V44h9v13h6V36q6-19 12 0v32h6V54h10V40l8-25 8 25v29h7V51h16v31z"/>
        <path d="M212 82V67l12-9 12 9v15m0-15 12-9 12 9v15m0-15 12-9 12 9v15m-75-15 15-12 12 9 12-9 12 9 12-9 15 12"/>
        {[224,248,272].map(x=><path key={x} transform={`translate(${x} 0)`} d="M-6 82v-9h5v9m4-9h4v4H3zm-5-6h4m-6 0h-1"/>)}
        <path fill="#167459" d="M284 78l7-12h-4l7-11h-4l8-14 8 14h-4l7 11h-4l7 12z"/>
        <path d="M298 78v4"/>
        <path stroke="#ffcd60" strokeWidth="2" d="M293 56q4 4 10 3m-13 8q6 4 16 3"/>
        <path fill="#ffbc36" stroke="#bc7814" strokeWidth=".7" d="M298 32l1.5 4 4.5.2-3.5 2.8 1 4.5-3.5-2.5-3.5 2.5 1-4.5-3.5-2.8 4.5-.2z"/>
      </g>
      <path d="M173 54v6m19-11v4m17-17v22m30-25v21m-73 15h7m6 1h6m-19 5h7m6 1h6"/>
      <g data-holiday="hat" pointerEvents="none" transform="rotate(9 124 9)">
        <path fill="#d8293c" d="M112 7Q110-3 102-4Q123-27 137 6Z"/>
        <path fill="white" d="M110 4Q123 1 138 4Q142 9 138 12Q122 10 110 12Q106 9 110 4Z"/>
        <circle cx="101" cy="-4" r="5" fill="white"/>
      </g>
      <g stroke="none">
        {[[42,60],[52,51],[60,41],[77,45],[87,55],[98,56],[108,46],[116,29],[135,33],[144,46],[155,54],[166,59]].map(([x,y],i)=>
          <circle className="spark" key={x} cx={x} cy={y} r="2.45" fill={i%2 ? '#ffb42d' : '#de3040'}/>
        )}
        {[[84,-4],[156,24],[186,-9],[222,12],[309,22],[18,54]].map(([x,y])=>
          <path className="spark" key={x} transform={`translate(${x} ${y})`} fill="#e7a32d" d="M0-6Q.7-.7 5 0Q.7.7 0 6Q-.7.7-5 0Q-.7-.7 0-6"/>
        )}
      </g>
    </svg>
  )
}
