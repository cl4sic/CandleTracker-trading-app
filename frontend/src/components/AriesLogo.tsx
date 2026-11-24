import React from 'react';

interface AriesLogoProps {
  className?: string;
  size?: number;
}

export const AriesLogo: React.FC<AriesLogoProps> = ({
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
      aria-label="Aries Logo"
      className={className}
    >
      <rect width="512" height="512" rx="112" fill="#0B0E14" />
      <rect
        x="16"
        y="16"
        width="480"
        height="480"
        rx="98"
        stroke="#2A2E39"
        strokeWidth="12"
      />
      <path
        d="M256 392V238C256 174 208 128 152 128C108 128 84 162 96 202C105 232 136 246 164 234"
        stroke="#E6EDF3"
        strokeWidth="34"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M256 392V238C256 174 304 128 360 128C404 128 428 162 416 202C407 232 376 246 348 234"
        stroke="#E6EDF3"
        strokeWidth="34"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M228 346L256 392L284 346"
        stroke="#2962FF"
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="256" cy="146" r="18" fill="#2962FF" />
    </svg>
  );
};
