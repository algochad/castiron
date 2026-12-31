/**
 * The CastIron mark, drawn in the theme's own colours: a surface plate, the
 * frame and the handle in the accent, the glyph in the text colour. The mark
 * is inline SVG rather than an image so it repaints with the active theme,
 * including the Omarchy palette, on dark and light backgrounds alike.
 */
export function CastIronLogo({ className, label }: { className?: string; label?: string }): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      className={className}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <rect width="512" height="512" rx="96" className="fill-surface" />
      <rect x="18" y="18" width="476" height="476" rx="80" strokeWidth="12" className="stroke-accent" />
      <g transform="translate(104, 96) scale(2.5)">
        <rect x="10" y="8" width="100" height="16" rx="3" className="fill-primary" />
        <rect x="28" y="24" width="15" height="72" rx="3" className="fill-primary" />
        <rect x="77" y="24" width="15" height="55" rx="3" className="fill-primary" />
        <rect x="72" y="64" width="26" height="20" rx="4" className="fill-accent" />
        <rect x="78" y="69" width="4" height="10" rx="1" className="fill-on-accent" />
        <rect x="85" y="69" width="4" height="10" rx="1" className="fill-on-accent" />
      </g>
    </svg>
  )
}
