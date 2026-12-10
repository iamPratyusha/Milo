"use client";

import { useRef, useState } from "react";
import type { UseCase } from "@/lib/schema";
import { useDialogFocus } from "./useDialogFocus";
import { ContextSelector } from "./ContextSelector";
import { SelectMenu, type SelectMenuOption } from "./SelectMenu";
import {
  CONTEXT_OPTIONS,
  SORT_OPTIONS,
  USE_CASE_OPTIONS,
  type SortOption,
} from "@/data/site";
import { SlidersIcon } from "./icons";

const SORT_MENU_OPTIONS: SelectMenuOption[] = SORT_OPTIONS.map((opt) => ({
  value: opt.id,
  label: opt.label,
}));

export interface FiltersProps {
  useCase: UseCase;
  contextLength: number;
  sortBy: SortOption;
  resultCount: number;
  droppedCount: number;
  onUseCaseChange: (useCase: UseCase) => void;
  onContextChange: (contextLength: number) => void;
  onSortChange: (sortBy: SortOption) => void;
}

function formatContextShort(tokens: number): string {
  const matched = CONTEXT_OPTIONS.find((opt) => opt.value === tokens);
  if (matched) {
    return matched.label;
  }
  return `${Math.round(tokens / 1024)}K`;
}

export function Filters({
  useCase,
  contextLength,
  sortBy,
  resultCount,
  droppedCount,
  onUseCaseChange,
  onContextChange,
  onSortChange,
}: FiltersProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(sheetOpen, sheetRef, triggerRef, () =>
    setSheetOpen(false),
  );

  const activeUseCase =
    USE_CASE_OPTIONS.find((opt) => opt.id === useCase) ?? USE_CASE_OPTIONS[0];
  const activeSort =
    SORT_OPTIONS.find((opt) => opt.id === sortBy) ?? SORT_OPTIONS[0];

  return (
    <section aria-label="Model filters and sorting" className="mb-4">
      {/* Desktop & Tablet Inline Bench Control Bar */}
      <div className="hidden md:block bench-panel p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[var(--ink-subtle)]">
              Use case
            </span>
            <div className="seg-group" role="group" aria-label="Use case">
              {USE_CASE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => onUseCaseChange(option.id)}
                  className="seg-btn"
                  aria-pressed={useCase === option.id}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--ink-subtle)]">
                Context length
              </span>
              <ContextSelector
                contextLength={contextLength}
                onContextChange={onContextChange}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--ink-subtle)]">
                Sort order
              </span>
              <SelectMenu
                id="filter-sort-desktop"
                label="Sort order"
                value={sortBy}
                options={SORT_MENU_OPTIONS}
                onChange={(next) => onSortChange(next as SortOption)}
                className="min-w-[13.5rem]"
              />
            </div>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
          <span>{activeUseCase.hint}</span>
          <span className="t-mono">
            {resultCount} runnable{droppedCount > 0 ? ` / ${droppedCount} won't run` : ""}
          </span>
        </div>
      </div>

      {/* Mobile Filter Summary & Bottom Sheet Trigger */}
      <div className="md:hidden">
        <div className="bench-panel p-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--ink)] truncate">
              {activeUseCase.label} / {formatContextShort(contextLength)} / {activeSort.label}
            </div>
            <div className="text-xs text-[var(--ink-subtle)] t-mono">
              {resultCount} runnable{droppedCount > 0 ? `, ${droppedCount} hidden` : ""}
            </div>
          </div>
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setSheetOpen(true)}
            className="btn-secondary shrink-0"
            aria-expanded={sheetOpen}
            aria-haspopup="dialog"
            aria-controls="mobile-filter-sheet"
          >
            <SlidersIcon size={16} />
            <span>Filters</span>
          </button>
        </div>
      </div>

      {/* Mobile Bottom Sheet Drawer */}
      {sheetOpen && (
        <div
          className="sheet-backdrop md:hidden"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSheetOpen(false);
            }
          }}
        >
          <div
            ref={sheetRef}
            id="mobile-filter-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-filter-title"
            className="sheet-panel"
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 id="mobile-filter-title" className="t-h3">
                Filter and sort models
              </h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="btn-secondary"
                aria-label="Done, close filters"
              >
                Done
              </button>
            </div>

            <div className="space-y-5">
              <div>
                <p className="text-xs font-medium text-[var(--ink-subtle)] mb-2">
                  Use case
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {USE_CASE_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => onUseCaseChange(option.id)}
                      className="seg-btn justify-between w-full text-left"
                      aria-pressed={useCase === option.id}
                    >
                      <span>{option.label}</span>
                      <span className="t-mono text-xs opacity-80">
                        {formatContextShort(option.defaultContext)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[var(--ink-subtle)] mb-2">
                  Context length
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {CONTEXT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onContextChange(opt.value)}
                      className="seg-btn t-mono"
                      aria-pressed={contextLength === opt.value}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[var(--ink-subtle)] mb-2">
                  Sort order
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSortChange(opt.id)}
                      className="seg-btn justify-start w-full"
                      aria-pressed={sortBy === opt.id}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
