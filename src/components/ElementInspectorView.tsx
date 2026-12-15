import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Atom, ChevronLeft, ChevronRight, Flame, Grid3X3, Thermometer, Volume2 } from 'lucide-react';
import { CATEGORY_COLORS, CATEGORY_LABELS_UZ, ELEMENTS } from '../data/elements';
import { ElementData } from '../types/chemistry';
import { Atom3DScene, AtomViewMode } from './Atom3DScene';

interface ElementInspectorViewProps {
  element: ElementData;
  onChangeElement: (el: ElementData) => void;
  onSpeakPart: (partKey: 'nucleus' | 'electrons' | 'lattice' | 'overview', el: ElementData) => void;
}

export const ElementInspectorView: React.FC<ElementInspectorViewProps> = ({
  element,
  onChangeElement,
  onSpeakPart,
}) => {
  const [viewMode, setViewMode] = useState<AtomViewMode>('bohr');
  const [temperatureC, setTemperatureC] = useState<number>(25);

  const protons = element.number;
  const neutrons = Math.max(0, Math.round(element.atomicMass) - protons);
  const electrons = element.number;

  const melt = element.meltingPointC ?? 800;
  const boil = element.boilingPointC ?? 1800;
  const currentMatterState =
    temperatureC >= boil ? 'Gaz holat' : temperatureC >= melt ? 'Suyuq holat' : 'Qattiq kristall';

  const prevEl = element.number > 1 ? ELEMENTS[element.number - 2] : null;
  const nextEl = element.number < 118 ? ELEMENTS[element.number] : null;
  const palette = CATEGORY_COLORS[element.category];

  return (
    <div className="mx-auto flex h-[calc(100vh-64px)] w-full max-w-[1440px] flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row">
      {/* Left 60%: 3D Atom / Lattice Interactive Stage */}
      <div className="relative flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#080E1C]">
        {/* Top-left element identifier inside 3D viewport */}
        <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-3">
          <div className={`flex h-12 w-12 flex-col items-center justify-center rounded-lg border ${palette.bg} ${palette.border}`}>
            <span className="font-mono text-[10px] text-slate-300">{element.number}</span>
            <span className="font-display text-lg font-bold leading-none text-white">{element.symbol}</span>
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-100">{element.nameUz}</h2>
            <p className="font-mono text-xs tabular-nums text-slate-400">
              {element.electronConfig} · Chap tugma bilan atom qismiga bosing
            </p>
          </div>
        </div>

        {/* 3D Canvas */}
        <div className="h-full w-full flex-1">
          <Atom3DScene
            element={element}
            viewMode={viewMode}
            temperatureC={temperatureC}
            onPartClick={(partKey) => onSpeakPart(partKey, element)}
          />
        </div>

        {/* Bottom Dock Controls (Solid dark surface, no backdrop-blur over WebGL) */}
        <div className="absolute bottom-4 left-1/2 z-10 flex w-[94%] max-w-2xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-[#0F172A]/95 px-4 py-2.5 shadow-xl">
          <div className="flex items-center gap-1 rounded-lg bg-[#080E1C] p-1">
            <button
              type="button"
              onClick={() => setViewMode('bohr')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'bohr' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Atom className="h-3.5 w-3.5" />
              3D Atom modeli
            </button>
            <button
              type="button"
              onClick={() => setViewMode('lattice')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'lattice' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              3D Kristall va Holat
            </button>
          </div>

          {viewMode === 'lattice' ? (
            <div className="flex flex-1 items-center gap-3">
              <Thermometer className="h-4 w-4 shrink-0 text-amber-400" />
              <input
                type="range"
                min={-270}
                max={3600}
                step={5}
                value={temperatureC}
                onChange={(e) => setTemperatureC(Number(e.target.value))}
                className="h-1.5 w-full accent-amber-400"
              />
              <span className="font-mono text-xs tabular-nums text-amber-300 whitespace-nowrap">
                {temperatureC} °C · {currentMatterState}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSpeakPart('nucleus', element)}
                className="rounded-md border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 whitespace-nowrap shrink-0"
              >
                Yadro (Audio)
              </button>
              <button
                type="button"
                onClick={() => onSpeakPart('electrons', element)}
                className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
              >
                Elektronlar (Audio)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right 40%: Complete Atomic Properties & Controls */}
      <aside className="flex w-full flex-col gap-4 overflow-y-auto rounded-xl border border-slate-800 bg-[#111827] p-5 lg:w-[440px] lg:shrink-0">
        {/* Prev / Next Navigation */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <button
            type="button"
            disabled={!prevEl}
            onClick={() => prevEl && onChangeElement(prevEl)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-40 hover:border-sky-400 whitespace-nowrap"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {prevEl ? `${prevEl.number} ${prevEl.symbol}` : 'Boshi'}
          </button>

          <button
            type="button"
            onClick={() => onSpeakPart('overview', element)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            <Volume2 className="h-3.5 w-3.5" />
            To‘liq Audio
          </button>

          <button
            type="button"
            disabled={!nextEl}
            onClick={() => nextEl && onChangeElement(nextEl)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-40 hover:border-sky-400 whitespace-nowrap"
          >
            {nextEl ? `${nextEl.number} ${nextEl.symbol}` : 'Oxiri'}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Core Identity */}
        <motion.div
          key={element.number}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="text-xs font-medium text-sky-400">
            {CATEGORY_LABELS_UZ[element.category]} · {element.period}-davr, {element.group}-guruh ({element.block}-blok)
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            {element.number}. {element.nameUz} ({element.symbol})
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">Lotincha nomi: {element.nameLatin}</p>
        </motion.div>

        {/* Atomic Mass & Particles Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-slate-800 bg-[#0B1120] p-3">
            <div className="text-[11px] text-slate-400">Nisbiy atom massa (Ar)</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-sky-300">
              {element.atomicMass} <span className="text-xs text-slate-400">g/mol</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B1120] p-3">
            <div className="text-[11px] text-slate-400">Yadro tarkibi</div>
            <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
              {protons}p⁺ · {neutrons}n⁰ · {electrons}e⁻
            </div>
          </div>
        </div>

        {/* Electron Shells with Kinetic Occupancy Bars */}
        <div className="rounded-lg border border-slate-800 bg-[#0B1120] p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Elektron konfiguratsiyasi</span>
            <span className="font-mono text-xs text-amber-300">{element.electronConfig}</span>
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {element.shells.map((count, i) => {
              const shellNames = ['K', 'L', 'M', 'N', 'O', 'P', 'Q'];
              const maxCap = Math.min(32, 2 * (i + 1) * (i + 1));
              const ratio = Math.min(1, count / maxCap);
              return (
                <div key={`${element.number}-shell-${i}`} className="flex items-center gap-2.5">
                  <span className="w-14 font-mono text-[11px] text-slate-400">
                    {i + 1}{shellNames[i] ? ` (${shellNames[i]})` : ''}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: ratio }}
                      transition={{ duration: 0.28, delay: i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                      style={{ transformOrigin: 'left' }}
                      className="h-full w-full rounded-full bg-sky-400"
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-xs font-semibold tabular-nums text-sky-300">
                    {count}/{maxCap}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Physical & Chemical Properties Table */}
        <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-[#0B1120] text-xs">
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">25 °C dagi holati</span>
            <span className="font-medium capitalize text-slate-100">{element.state25C}</span>
          </div>
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">Erish harorati</span>
            <span className="font-mono tabular-nums text-slate-100">
              {element.meltingPointC !== null ? `${element.meltingPointC} °C (${(element.meltingPointC + 273.15).toFixed(1)} K)` : 'Ma’lum emas'}
            </span>
          </div>
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">Qaynash harorati</span>
            <span className="font-mono tabular-nums text-slate-100">
              {element.boilingPointC !== null ? `${element.boilingPointC} °C (${(element.boilingPointC + 273.15).toFixed(1)} K)` : 'Ma’lum emas'}
            </span>
          </div>
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">Zichlik</span>
            <span className="font-mono tabular-nums text-slate-100">
              {element.density !== null ? `${element.density} g/sm³` : 'Ma’lum emas'}
            </span>
          </div>
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">Elektrmanfiylik (Poling)</span>
            <span className="font-mono tabular-nums text-slate-100">
              {element.electronegativity !== null ? element.electronegativity : '—'}
            </span>
          </div>
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">Oksidlanish darajalari</span>
            <span className="font-mono text-slate-100">{element.oxidationStates}</span>
          </div>
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">Atom radiusi</span>
            <span className="font-mono tabular-nums text-slate-100">
              {element.atomicRadiusPm !== null ? `${element.atomicRadiusPm} pm` : '—'}
            </span>
          </div>
          <div className="flex justify-between px-3.5 py-2.5">
            <span className="text-slate-400">Kashfiyot</span>
            <span className="text-right text-slate-100">{element.discoveryYear} · {element.discoverer}</span>
          </div>
          {element.flameColor && (
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Alanga rangi
              </span>
              <span className="inline-flex items-center gap-2 font-mono text-slate-100">
                <span className="h-3 w-3 rounded-sm border border-white/20" style={{ backgroundColor: element.flameColor }} />
                {element.flameColor}
              </span>
            </div>
          )}
        </div>

        {/* Summary & Uses */}
        <div className="space-y-3 text-sm leading-relaxed text-slate-300">
          <div>
            <h3 className="text-xs font-semibold text-slate-200">Kimyoviy tavsif</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{element.summaryUz}</p>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-slate-200">Qo‘llanilishi</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{element.usesUz}</p>
          </div>
        </div>
      </aside>
    </div>
  );
};
