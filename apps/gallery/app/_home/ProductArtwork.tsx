export function ProductChart({ kind = 'line' }: { kind?: 'line' | 'bars' | 'ring' }) {
  return (
    <svg className={`home-product-chart home-product-chart-${kind}`} viewBox="0 0 320 160" fill="none" aria-hidden="true" focusable="false">
      {kind === 'ring' ? (
        <g transform="rotate(-90 160 80)" strokeWidth="20">
          <circle cx="160" cy="80" r="52" stroke="#252a2d" />
          <circle cx="160" cy="80" r="52" stroke="#b7c5ff" strokeDasharray="154 327" />
          <circle cx="160" cy="80" r="52" stroke="#82d6bb" strokeDasharray="92 327" strokeDashoffset="-164" />
        </g>
      ) : (
        <>
          <path d="M16 32h288M16 72h288M16 112h288M16 148h288" stroke="#c6ccd1" strokeOpacity=".1" />
          {kind === 'line' ? (
            <>
              <path d="M16 130C42 130 50 88 82 96S125 126 150 87 181 98 211 62 260 78 304 20V148H16Z" fill="#82d6bb" fillOpacity=".1" />
              <path d="M16 137C65 140 67 110 100 117S150 120 180 101 240 115 304 67" stroke="#5c656c" strokeWidth="2" />
              <path className="home-demo-curve" d="M16 130C42 130 50 88 82 96S125 126 150 87 181 98 211 62 260 78 304 20" stroke="#82d6bb" strokeWidth="2.5" strokeLinecap="round" />
              <g fill="#d6f7ec"><circle cx="82" cy="96" r="3" /><circle cx="211" cy="62" r="3" /><circle cx="304" cy="20" r="4" /></g>
            </>
          ) : (
            <g className="home-demo-bars" fill="#b7c5ff">
              {[68, 100, 51, 119, 84, 137, 105, 153].map((height, index) => (
                <g key={index}><rect x={22 + index * 36} y={154 - height * .8} width="20" height={height * .8 - 6} rx="3" fillOpacity={index % 2 ? '.88' : '.48'} /><path d={`M${22 + index * 36} ${154 - height * .8}h20`} stroke="#e2e8ff" strokeWidth="2" /></g>
              ))}
            </g>
          )}
        </>
      )}
    </svg>
  );
}

export function CoreCircuit() {
  return (
    <svg className="home-core-circuit" viewBox="0 0 1200 300" fill="none" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="home-core-wire"><stop stopColor="#82d6bb" stopOpacity=".24" /><stop offset=".5" stopColor="#b5cdc5" /><stop offset="1" stopColor="#b7c5ff" stopOpacity=".24" /></linearGradient>
      </defs>
      <g stroke="url(#home-core-wire)">
        <path d="M200 140h800" />
        <path d="M220 102h152l36-36h160m64 0h160l36 36h152M220 178h152l36 36h160m64 0h160l36-36h152" opacity=".28" />
        <path d="M300 140v-28h38m524 0h38v28M455 66V36h26m238 0h26v30M460 214v38h32m216 0h32v-38" opacity=".26" />
      </g>
      <g fill="#a9bbb5">{[240, 380, 480, 720, 820, 960].map(x => <circle key={x} cx={x} cy="140" r="3" />)}</g>
      <path className="home-circuit-pulse home-circuit-pulse-left" d="M465 140h55" stroke="#c8f7e8" strokeWidth="3" />
      <path className="home-circuit-pulse home-circuit-pulse-right" d="M680 140h55" stroke="#dce3ff" strokeWidth="3" />
      <path className="home-circuit-flow home-circuit-flow-left" d="M465 140h55" stroke="#c8f7e8" strokeWidth="3" />
      <path className="home-circuit-flow" d="M680 140h55" stroke="#dce3ff" strokeWidth="3" />
      <g stroke="#555e66" opacity=".45"><path d="M30 56V30h26m1088 0h26v26M30 244v26h26m1088 0h26v-26" /><path d="M48 150h22m1060 0h22M600 18v14m0 236v14" /></g>
    </svg>
  );
}
