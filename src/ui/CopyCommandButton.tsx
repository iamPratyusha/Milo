"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";

type CopyCommandButtonProps = {
  command: string;
  className?: string;
};

export function CopyCommandButton({
  command,
  className = "",
}: CopyCommandButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }

    window.setTimeout(() => setStatus("idle"), 2000);
  };

  const label =
    status === "copied" ? "Copied" : status === "failed" ? "Retry" : "Copy";
  const ariaLabel =
    status === "copied"
      ? `Copied ${command}`
      : status === "failed"
        ? `Copy failed. Retry copying ${command}`
        : `Copy command ${command}`;

  return (
    <>
      <button
        type="button"
        onClick={handleCopy}
        className={`btn-ghost ${className}`}
        aria-label={ariaLabel}
      >
        {status === "copied" ? (
          <CheckIcon size={14} />
        ) : (
          <CopyIcon size={14} />
        )}
        <span>{label}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {status === "copied"
          ? "Command copied to clipboard."
          : status === "failed"
            ? "Could not copy the command. Select and copy it manually."
            : ""}
      </span>
    </>
  );
}
