"use client";

import { CONTEXT_OPTIONS } from "@/data/site";
import { SelectMenu, type SelectMenuOption } from "./SelectMenu";

interface ContextSelectorProps {
  contextLength: number;
  onContextChange: (contextLength: number) => void;
  "aria-label"?: string;
}

const CONTEXT_MENU_OPTIONS: SelectMenuOption[] = CONTEXT_OPTIONS.map((opt) => ({
  value: String(opt.value),
  label: opt.label,
  hint: `${opt.value.toLocaleString()} tokens`,
}));

export function ContextSelector({
  contextLength,
  onContextChange,
  "aria-label": ariaLabel = "Context length",
}: ContextSelectorProps) {
  return (
    <SelectMenu
      id="filter-context-desktop"
      label={ariaLabel}
      value={String(contextLength)}
      options={CONTEXT_MENU_OPTIONS}
      onChange={(next) => onContextChange(Number(next))}
      triggerHint={`${contextLength.toLocaleString()} tokens`}
    />
  );
}
