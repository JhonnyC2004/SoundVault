import type { ReactNode } from "react";

export default function RouteLink({
  href,
  navigate,
  children,
  className,
  ariaCurrent,
  ariaLabel,
  title,
}: {
  href: string;
  navigate: (path: string) => void;
  children: ReactNode;
  className?: string;
  ariaCurrent?: "page" | undefined;
  ariaLabel?: string;
  title?: string;
}) {
  return (
    <a
      href={href}
      className={className}
      aria-current={ariaCurrent}
      aria-label={ariaLabel}
      title={title}
      onClick={(event) => {
        if (
          event.button !== 0
          || event.metaKey
          || event.ctrlKey
          || event.shiftKey
          || event.altKey
        ) {
          return;
        }
        event.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}
