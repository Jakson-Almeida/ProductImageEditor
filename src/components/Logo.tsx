import { useId } from 'react'

/** Marca do AI Studio: um "A" triangular em degradê violeta (a mesma de public/favicon.svg). */
export function Logo({ size = 22 }: { size?: number }) {
  const id = useId()
  const gradient = `${id}-gradient`
  const cutout = `${id}-cutout`
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="AI Studio">
      <defs>
        <linearGradient id={gradient} x1="5" y1="27" x2="26" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4f52f3" />
          <stop offset="1" stopColor="#b877ff" />
        </linearGradient>
        <mask id={cutout}>
          <rect width="32" height="32" fill="#fff" />
          <path d="M16 15.5 23 30H9Z" fill="#000" />
        </mask>
      </defs>
      <path
        mask={`url(#${cutout})`}
        fill={`url(#${gradient})`}
        stroke={`url(#${gradient})`}
        strokeWidth="3.4"
        strokeLinejoin="round"
        d="M16 5.2 27.8 26H4.2Z"
      />
    </svg>
  )
}
