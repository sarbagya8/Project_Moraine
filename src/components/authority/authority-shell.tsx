"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Inbox,
  Users,
  Watch,
  MapPinned,
  Send,
  History,
  Activity,
  Settings,
  PanelLeft,
  LogOut,
  Menu,
} from "lucide-react";
import { portalRequest } from "@/lib/portal-api";
import { unsubscribeBrowser } from "./push-settings";
import { BrandLogo } from "@/components/shared/brand-logo";

const links = [
  ["Command center", "dashboard", LayoutDashboard],
  ["Active cases", "cases", Inbox],
  ["Trekker directory", "users", Users],
  ["Safety devices", "devices", Watch],
  ["Map", "map", MapPinned],
  ["Alert delivery", "notifications", Send],
  ["Case history", "case-history", History],
  ["System health", "health", Activity],
  ["Settings", "settings", Settings],
] as const;
export function AuthorityShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, show] = useState(false);
  const [compact, collapse] = useState(false);
  const [error, fail] = useState(false);
  async function logout() {
    try {
      await portalRequest("/api/auth/logout", { method: "POST" });
      await unsubscribeBrowser().catch(()=>{});
      router.replace("/responder/login");
      router.refresh();
    } catch {
      fail(true);
    }
  }
  return (
    <div
      className={compact ? "portal-layout compact" : "portal-layout"}
      onKeyDown={(e) => {
        if (e.key === "Escape") show(false);
      }}
    >
      <header className="mobile-header">
        <BrandLogo variant="dark" size="sm" subtitle="Responder" />
        <button aria-label="Menu" aria-expanded={open} onClick={() => show(!open)}>
          <Menu />
        </button>
      </header>
      {open && (
        <button className="nav-shade" aria-label="Close navigation" onClick={() => show(false)} />
      )}
      <aside className={open ? "portal-sidebar is-open" : "portal-sidebar"}>
        <BrandLogo variant="dark" size="sm" />
        <button
          className="shrink"
          aria-label="Toggle sidebar"
          aria-expanded={!compact}
          onClick={() => collapse(!compact)}
        >
          <PanelLeft />
          <span>Responder</span>
        </button>
        <nav aria-label="Responder navigation">
          {links.map(([title, slug, Icon]) => {
            const href = "/responder/" + slug;
            return (
              <Link
                key={href}
                href={href}
                title={title}
                aria-label={title}
                aria-current={path.startsWith(href) ? "page" : undefined}
                onClick={() => show(false)}
              >
                <Icon />
                <span>{title}</span>
              </Link>
            );
          })}
        </nav>
        <button className="logout-button" aria-label="Sign out" onClick={logout}>
          <LogOut />
          <span>Sign out</span>
        </button>
        {error && <p role="alert">Sign out failed. Retry.</p>}
      </aside>
      <main className="portal-content">{children}</main>
    </div>
  );
}
