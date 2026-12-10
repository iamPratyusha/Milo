const ITEMS = [
  { label: "Weights", color: "var(--bar-weights)" },
  { label: "KV cache", color: "var(--bar-kv)" },
  { label: "Overhead", color: "var(--bar-overhead)" },
] as const;

export function MemoryLegend() {
  return (
    <div className="mem-legend">
      {ITEMS.map((item) => (
        <span key={item.label}>
          <i
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          {item.label}
        </span>
      ))}
      <span>
        <i
          style={{
            backgroundColor: "var(--bar-free)",
            boxShadow: "inset 0 0 0 1px var(--line)",
          }}
          aria-hidden="true"
        />
        Free
      </span>
    </div>
  );
}
