type Props = {
  variant?: "color" | "mono";
  title?: string;
  className?: string;
};

/**
 * Brand mark ("Sliced Bill") shared between the login badge and SVG/PWA assets.
 * Uses semantic CSS token classes for color mode so all theme tokens stay centralized.
 */
export function BrandMark({
  variant = "color",
  title,
  className = "h-10 w-10",
}: Props) {
  const isMono = variant === "mono";

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className}
    >
      {title ? <title>{title}</title> : null}
      <path
        className={isMono ? "fill-current" : "fill-primary"}
        fillRule="evenodd"
        d="M 60 36 H 164 A 24 24 0 0 1 188 60 V 98 L 60 172 V 60 A 24 24 0 0 1 84 36 Z M 94 74 H 154 A 10 10 0 0 1 164 84 A 10 10 0 0 1 154 94 H 94 A 10 10 0 0 1 84 84 A 10 10 0 0 1 94 74 Z"
      />
      <path
        className={isMono ? "fill-current" : "fill-accent"}
        d="M 68 194 L 196 120 V 196 A 24 24 0 0 1 172 220 H 92 A 24 24 0 0 1 68 196 Z"
      />
    </svg>
  );
}
