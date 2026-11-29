/** Treyn mark: a T drawn as a track running toward the viewer, on the blue station plate. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="logo-mark">
    <rect width="24" height="24" rx="6.5" fill="var(--plate)" />
    <rect x="4.75" y="5" width="14.5" height="2.8" rx="1.4" fill="var(--plate-ink)" />
    <path d="M10.7 7.8 9.1 19.2M13.3 7.8l1.6 11.4" stroke="var(--plate-ink)" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M9.9 12.2h4.2M9.4 16h5.2" stroke="var(--plate-ink)" strokeWidth="1.3" strokeLinecap="round" opacity=".75" />
  </svg>;
}

export default function Logo() {
  return <span className="brand"><LogoMark /><span className="wordmark">treyn</span></span>;
}
