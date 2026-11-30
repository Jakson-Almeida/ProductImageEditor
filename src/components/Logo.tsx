import { useId } from 'react'

/** Marca do AI Studio: um triângulo vazado em degradê violeta. */
export function Logo({ size = 22 }: { size?: number }) {
  const gradientId = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="AI Studio">
      <defs>
        <linearGradient id={gradientId} x1="4" y1="28" x2="27" y2="5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5457f5" />
          <stop offset="1" stopColor="#b574ff" />
        </linearGradient>
      </defs>
      <path
        fillRule="evenodd"
        fill={`url(#${gradientId})`}
        stroke={`url(#${gradientId})`}
        strokeWidth="2.6"
        strokeLinejoin="round"
        d="M16 4.6 28.4 26.4H3.6ZM16 15.2 21.4 24.4H10.6Z"
      />
    </svg>
  )
}
