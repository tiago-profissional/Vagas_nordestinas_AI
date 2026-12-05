"use client";

import NextLink from "next/link";
import {
  usePathname,
  useRouter,
  useSearchParams as useNextSearchParams,
} from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { useCallback, useEffect } from "react";

const PORTAL_PREFIX = "/portal";

function withPortalPrefix(path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  if (path === PORTAL_PREFIX || path.startsWith(`${PORTAL_PREFIX}/`)) return path;
  // "/" e "/?busca" viram "/portal" e "/portal?busca".
  return path === "/" || path.startsWith("/?")
    ? `${PORTAL_PREFIX}${path.slice(1)}`
    : `${PORTAL_PREFIX}${path}`;
}

type LinkProps = Omit<ComponentProps<typeof NextLink>, "href"> & {
  to: string;
};

export function Link({ to, ...props }: LinkProps) {
  return <NextLink href={withPortalPrefix(to)} {...props} />;
}

type NavLinkProps = Omit<LinkProps, "className"> & {
  end?: boolean;
  className?: string | ((state: { isActive: boolean }) => string);
};

export function NavLink({
  to,
  end = false,
  className,
  ...props
}: NavLinkProps) {
  const pathname = usePathname();
  const href = withPortalPrefix(to);
  const isActive =
    pathname === href || (!end && pathname.startsWith(`${href}/`));
  const resolvedClassName =
    typeof className === "function" ? className({ isActive }) : className;

  return <NextLink href={href} className={resolvedClassName} {...props} />;
}

export function useNavigate() {
  const router = useRouter();

  return useCallback(
    (destination: string | number, options?: { replace?: boolean; scroll?: boolean }) => {
      if (typeof destination === "number") {
        router.back();
        return;
      }

      const path = withPortalPrefix(destination);
      if (options?.replace) {
        router.replace(path, { scroll: options.scroll ?? true });
      } else {
        router.push(path, { scroll: options?.scroll ?? true });
      }
    },
    [router],
  );
}

export function useParams(): { id?: string } {
  const pathname = usePathname().replace(/^\/portal/, "");
  const match = pathname.match(/^\/(?:jobs|edit-job)\/([^/]+)/);
  return match ? { id: decodeURIComponent(match[1]) } : {};
}

export function useSearchParams() {
  return [useNextSearchParams()] as const;
}

export function useLocation() {
  const pathname = usePathname();
  return { pathname: pathname.replace(/^\/portal/, "") || "/" };
}

export function Navigate({
  to,
  replace = false,
}: {
  to: string;
  replace?: boolean;
}) {
  const navigate = useNavigate();

  useEffect(() => {
    navigate(to, { replace });
  }, [navigate, replace, to]);

  return null;
}

export function Outlet({ children }: { children?: ReactNode }) {
  return children ?? null;
}
