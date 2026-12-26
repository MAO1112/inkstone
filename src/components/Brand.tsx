interface InkDropProps {
  size?: number;
  className?: string;
}

export function InkDrop({ size = 20, className }: InkDropProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 2.4c-2.1 3.4-6 7-6 11.3a6 6 0 0 0 12 0c0-4.3-3.9-7.9-6-11.3Z"
        fill="currentColor"
      />
      <path
        d="M9.3 14.2c.4 1.5 1.5 2.6 3 2.9"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity=".28"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <div className="brand" aria-label="inkstore">
      <span className="brand-glyph">
        <InkDrop size={17} />
      </span>
      <span className="brand-word">inkstore</span>
    </div>
  );
}

export function BrandHero() {
  return (
    <div className="brand-hero">
      <span className="brand-hero-glyph">
        <InkDrop size={42} />
      </span>
      <span className="brand-hero-word">inkstore</span>
    </div>
  );
}
