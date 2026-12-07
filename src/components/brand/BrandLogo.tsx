import * as React from "react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  variant?: "full" | "icon";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 24, height: 24, width: 117 },
  md: { icon: 28, height: 28, width: 136 },
  lg: { icon: 32, height: 32, width: 156 },
};

/**
 * Reusable BriefReady brand mark matching public/brand/logo.svg and
 * public/brand/logo-icon.svg identically across all routes and states.
 */
export function BrandLogo({
  variant = "full",
  size = "md",
  className,
}: BrandLogoProps) {
  const dims = SIZE_MAP[size];

  if (variant === "icon") {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 32 32"
        width={dims.icon}
        height={dims.icon}
        fill="none"
        role="img"
        aria-label="BriefReady"
        className={cn("shrink-0", className)}
      >
        <rect width="32" height="32" rx="7" fill="#2563EB" />
        <path
          d="M9.5 7.5C9.5 6.94772 9.94772 6.5 10.5 6.5H18.2929C18.5581 6.5 18.8125 6.60536 19 6.79289L22.2071 10C22.3946 10.1875 22.5 10.4419 22.5 10.7071V24.5C22.5 25.0523 22.0523 25.5 21.5 25.5H10.5C9.94772 25.5 9.5 25.0523 9.5 24.5V7.5Z"
          fill="#FFFFFF"
        />
        <path
          d="M18.5 6.75V10.25C18.5 10.5261 18.7239 10.75 19 10.75H22.25"
          stroke="#2563EB"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="12" y="13.5" width="8" height="1.8" rx="0.9" fill="#1E293B" />
        <rect x="12" y="17" width="5.5" height="1.8" rx="0.9" fill="#64748B" />
        <path
          d="M12.2 21.4L14.1 23.1L18.2 19.3"
          stroke="#2563EB"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 156 32"
      width={dims.width}
      height={dims.height}
      fill="none"
      role="img"
      aria-label="BriefReady"
      className={cn("shrink-0", className)}
    >
      <rect width="32" height="32" rx="7" fill="#2563EB" />
      <path
        d="M9.5 7.5C9.5 6.94772 9.94772 6.5 10.5 6.5H18.2929C18.5581 6.5 18.8125 6.60536 19 6.79289L22.2071 10C22.3946 10.1875 22.5 10.4419 22.5 10.7071V24.5C22.5 25.0523 22.0523 25.5 21.5 25.5H10.5C9.94772 25.5 9.5 25.0523 9.5 24.5V7.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M18.5 6.75V10.25C18.5 10.5261 18.7239 10.75 19 10.75H22.25"
        stroke="#2563EB"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="12" y="13.5" width="8" height="1.8" rx="0.9" fill="#1E293B" />
      <rect x="12" y="17" width="5.5" height="1.8" rx="0.9" fill="#64748B" />
      <path
        d="M12.2 21.4L14.1 23.1L18.2 19.3"
        stroke="#2563EB"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x="41"
        y="22"
        fill="#1E293B"
        fontFamily="Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        fontSize="18.5"
        fontWeight="700"
        letterSpacing="-0.02em"
      >
        BriefReady
      </text>
    </svg>
  );
}
