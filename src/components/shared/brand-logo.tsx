import Link from "next/link";

type Props = {
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  className?: string;
  href?: string;
  onClick?: () => void;
};

export function BrandLogo({
  variant = "light",
  size = "md",
  subtitle,
  className = "",
  href = "/",
  onClick,
}: Props) {
  return (
    <Link
      href={href}
      aria-label="MORAINE home"
      onClick={onClick}
      className={`wordmark ${variant} ${size} ${className}`}
    >
      <svg viewBox="0 0 42 27" width="40" aria-hidden="true">
        <path
          fill="currentColor"
          d="M0 26 14 1h6L6 26zm10 0L24 1h3l14 25h-7L26 11l-8 15zm12 0 4-8 4 8z"
        />
      </svg>
      MORAINE{subtitle && <small>{subtitle}</small>}
    </Link>
  );
}
