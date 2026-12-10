"use client";

import { useSyncExternalStore } from "react";
import { site } from "@/data/site";
import { MoonIcon, SunIcon } from "./icons";

type ThemeMode = "light" | "dark";

function subscribePath(): () => void {
  return () => {};
}

function getPathSnapshot(): string {
  return typeof window !== "undefined" ? window.location.pathname : "";
}

function getServerPathSnapshot(): string {
  return "";
}

export function HeaderNav() {
  const pathname = useSyncExternalStore(
    subscribePath,
    getPathSnapshot,
    getServerPathSnapshot,
  );

  return (
    <nav
      aria-label="Primary navigation"
      className="flex items-center gap-4 sm:gap-6"
    >
      {site.nav.map((item) => {
        const cleanHref = item.href === "/" ? "/" : item.href.replace(/\/$/, "");
        const isActive =
          pathname !== "" &&
          (cleanHref === "/"
            ? pathname === "/"
            : pathname === cleanHref || pathname.startsWith(`${cleanHref}/`));

        return (
          <a
            key={item.href}
            href={cleanHref}
            className="nav-link whitespace-nowrap"
            aria-current={isActive ? "page" : undefined}
          >
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}

function subscribeTheme(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function getThemeSnapshot(): ThemeMode {
  const current = document.documentElement.getAttribute("data-theme");
  if (current === "dark" || current === "light") {
    return current;
  }
  const prefersDark = window.matchMedia?.(
    "(prefers-color-scheme: dark)",
  ).matches;
  return prefersDark ? "dark" : "light";
}

function getServerThemeSnapshot(): ThemeMode | null {
  return null;
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );

  const handleToggle = () => {
    const current = getThemeSnapshot();
    const next: ThemeMode = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("lmc-theme", next);
    } catch {
      // Ignore storage errors in private browsing modes
    }
  };

  const isDark = theme === "dark";
  const ariaLabel =
    theme === null
      ? "Toggle color theme"
      : isDark
        ? "Switch to light theme"
        : "Switch to dark theme";

  return (
    <button
      type="button"
      onClick={handleToggle}
      className="btn-icon shrink-0"
      aria-label={ariaLabel}
      aria-pressed={theme !== null ? isDark : undefined}
      title={ariaLabel}
    >
      {isDark ? (
        <SunIcon size={18} strokeWidth={1.8} />
      ) : (
        <MoonIcon size={18} strokeWidth={1.8} />
      )}
    </button>
  );
}
