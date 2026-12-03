import React from "react";

interface MindSpaceMarkProps {
  size?: number;
  className?: string;
}

/**
 * Original 3x3 dot-grid motif for MindSpace: graphite grid with muted vermilion
 * capture corner dots. Pure decorative mark (hidden from screen readers).
 */
export function MindSpaceMark({ size = 28, className = "" }: MindSpaceMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="0.5"
        y="0.5"
        width="27"
        height="27"
        rx="7.5"
        fill="var(--bg-surface)"
        stroke="var(--border-hairline)"
      />
      {/* Top row */}
      <circle cx="8" cy="8" r="2" fill="var(--ink-primary)" />
      <circle cx="14" cy="8" r="2" fill="var(--ink-primary)" />
      <circle cx="20" cy="8" r="2" fill="var(--accent-vermilion)" />
      {/* Middle row */}
      <circle cx="8" cy="14" r="2" fill="var(--ink-primary)" />
      <circle cx="14" cy="14" r="2" fill="var(--ink-secondary)" />
      <circle cx="20" cy="14" r="2" fill="var(--accent-vermilion)" />
      {/* Bottom row */}
      <circle cx="8" cy="20" r="2" fill="var(--ink-primary)" />
      <circle cx="14" cy="20" r="2" fill="var(--ink-primary)" />
      <circle cx="20" cy="20" r="2" fill="var(--ink-secondary)" />
    </svg>
  );
}
