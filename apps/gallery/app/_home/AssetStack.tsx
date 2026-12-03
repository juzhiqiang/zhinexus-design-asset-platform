export function AssetStack() {
  return (
    <svg className="home-company-art" data-home-reveal viewBox="0 0 480 250" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="home-asset-face" x1="125" y1="0" x2="330" y2="105" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2c3e3a" />
          <stop offset=".5" stopColor="#1b2224" />
          <stop offset="1" stopColor="#131618" />
        </linearGradient>
        <linearGradient id="home-asset-edge" x1="125" y1="64" x2="331" y2="66" gradientUnits="userSpaceOnUse">
          <stop stopColor="#82D6BB" />
          <stop offset=".5" stopColor="#90A4B2" />
          <stop offset="1" stopColor="#B7C5FF" />
        </linearGradient>
        <g id="home-asset-plate">
          <path d="m124 60 104 51 104-51v14l-104 52-104-52Z" fill="#14181a" stroke="url(#home-asset-edge)" />
          <path d="m124 60 104-52 104 52-104 51Z" fill="url(#home-asset-face)" stroke="url(#home-asset-edge)" />
          <path d="M228 111v15m-91-54 24 12m110 22 47-24" stroke="url(#home-asset-edge)" strokeOpacity=".6" />
        </g>
      </defs>
      <path d="m50 162 178 83 194-95-184-82Z" stroke="#6d7a7f" strokeOpacity=".42" />
      <path d="m78 152 150 71 149-73m-111 77 154-74-59-26M228 245v-28m194-67h43M50 162H16" stroke="#6d7a7f" strokeOpacity=".28" />
      <path d="M62 113V54h44m257 4h52v64M80 71h18m297 32h18" stroke="#8b969c" strokeOpacity=".42" strokeDasharray="4 5" />
      <circle cx="62" cy="113" r="2" fill="#82D6BB" />
      <circle cx="415" cy="122" r="2" fill="#B7C5FF" />
      <circle cx="422" cy="150" r="3" fill="#9de4cd" />
      <path className="home-asset-projection" d="m90 161 138 64 152-75-144-64Z" stroke="#82D6BB" strokeWidth="2" />
      <path className="home-asset-live" d="m90 161 138 64 152-75-144-64Z" stroke="#82D6BB" strokeWidth="2" />
      <use className="home-asset-layer" href="#home-asset-plate" y="91" />
      <use className="home-asset-layer" href="#home-asset-plate" y="52" />
      <g className="home-asset-layer">
        <use href="#home-asset-plate" y="13" />
        <path d="m198 72 30-15 30 15-30 15Zm0 10 30 15 30-15" stroke="#9de4cd" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M227 57V30m-5 0h11m-5-5v10" stroke="#9de4cd" strokeOpacity=".7" />
      </g>
    </svg>
  );
}
