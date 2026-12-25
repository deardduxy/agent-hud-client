import { useEffect, useRef, useState } from "react";

const defaults = { left: 276, right: 332 };
type Side = keyof typeof defaults;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

export function usePaneSize(side: Side, min: number, max: number) {
  const key = "agent-hud:workbench:width:" + side;
  const [preferred, setPreferred] = useState(() => {
    try {
      const value = Number(localStorage.getItem(key));
      if (Number.isFinite(value) && value > 0) return value;
    } catch {
      /* Storage may be disabled. */
    }
    return defaults[side];
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, String(preferred));
    } catch {
      /* In-memory only. */
    }
  }, [key, preferred]);
  return { side, min, max, width: clamp(preferred, min, max), setPreferred };
}

export function PaneDivider({
  pane,
  label,
}: {
  pane: ReturnType<typeof usePaneSize>;
  label: string;
}) {
  const drag = useRef<{ x: number; width: number; id: number } | null>(null);
  const { side, min, max, width, setPreferred } = pane;
  const direction = side === "left" ? 1 : -1;
  const resize = (value: number) => setPreferred(clamp(value, min, max));
  return (
    <div
      className="wb-divider"
      role="separator"
      tabIndex={0}
      aria-label={label}
      title={label}
      aria-orientation="vertical"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, width, id: e.pointerId };
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (start?.id === e.pointerId)
          resize(start.width + (e.clientX - start.x) * direction);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onDoubleClick={() => setPreferred(defaults[side])}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") resize(width - 16 * direction);
        else if (e.key === "ArrowRight") resize(width + 16 * direction);
        else if (e.key === "Home") resize(min);
        else if (e.key === "End") resize(max);
        else return;
        e.preventDefault();
      }}
    />
  );
}
