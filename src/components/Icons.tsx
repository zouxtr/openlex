import type { SVGProps } from 'react'

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number }

const common = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function MenuIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...common} {...props} aria-hidden="true" focusable="false">
      <path d="M3 5h14M3 10h14M3 15h14" />
    </svg>
  )
}

export function CloseIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...common} {...props} aria-hidden="true" focusable="false">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  )
}

export function SearchIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...common} {...props} aria-hidden="true" focusable="false">
      <circle cx="8.8" cy="8.8" r="5.2" />
      <path d="m12.7 12.7 4 4" />
    </svg>
  )
}

export function SwapIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...common} {...props} aria-hidden="true" focusable="false">
      <path d="M3 6.5h12m0 0-2.7-2.7M15 6.5l-2.7 2.7M17 13.5H5m0 0 2.7 2.7M5 13.5l2.7-2.7" />
    </svg>
  )
}

export function AppearanceIcon({ size = 18, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...common} {...props} aria-hidden="true" focusable="false">
      <path d="M3 5.5h7M13 5.5h4M3 10h2M8 10h9M3 14.5h9M15 14.5h2" />
      <circle cx="11.8" cy="5.5" r="1.5" />
      <circle cx="6.8" cy="10" r="1.5" />
      <circle cx="13.8" cy="14.5" r="1.5" />
    </svg>
  )
}
