import { useRef, useState } from "react";
import type { PreviewModel } from "../../../generation/workspace/preview";
import { roomSelectionPath } from "../../../generation/workspace/preview";
import { GRID_SIZE } from "../../../editor/grid";
export function GenerationMap({
  model,
  selected,
  onSelect,
}: {
  model: PreviewModel;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [view, setView] = useState({ zoom: 1, dx: 0, dy: 0 }),
    drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(
      null,
    );
  const b = model.bounds,
    w = (b.maxX - b.minX) * GRID_SIZE,
    h = (b.maxY - b.minY) * GRID_SIZE;
  const width = w / view.zoom,
    height = h / view.zoom,
    cx = ((b.minX + b.maxX) * GRID_SIZE) / 2 + view.dx,
    cy = ((b.minY + b.maxY) * GRID_SIZE) / 2 + view.dy;
  const zoom = (factor: number) =>
    setView((v) => ({
      ...v,
      zoom: Math.max(0.25, Math.min(64, v.zoom * factor)),
    }));
  const center = () => {
    const r = model.rooms.find((r) => r.id === selected);
    if (r)
      setView({
        zoom: Math.max(
          2,
          view.zoom,
          Math.min(
            64,
            w /
              ((Math.max(...r.cells.map((c) => c.x)) -
                Math.min(...r.cells.map((c) => c.x)) +
                9) *
                GRID_SIZE),
          ),
        ),
        dx: r.center.x * GRID_SIZE - ((b.minX + b.maxX) * GRID_SIZE) / 2,
        dy: r.center.y * GRID_SIZE - ((b.minY + b.maxY) * GRID_SIZE) / 2,
      });
  };
  // Markup is generated only by the existing escaped SVG publisher; no imported HTML is accepted.
  const markup = model.svg.slice(
    model.svg.indexOf(">") + 1,
    model.svg.lastIndexOf("</svg>"),
  );
  return (
    <section aria-label="読み取り専用マップ" className="generation-map-panel">
      <div className="generation-actions">
        <button onClick={() => zoom(1.25)} aria-label="マップを拡大">
          ＋
        </button>
        <button onClick={() => zoom(0.8)} aria-label="マップを縮小">
          −
        </button>
        <button onClick={() => setView({ zoom: 1, dx: 0, dy: 0 })}>
          全体に合わせる・リセット
        </button>
        <button disabled={!selected} onClick={center}>
          選択部屋を中央に
        </button>
        <span>{Math.round(view.zoom * 100)}% · 背景をドラッグして移動</span>
      </div>
      <svg
        className="generation-map"
        role="group"
        aria-label="自動生成マップ（編集不可）"
        tabIndex={0}
        viewBox={`${cx - width / 2} ${cy - height / 2} ${width} ${height}`}
        onKeyDown={(e) => {
          const step = width / 12;
          if (
            ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
          ) {
            e.preventDefault();
            setView((v) => ({
              ...v,
              dx:
                v.dx +
                (e.key === "ArrowLeft"
                  ? -step
                  : e.key === "ArrowRight"
                    ? step
                    : 0),
              dy:
                v.dy +
                (e.key === "ArrowUp"
                  ? -step
                  : e.key === "ArrowDown"
                    ? step
                    : 0),
            }));
          } else if (e.key === "+") zoom(1.25);
          else if (e.key === "-") zoom(0.8);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as Element).closest("[data-room]"))
            return;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            dx: view.dx,
            dy: view.dy,
          };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const rect = e.currentTarget.getBoundingClientRect(),
            scale = Math.max(width / rect.width, height / rect.height);
          setView((v) => ({
            ...v,
            dx: drag.current!.dx - (e.clientX - drag.current!.x) * scale,
            dy: drag.current!.dy - (e.clientY - drag.current!.y) * scale,
          }));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onWheel={(e) => {
          if (e.ctrlKey) {
            e.preventDefault();
            zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1);
          }
        }}
      >
        <g aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }} />
        {model.frontiers.map((f, i) => (
          <g key={i}>
            <title>{f.label}</title>
            <path
              d={`M ${f.from.x * GRID_SIZE} ${f.from.y * GRID_SIZE} L ${f.to.x * GRID_SIZE} ${f.to.y * GRID_SIZE}`}
              stroke="#be123c"
              strokeWidth={3}
              strokeDasharray="6 5"
              pointerEvents="none"
            />
          </g>
        ))}
        {model.ports.map((p, i) => (
          <circle
            key={i}
            cx={p.x * GRID_SIZE}
            cy={p.y * GRID_SIZE}
            r={4}
            fill="#0284c7"
            pointerEvents="none"
          />
        ))}
        {model.rooms.map((room) => (
          <g key={room.id}>
            <path
              data-room={room.id}
              d={roomSelectionPath(room)}
              fill={selected === room.id ? "#2563eb22" : "transparent"}
              stroke={selected === room.id ? "#1d4ed8" : "none"}
              strokeWidth={2}
              role="button"
              tabIndex={0}
              aria-pressed={selected === room.id}
              aria-label={`${room.label}を選択`}
              onClick={() => onSelect(room.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(room.id);
                }
              }}
            >
              <title>{room.label}</title>
            </path>
            {room.markers.length > 0 && (
              <text
                x={room.center.x * GRID_SIZE}
                y={(room.center.y + 0.55) * GRID_SIZE}
                textAnchor="middle"
                fontSize={11}
                fill="#881337"
                stroke="white"
                strokeWidth={3}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {room.markers.join(" · ")}
              </text>
            )}
          </g>
        ))}
      </svg>
    </section>
  );
}
