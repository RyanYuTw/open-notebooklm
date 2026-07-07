"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// 把 [n] 引用標記轉成可點擊的圓形晶片
export default function Markdown({
  content,
  hasCitation,
  onCite,
}: {
  content: string;
  hasCitation?: (n: number) => boolean;
  onCite?: (n: number) => void;
}) {
  const processed = onCite
    ? content.replace(/\[(\d+)\]/g, (_, n) => `[${n}](#cite-${n})`)
    : content;

  return (
    <div className="md-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const m = href?.match(/^#cite-(\d+)$/);
            if (m && onCite) {
              const n = Number(m[1]);
              if (hasCitation && !hasCitation(n)) return null;
              return (
                <button
                  onClick={() => onCite(n)}
                  className="inline-flex items-center justify-center align-super text-[10px] font-medium w-4.5 h-4.5 min-w-[18px] min-h-[18px] rounded-full bg-chip text-chip-ink hover:bg-primary hover:text-white transition mx-0.5 !no-underline cursor-pointer"
                >
                  {n}
                </button>
              );
            }
            return (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
}
