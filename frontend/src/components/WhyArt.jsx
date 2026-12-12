// Centre illustration for "Why use Grably?". The plate stays still; the rings and dots orbit slowly (CSS only).
export function WhyArt() {
  return <svg className="why-art" viewBox="0 0 400 400" aria-hidden="true">
    <g className="orbit orbit-slow">
      <circle cx="200" cy="200" r="186" fill="#d5ecc9" />
      <circle cx="200" cy="200" r="170" fill="none" stroke="#9ccc9c" strokeWidth="2" strokeDasharray="3 12" strokeLinecap="round" />
      <circle cx="200" cy="30" r="20" fill="#2e7d32" /><path d="M192 30c0-8 8-12 16-8-2 8-8 12-16 8Z" fill="#fff4dc" />
      <circle cx="347" cy="285" r="20" fill="#2e7d32" /><circle cx="347" cy="285" r="7" fill="#fff4dc" />
      <circle cx="53" cy="285" r="20" fill="#2e7d32" /><path d="M53 296c-9-6-11-11-8-14 3-2 6-1 8 2 2-3 5-4 8-2 3 3 1 8-8 14Z" fill="#fff4dc" />
    </g>
    <g className="orbit orbit-reverse">
      <circle cx="200" cy="200" r="150" fill="#fff4dc" />
      <circle cx="200" cy="200" r="132" fill="none" stroke="#e6d9b5" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" />
      <circle cx="200" cy="68" r="11" fill="#f6c744" /><circle cx="314" cy="266" r="11" fill="#e0483a" /><circle cx="86" cy="266" r="11" fill="#f08a24" />
    </g>
    <circle cx="200" cy="200" r="118" fill="#fff" /><circle cx="200" cy="200" r="104" fill="none" stroke="#e5e0cf" strokeWidth="3" />
    <circle cx="168" cy="170" r="34" fill="#e0483a" /><circle cx="168" cy="170" r="20" fill="#ef7a6e" />
    <path d="M215 140c30 0 50 26 44 56-28 2-52-20-44-56Z" fill="#2e7d32" /><path d="M222 152c10 12 18 24 28 36" stroke="#1f5e27" strokeWidth="3" fill="none" />
    <path d="M150 230c18-14 50-12 66 6-8 22-46 30-66-6Z" fill="#f08a24" /><circle cx="236" cy="236" r="18" fill="#f6c744" /><circle cx="236" cy="236" r="8" fill="#e0a920" />
    <path d="M180 256c8 4 14 4 22 0" stroke="#2e7d32" strokeWidth="4" fill="none" strokeLinecap="round" />
  </svg>;
}
