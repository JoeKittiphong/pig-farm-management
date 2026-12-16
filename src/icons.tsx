import type { ReactNode } from 'react'

function icon(content: ReactNode) {
  return function Icon({ size = 24 }: { size?: number }) {
    return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{content}</svg>
  }
}

export const Activity = icon(<path d="M2 12h5l3-8 4 16 3-8h5"/>)
export const ArrowUpRight = icon(<path d="M6 18 18 6M8 6h10v10"/>)
export const Boxes = icon(<><path d="M4 4h16v16H4zM4 9h16M10 13h4"/></>)
export const Check = icon(<path d="m5 12 4 4L19 6"/>)
export const ChevronLeft = icon(<path d="m15 5-7 7 7 7"/>)
export const ChevronRight = icon(<path d="m9 5 7 7-7 7"/>)
export const ClipboardList = icon(<path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8m-8 4h8"/>)
export const House = icon(<path d="m2 10 10-8 10 8M5 9v12h14V9m-9 12v-7h4v7"/>)
export const LayoutDashboard = icon(<path d="M3 3h8v10H3zm12 0h6v6h-6zM3 17h8v4H3zm12-4h6v8h-6z"/>)
export const PackagePlus = icon(<path d="M12 21H4V5h16v7M4 9h16m-3 4v8m-4-4h8"/>)
export const PiggyBank = icon(<><path d="M7 7 5 4v5a6 6 0 0 0-2 5v3h4l1 3h3v-2h5v2h3l1-6 2-2h-3a7 7 0 0 0-6-6h-2z"/><path d="M15 10h.01"/></>)
export const Plus = icon(<path d="M12 5v14M5 12h14"/>)
export const Search = icon(<><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></>)
export const Wheat = icon(<path d="m4 21 15-15m-9 9c-4 0-6-2-6-6 4 0 6 2 6 6zm4-4c-4 0-5-2-5-6 3 0 5 2 5 6zm0 4c0-4 3-5 6-5 0 3-2 5-6 5zm4-8c0-3 1-5 4-5 0 3-1 5-4 5z"/>)
export const X = icon(<path d="m6 6 12 12M18 6 6 18"/>)
export const Move = icon(<path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>)
export const Rotate = icon(<path d="M3 11a9 9 0 1 1 2 7m-2-7V5m0 6h6"/>)
