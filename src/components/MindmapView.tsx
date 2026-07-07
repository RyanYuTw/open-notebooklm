"use client";

import { useMemo, useRef, useState } from "react";

export interface MindmapNode {
  label: string;
  children?: MindmapNode[];
}

interface LaidOutNode {
  id: string;
  label: string;
  depth: number;
  x: number;
  y: number;
  width: number;
  parent?: LaidOutNode;
  hasChildren: boolean;
  collapsed: boolean;
}

const ROW_H = 44;
const COL_GAP = 60;
const PAD_X = 14;
const CHAR_W = 13; // 中文字寬估計

function measure(label: string) {
  let w = 0;
  for (const ch of label) w += ch.charCodeAt(0) > 255 ? CHAR_W : CHAR_W * 0.55;
  return Math.max(60, w + PAD_X * 2);
}

export default function MindmapView({ root }: { root: MindmapNode }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [view, setView] = useState({ x: 40, y: 0, scale: 1 });
  const dragging = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);

  const { nodes, links } = useMemo(() => {
    const nodes: LaidOutNode[] = [];
    const links: { from: LaidOutNode; to: LaidOutNode }[] = [];
    // 每層 x 位置 = 前層 x + 前層最大寬度 + gap
    const colWidth: number[] = [];
    // id 用「從根節點數來的子節點索引路徑」而非 label，避免同層出現相同 label 時互相碰撞
    (function scanWidth(n: MindmapNode, d: number, id: string) {
      colWidth[d] = Math.max(colWidth[d] ?? 0, measure(n.label));
      if (!collapsed.has(id)) n.children?.forEach((c, i) => scanWidth(c, d + 1, `${id}.${i}`));
    })(root, 0, "0");

    let leafY = 0;
    function layout(n: MindmapNode, depth: number, id: string, parent?: LaidOutNode): LaidOutNode {
      const isCollapsed = collapsed.has(id);
      const x = colWidth.slice(0, depth).reduce((a, b) => a + b + COL_GAP, 0);
      const node: LaidOutNode = {
        id,
        label: n.label,
        depth,
        x,
        y: 0,
        width: measure(n.label),
        parent,
        hasChildren: (n.children?.length ?? 0) > 0,
        collapsed: isCollapsed,
      };
      const kids = !isCollapsed && n.children ? n.children : [];
      if (kids.length === 0) {
        node.y = leafY;
        leafY += ROW_H;
      } else {
        const childNodes = kids.map((c, i) => layout(c, depth + 1, `${id}.${i}`, node));
        node.y = (childNodes[0].y + childNodes[childNodes.length - 1].y) / 2;
        childNodes.forEach((c) => links.push({ from: node, to: c }));
      }
      nodes.push(node);
      return node;
    }
    layout(root, 0, "0");
    return { nodes, links };
  }, [root, collapsed]);

  function toggle(node: LaidOutNode) {
    if (!node.hasChildren) return;
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return next;
    });
  }

  return (
    <div
      className="w-full h-[65vh] overflow-hidden bg-soft rounded-2xl cursor-grab active:cursor-grabbing select-none"
      onWheel={(e) => {
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        setView((v) => ({ ...v, scale: Math.min(2.5, Math.max(0.3, v.scale * factor)) }));
      }}
      onMouseDown={(e) => {
        dragging.current = { startX: e.clientX, startY: e.clientY, ox: view.x, oy: view.y };
      }}
      onMouseMove={(e) => {
        if (!dragging.current) return;
        const d = dragging.current;
        setView((v) => ({ ...v, x: d.ox + e.clientX - d.startX, y: d.oy + e.clientY - d.startY }));
      }}
      onMouseUp={() => (dragging.current = null)}
      onMouseLeave={() => (dragging.current = null)}
    >
      <svg className="w-full h-full">
        <g transform={`translate(${view.x}, ${view.y + 40}) scale(${view.scale})`}>
          {links.map((l, i) => {
            const x1 = l.from.x + l.from.width;
            const y1 = l.from.y + ROW_H / 2 - 6;
            const x2 = l.to.x;
            const y2 = l.to.y + ROW_H / 2 - 6;
            const mx = (x1 + x2) / 2;
            return (
              <path
                key={i}
                d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke="#c4c7c5"
                strokeWidth={1.5 / view.scale}
              />
            );
          })}
          {nodes.map((n) => (
            <g key={n.id} transform={`translate(${n.x}, ${n.y})`} onClick={() => toggle(n)} className={n.hasChildren ? "cursor-pointer" : ""}>
              <rect
                width={n.width}
                height={32}
                rx={16}
                fill={n.depth === 0 ? "#0b57d0" : n.depth === 1 ? "#d3e3fd" : "#ffffff"}
                stroke={n.depth >= 2 ? "#e1e3e1" : "none"}
              />
              <text
                x={n.width / 2}
                y={21}
                textAnchor="middle"
                fontSize={13}
                fill={n.depth === 0 ? "#ffffff" : "#1f1f1f"}
                fontWeight={n.depth <= 1 ? 500 : 400}
              >
                {n.label}
              </text>
              {n.hasChildren && n.collapsed && (
                <circle cx={n.width + 10} cy={16} r={4} fill="#0b57d0" />
              )}
            </g>
          ))}
        </g>
      </svg>
      <p className="relative -mt-8 text-center text-xs text-ink-3 pointer-events-none">
        拖曳平移 · 滾輪縮放 · 點擊節點收合/展開
      </p>
    </div>
  );
}
