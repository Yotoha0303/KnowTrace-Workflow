export function BrandMark() {
  return (
    <span aria-hidden="true" className="brand-mark">
      <svg focusable="false" viewBox="0 0 512 512">
        <rect fill="#f8f8f2" height="512" width="512" />
        <g stroke="#286047" strokeOpacity="0.10" strokeWidth="2">
          <path d="M0 128H512" />
          <path d="M0 256H512" />
          <path d="M0 384H512" />
        </g>
        <g fill="#14532d">
          <rect height="272" width="92" x="104" y="128" />
          <rect height="48" width="90" x="180" y="240" />
          <path d="M180 288 344 128h58L270 288Z" />
          <path d="M180 240h90l164 160h-92Z" />
        </g>
        <path
          d="M326 176c40-34 72-44 104-72"
          fill="none"
          stroke="#14532d"
          strokeLinecap="round"
          strokeWidth="18"
        />
        <circle cx="442" cy="96" fill="#14532d" r="22" />
        <circle cx="442" cy="96" fill="#f8f8f2" r="8" />
      </svg>
    </span>
  );
}
