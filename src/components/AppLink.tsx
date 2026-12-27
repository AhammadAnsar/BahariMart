import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { buildRoutePath, type AppRoute } from '../shared/router';

interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function AppLink({ to, onNavigate, onClick, children, ...rest }: AppLinkProps) {
  const href = buildRoutePath(to);

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(to);
  };

  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
