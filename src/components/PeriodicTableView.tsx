import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Search, Volume2, Box } from 'lucide-react';
import { CATEGORY_COLORS, CATEGORY_LABELS_UZ, ELEMENTS, getElementGridPosition } from '../data/elements';
import { ElementCategory, ElementData } from '../types/chemistry';

interface PeriodicTableViewProps {
  selectedElement: ElementData;
  onSelectElement: (el: ElementData, speak?: boolean) => void;
  onOpenAtom3D: (el: ElementData) => void;
}

export const PeriodicTableView: React.FC<PeriodicTableViewProps> = ({
  selectedElement,
  onSelectElement,
  onOpenAtom3D,
}) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ElementCategory | 'all'>('all');

  const filteredIds = useMemo(() => {
    const q = query.trim().toLowerCase();
    const set = new Set<number>();
    for (const el of ELEMENTS) {
      const catMatch = activeCategory === 'all' || el.category === activeCategory;
      const textMatch =
        !q ||
        el.nameUz.toLowerCase().includes(q) ||
        el.nameLatin.toLowerCase().includes(q) ||
        el.symbol.toLowerCase().includes(q) ||
        String(el.number) === q;
      if (catMatch && textMatch) set.add(el.number);
    }
    return set;
  }, [query, activeCategory]);

  const categories = Object.keys(CATEGORY_LABELS_UZ) as ElementCategory[];
  const protons = selectedElement.number;
  const neutrons = Math.max(0, Math.round(selectedElement.atomicMass) - protons);

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-4 py-5 sm:px-6">
      {/* Top Controls & Selected Element Quick Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#111827] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100">
                Mendeleyev davriy jadvali
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                118 ta kimyoviy element · Element ustiga chap tugma bilan bosib to‘liq xossalari va audio ma’lumotni oling
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Qidirish: Na, Natriy, 11..."
                className="w-full rounded-lg border border-slate-700 bg-[#0B1120] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeCategory === 'all'
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-[#0B1120] text-slate-300 hover:bg-slate-800'
              }`}
            >
              Barchasi (118)
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeCategory === cat
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-[#0B1120] text-slate-300 hover:bg-slate-800'
                }`}
              >
                {CATEGORY_LABELS_UZ[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Active Element Spotlight Card */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-5 lg:col-span-5">
          <motion.div
            key={selectedElement.number}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-start justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              <div
                className={`flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-lg border ${CATEGORY_COLORS[selectedElement.category].bg} ${CATEGORY_COLORS[selectedElement.category].border}`}
              >
                <span className="font-mono text-[11px] tabular-nums text-slate-300">
                  {selectedElement.number}
                </span>
                <span className="font-display text-2xl font-bold leading-none text-white">
                  {selectedElement.symbol}
                </span>
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-display text-xl font-bold text-slate-100">
                  {selectedElement.nameUz}
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {selectedElement.nameLatin} · {CATEGORY_LABELS_UZ[selectedElement.category]}
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-sky-300">
                  Ar = {selectedElement.atomicMass} g/mol · p⁺:{protons} n⁰:{neutrons} e⁻:{protons}
                </p>
              </div>
            </div>
          </motion.div>

          <p className="line-clamp-2 text-sm leading-relaxed text-slate-300">
            {selectedElement.summaryUz}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenAtom3D(selectedElement)}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              <Box className="h-4 w-4" />
              3D Atom va Xossalar
            </button>
            <button
              type="button"
              onClick={() => onSelectElement(selectedElement, true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B1120] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0"
            >
              <Volume2 className="h-4 w-4" />
              Audio tushuntirish
            </button>
          </div>
        </div>
      </div>

      {/* 18-Column Periodic Grid */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111827] p-4">
        <div
          className="grid min-w-[1040px] gap-1.5"
          style={{
            gridTemplateColumns: 'repeat(18, minmax(0, 1fr))',
            gridTemplateRows: 'repeat(10, minmax(56px, auto))',
          }}
        >
          {ELEMENTS.map((el) => {
            const { row, col } = getElementGridPosition(el);
            const matched = filteredIds.has(el.number);
            const isSelected = selectedElement.number === el.number;
            const palette = CATEGORY_COLORS[el.category];

            return (
              <button
                key={el.number}
                type="button"
                onClick={() => onSelectElement(el, true)}
                onDoubleClick={() => onOpenAtom3D(el)}
                style={{ gridRow: row, gridColumn: col }}
                className={`group relative flex flex-col justify-between rounded-md border p-1.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:scale-[1.06] hover:z-10 active:scale-95 ${
                  isSelected
                    ? 'border-sky-400 bg-sky-500/25 ring-2 ring-sky-400/50 z-10'
                    : `${palette.bg} ${palette.border} hover:border-slate-200`
                } ${matched ? 'opacity-100' : 'opacity-20'}`}
                title={`${el.number}. ${el.nameUz} (${el.symbol}) — ${el.atomicMass}`}
              >
                <div className="flex items-baseline justify-between gap-1">
                  <span className="font-mono text-[10px] font-medium tabular-nums text-slate-300">
                    {el.number}
                  </span>
                  <span className="font-mono text-[9px] tabular-nums text-slate-400">
                    {el.atomicMass.toFixed(el.atomicMass >= 100 ? 1 : 2)}
                  </span>
                </div>
                <div className={`font-display text-sm font-bold leading-tight ${palette.text}`}>
                  {el.symbol}
                </div>
                <div className="truncate text-[9px] font-medium text-slate-300">
                  {el.nameUz}
                </div>
              </button>
            );
          })}

          {/* Lanthanide / Actinide Row Labels */}
          <div
            style={{ gridRow: 9, gridColumn: '1 / span 3' }}
            className="flex items-center justify-end pr-2 text-xs font-medium text-orange-300/90"
          >
            57–71 Lantanoidlar →
          </div>
          <div
            style={{ gridRow: 10, gridColumn: '1 / span 3' }}
            className="flex items-center justify-end pr-2 text-xs font-medium text-fuchsia-300/90"
          >
            89–103 Aktinoidlar →
          </div>
        </div>
      </div>
    </div>
  );
};
