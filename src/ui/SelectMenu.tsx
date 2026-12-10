"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "./icons";

export interface SelectMenuOption {
  value: string;
  label: string;
  /** Optional right-aligned detail, e.g. "4,096 tokens". */
  hint?: string;
}

interface SelectMenuProps {
  id: string;
  /** Names the control; rendered for assistive tech, and as the listbox label. */
  label: string;
  value: string;
  options: SelectMenuOption[];
  onChange: (value: string) => void;
  /** Muted detail rendered on the trigger, e.g. "4,096 tokens". */
  triggerHint?: string;
  className?: string;
}

/**
 * Accessible listbox replacing a native <select>.
 *
 * A native popup is painted by the OS, so its option highlight ignores the
 * theme and shows the system blue. This renders its own popup instead, which
 * lets the selected option use the site accent.
 */
export function SelectMenu({
  id,
  label,
  value,
  options,
  onChange,
  triggerHint,
  className = "",
}: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const listboxId = `${id}-listbox`;
  const selected = options.find((opt) => opt.value === value) ?? null;

  // Close on any press outside the trigger or the popup.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        listboxRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      setOpen(false);
      event.preventDefault();
    }
  };

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className="select-trigger tap-target t-mono flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm text-[var(--ink)]"
      >
        <span className="sr-only">{label}</span>
        <span className="truncate">
          {selected ? selected.label : value}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {triggerHint ? (
            <span className="select-trigger__hint tabular">{triggerHint}</span>
          ) : null}
          <ChevronDownIcon
            size={16}
            className={`select-trigger__chevron transition-transform duration-140 ${
              open ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {open && (
        <div
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="select-listbox absolute z-50 mt-1 max-h-80 overflow-y-auto"
        >
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={opt.value === value}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
                triggerRef.current?.focus();
              }}
              className="select-option tap-target t-mono flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm transition-colors duration-140"
            >
              <span className="truncate">{opt.label}</span>
              {opt.hint ? (
                <span className="select-option__hint tabular shrink-0">
                  {opt.hint}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
