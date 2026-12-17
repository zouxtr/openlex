import { Link } from 'react-router-dom'

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      className="brand__mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="7" fill="#3366cc" />
      <path d="M5 8.8c3.5-1.2 7-.9 10.5 1.2v14c-3.5-2.1-7-2.4-10.5-1.2v-14Z" fill="#fff" />
      <path d="M27 8.8c-3.5-1.2-7-.9-10.5 1.2v14c3.5-2.1 7-2.4 10.5-1.2v-14Z" fill="#fff" />
      <path d="M16 10v14" stroke="#3366cc" strokeWidth="1.4" />
      <path d="M8 13h5M8 16h5M8 19h4M19 13h5M19 16h5M19 19h4" stroke="#3366cc" strokeWidth="1.1" strokeLinecap="round" opacity=".7" />
    </svg>
  )
}

export function Brand() {
  return (
    <Link className="brand" to="/">
      <BrandMark />
      <span className="brand__word">OpenLex</span>
      <span className="brand__tag">preview</span>
    </Link>
  )
}
