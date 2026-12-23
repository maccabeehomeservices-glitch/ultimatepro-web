import { useLayoutEffect, useRef, useState, useCallback, useMemo } from 'react';

// David 2026-12-23 (Fold7, phone text size raised to normal): a word must never break or be cut.
// Same as Android FitText: one line, never wrapped; if it does not fit, the text is made just small
// enough to fit (down to minScale), then ends with ... as a last resort. Same font and color otherwise.
// Texts given the same group (useFitGroup) (the stat card numbers, the stat card labels, the bottom menu) all take
// the size of the one that had to shrink most, so they still match each other.

// One group per set of texts that should match (pass the same group to each FitText).
export function useFitGroup() {
  const [scales, setScales] = useState({});
  const report = useCallback((id, v) => setScales((m) => (m[id] === v ? m : { ...m, [id]: v })), []);
  const drop = useCallback((id) => setScales((m) => { const n = { ...m }; delete n[id]; return n; }), []);
  const min = Math.min(1, ...Object.values(scales));
  return useMemo(() => ({ report, drop, min }), [report, drop, min]);
}

let nextId = 0;

export default function FitText({ as: Tag = 'p', className = '', children, minScale = 0.5, group = null, ...rest }) {
  const ref = useRef(null);
  const idRef = useRef(null);
  if (idRef.current === null) idRef.current = `fit${nextId++}`;
  const [own, setOwn] = useState(1);
  const scale = group ? Math.min(own, group.min) : own;

  // Work out how small this text has to be to fit its space.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      const keep = el.style.fontSize;
      el.style.fontSize = '';
      const base = parseFloat(getComputedStyle(el).fontSize);
      let s = 1;
      while (el.scrollWidth > el.clientWidth + 0.5 && s > minScale) {
        s = Math.max(minScale, s * 0.92);
        el.style.fontSize = `${base * s}px`;
      }
      el.dataset.base = String(base);
      el.style.fontSize = keep;
      setOwn(s);
      if (group) group.report(idRef.current, s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement || el);
    return () => ro.disconnect();
  }, [children, minScale, group?.report]);   // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => () => { if (group) group.drop(idRef.current); }, [group?.drop]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Show it at the size it (or its group) needs.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const base = parseFloat(el.dataset.base || '0');
    el.style.fontSize = base && scale < 1 ? `${base * scale}px` : '';
  }, [scale]);

  return (
    <Tag
      ref={ref}
      className={`${className} block max-w-full whitespace-nowrap overflow-hidden ${own <= minScale ? 'text-ellipsis' : ''}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}
