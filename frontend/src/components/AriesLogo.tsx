import React from 'react';

interface CandleTrackerLogoProps {
  className?: string;
  size?: number;
}

export const CandleTrackerLogo: React.FC<CandleTrackerLogoProps> = ({
  className = '',
  size = 32,
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="none"
      aria-label="CandleTracker Logo"
      className={className}
    >
      <rect width="512" height="512" rx="112" fill="#0B0E14" />
      <rect
        x="18"
        y="18"
        width="476"
        height="476"
        rx="96"
        stroke="#2A2E39"
        strokeWidth="10"
      />
      <line
        x1="256"
        y1="68"
        x2="256"
        y2="444"
        stroke="#2A2E39"
        strokeWidth="4"
        strokeDasharray="10 12"
        opacity="0.65"
      />
      <line
        x1="68"
        y1="256"
        x2="444"
        y2="256"
        stroke="#2A2E39"
        strokeWidth="4"
        strokeDasharray="10 12"
        opacity="0.65"
      />
      <line
        x1="172"
        y1="166"
        x2="172"
        y2="388"
        stroke="#26A69A"
        strokeWidth="18"
        strokeLinecap="round"
      />
      <rect x="132" y="220" width="80" height="120" rx="16" fill="#26A69A" />
      <line
        x1="340"
        y1="108"
        x2="340"
        y2="338"
        stroke="#2962FF"
        strokeWidth="18"
        strokeLinecap="round"
      />
      <rect x="300" y="156" width="80" height="126" rx="16" fill="#2962FF" />
      <path
        d="M104 378 L408 122"
        stroke="#E6EDF3"
        strokeWidth="16"
        strokeLinecap="round"
      />
      <circle
        cx="172"
        cy="321"
        r="16"
        fill="#0B0E14"
        stroke="#E6EDF3"
        strokeWidth="9"
      />
      <circle
        cx="340"
        cy="179"
        r="16"
        fill="#0B0E14"
        stroke="#E6EDF3"
        strokeWidth="9"
      />
      <circle cx="408" cy="122" r="14" fill="#26A69A" />
    </svg>
  );
};

export const AriesLogo = CandleTrackerLogo;
