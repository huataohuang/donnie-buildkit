/** Animated Donnie donut mark for the running Chat status (replaces the whale tail). */
import css from './ChatView.module.css'

const DONUT_PATH = 'M32 10c12.15 0 22 9.85 22 22s-9.85 22-22 22-22-9.85-22-22 9.85-22 22-22zm0 14a8 8 0 100 16 8 8 0 000-16z'
const CREAM = '#F2E8D9'
const CHOCO = '#6E4526'

/**
 * Render the decorative running icon; a CSS spin animates the whole donut.
 * @returns brand donut SVG selected to spin unless the user prefers reduced motion.
 */
export function RunningDonut() {
  return (
    <span className={css.runningIcon} aria-hidden="true">
      <svg className={css.runningDonut} width="100%" height="100%" viewBox="0 0 64 64" fill="none">
        <circle cx="32" cy="32" r="30" fill={CREAM} />
        <path fillRule="evenodd" d={DONUT_PATH} fill={CHOCO} />
        <circle cx="20" cy="24" r="2" fill="#F09595" />
        <circle cx="44" cy="21" r="2" fill="#97C459" />
        <circle cx="47" cy="38" r="2" fill="#EF9F27" />
        <circle cx="18" cy="40" r="2" fill="#85B7EB" />
        <circle cx="28" cy="27" r="3.4" fill="#FFFFFF" />
        <circle cx="28.9" cy="27.6" r="1.7" fill="#3A2A1E" />
        <circle cx="37" cy="27" r="3.4" fill="#FFFFFF" />
        <circle cx="36.1" cy="27.6" r="1.7" fill="#3A2A1E" />
        <path d="M30 33.4q2.4 2.2 4.8 0" stroke="#3A2A1E" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  )
}
