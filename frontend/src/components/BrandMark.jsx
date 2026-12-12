// Grably logo: location pin, helping hand, food bowl and heart. Colours come from CSS variables so it works in both themes.
export function BrandMark({ size = 30 }) {
  return <svg className="brand-mark" width={size * 100 / 120} height={size} viewBox="0 0 100 120" aria-hidden="true">
<path className="logo-ring" fillRule="evenodd" d="M50 112 L22 76 A40 40 0 1 1 78 76 Z M20 48a30 30 0 1 0 60 0a30 30 0 1 0 -60 0"/>
<path className="logo-arc" d="M16.5 62 A35 35 0 0 1 56 13.5" fill="none" strokeWidth="9" strokeLinecap="round"/>
<path className="logo-bowl" d="M32 55 H68 C68 66 60 73 50 73 C40 73 32 66 32 55Z"/>
<path className="logo-heart" d="M50 51 C37 43 40 31 47 32.5 C49 33 50 34.5 50 36 C50 34.5 51 33 53 32.5 C60 31 63 43 50 51Z"/>
<path className="logo-hand" d="M30 63 C37 61 42 64 47 67 H60 C65 67 65 73 59 73 H45 C40 73 36 71 31 70Z"/>
  </svg>;
}
