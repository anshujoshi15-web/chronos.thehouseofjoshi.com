export default function Dial(){
  return <svg className="dial" viewBox="-260 -170 520 340" aria-hidden="true">
    <defs>
      <radialGradient id="aura"><stop stopColor="#315799" stopOpacity=".65"/><stop offset="1" stopColor="#152751" stopOpacity="0"/></radialGradient>
      <path id="star" d="M0-8Q1-1 6 0Q1 1 0 8Q-1 1-6 0Q-1-1 0-8" fill="currentColor"/>
    </defs>
    <circle r="170" fill="url(#aura)"/>
    {Array.from({length:145},(_,i)=><circle key={i} cx={Math.round(248*Math.sin(i*27))} cy={Math.round(157*Math.cos(i*13))} r={i%4===0?1:.55} fill="currentColor" opacity=".6"/>)}
    <g fill="none" stroke="currentColor" strokeWidth=".65">
      {[77,81,108,129,133,149].map(r=><circle key={r} r={r} opacity={r===149?.35:.85}/>)}
      {[-28,28].map(a=><ellipse key={a} rx="219" ry="86" transform={`rotate(${a})`} opacity=".55"/>)}
      {Array.from({length:120},(_,i)=><path key={i} transform={`rotate(${i*3})`} d={i%5?'M0-126v4':'M0-128v16'} strokeWidth={i%5?.8:1.6}/>)}
    </g>
    {['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'].map((n,i)=>
      <g key={n} transform={`rotate(${i*30})`}>
        <text y="-89" textAnchor="middle" fontFamily="Georgia,serif" fontSize="15" fill="currentColor">{n}</text>
        <use href="#star" y="-149"/>
      </g>)}
    {[[184,104],[-175,109],[201,-75],[-196,-92],[224,15],[-155,-35]].map(([x,y])=><use key={x} href="#star" x={x} y={y}/>)}
    <image href="/hoj-chronos.png" x="-69" y="-67" width="140" height="140"/>
  </svg>
}
