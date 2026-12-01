export function HeroArtwork() {
  return (
    <div className="home-hero-art">
      <div className="home-hero-visual" aria-hidden="true">
        <div className="home-hero-field" />
        <svg className="home-orbits" viewBox="0 0 600 390" fill="none" focusable="false">
          <g className="home-orbit-lanes">
            <g transform="translate(300 190) rotate(-24) scale(1 .46)">
              <circle r="252" stroke="#75CBDC" strokeOpacity=".25" vectorEffect="non-scaling-stroke" />
              <g className="home-orbit-runner">
                <path d="M126 218A252 252 0 0 1 0 252" stroke="url(#home-cyan-tail)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                <circle cy="252" r="18" fill="url(#home-cyan-core)" />
                <circle cy="252" r="4.5" fill="#ECFFFF" />
              </g>
            </g>
            <g transform="translate(300 190) rotate(17) scale(1 .56)">
              <circle r="212" stroke="#AA97FF" strokeOpacity=".24" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
              <g className="home-orbit-runner home-orbit-runner-violet">
                <path d="M0-212A212 212 0 0 1 96-189" stroke="url(#home-violet-tail)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                <circle cy="-212" r="15" fill="url(#home-violet-core)" />
                <circle cy="-212" r="3.5" fill="#F9E9FF" />
              </g>
            </g>
          </g>
          <defs>
            <linearGradient id="home-cyan-tail" x1="126" x2="0" gradientUnits="userSpaceOnUse">
              <stop stopColor="#70D7FF" stopOpacity="0" /><stop offset="1" stopColor="#B9FFFF" />
            </linearGradient>
            <linearGradient id="home-violet-tail" x1="96" x2="0" gradientUnits="userSpaceOnUse">
              <stop stopColor="#A18CFF" stopOpacity="0" /><stop offset="1" stopColor="#E8C3FF" />
            </linearGradient>
            <radialGradient id="home-cyan-core"><stop stopColor="#71F2FF" /><stop offset="1" stopColor="#71F2FF" stopOpacity="0" /></radialGradient>
            <radialGradient id="home-violet-core"><stop stopColor="#C6A3FF" /><stop offset="1" stopColor="#C6A3FF" stopOpacity="0" /></radialGradient>
          </defs>
          <path d="M5 340C99 391 304 382 479 323c60-20 94-39 121-63" stroke="#6388FF" strokeOpacity=".31" />
          <path d="M2 352c140 52 446 38 598-68" stroke="#8073DB" strokeOpacity=".17" />
          <path d="M59 89C171 18 329 4 464 23" stroke="#536EAB" strokeOpacity=".18" />
          <path d="M437 71h25l45-28h61M120 296l-43 29H32" stroke="#9FAED0" strokeOpacity=".37" />
          <path d="M34 21h13m-13 0v13m529 304h-13m13 0v-13" stroke="#A2B9DF" strokeOpacity=".45" />
          <path d="M73 124h3m467 74h3M151 40h2m365 105h2" stroke="#8DBBFF" strokeOpacity=".66" />
          <circle cx="437" cy="71" r="2" fill="#ADBADD" />
          <circle cx="120" cy="296" r="2" fill="#82D6BB" />
          <circle cx="478" cy="324" r="2" fill="#A8BDF8" />
        </svg>
        <div className="home-ring-plane">
          <img className="home-hero-ring" src="/home/titanium-ring.webp" width={818} height={724} alt="" fetchPriority="high" />
        </div>
      </div>
      <label className="home-motion">
        <input className="home-motion-toggle" type="checkbox" />
        暂停首页动效
      </label>
    </div>
  );
}
