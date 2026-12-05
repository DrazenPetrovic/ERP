interface LogoProps {
  size?: number;
  animated?: boolean;
  className?: string;
}

// Znak aplikacije: okvir (cjelina poslovanja) + tri stuba (moduli koji rastu)
export function Logo({ size = 64, animated = false, className = "" }: LogoProps) {
  const bar = (delay: number) =>
    animated ? { className: "logo-bar", style: { animationDelay: `${delay}s` } } : {};

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="12"
        y="12"
        width="40"
        height="40"
        rx="7"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="4"
        pathLength={160}
        className={animated ? "logo-frame" : undefined}
      />
      <rect x="21" y="33" width="6" height="11" rx="1.5" fill="#2563EB" {...bar(0.75)} />
      <rect x="29" y="26" width="6" height="18" rx="1.5" fill="#FFFFFF" {...bar(0.9)} />
      <rect x="37" y="20" width="6" height="24" rx="1.5" fill="#16A34A" {...bar(1.05)} />
    </svg>
  );
}
