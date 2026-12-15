import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Atom, Beaker, Flame, FlaskConical, Play, Search, Snowflake, Volume2, Wrench, Zap } from 'lucide-react';
import { ELEMENTS } from '../data/elements';
import { APPARATUS_ITEMS, EXPERIMENT_PRESETS, REAGENTS, REAGENT_CATEGORY_LABELS_UZ } from '../data/reagents';
import { AudioExplanationPayload, ElementData, ExperimentPreset, ReagentData } from '../types/chemistry';

interface CatalogViewProps {
  onAddReagentToLab: (reagent: ReagentData) => void;
  onRunExperiment: (exp: ExperimentPreset) => void;
  onOpenElement3D: (el: ElementData) => void;
  onSpeak: (payload: AudioExplanationPayload) => void;
}

type CatalogTab = 'all' | 'reagents' | 'hazardous' | 'elements' | 'experiments' | 'apparatus';

export const CatalogView: React.FC<CatalogViewProps> = ({
  onAddReagentToLab,
  onRunExperiment,
  onOpenElement3D,
  onSpeak,
}) => {
  const [tab, setTab] = useState<CatalogTab>('all');
  const [query, setQuery] = useState('');

  const totalCount = ELEMENTS.length + REAGENTS.length + EXPERIMENT_PRESETS.length + APPARATUS_ITEMS.length;
  const hazardousCount = useMemo(
    () => REAGENTS.filter((r) => Boolean(r.hazard)).length,
    [],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    const elements =
      tab === 'all' || tab === 'elements'
        ? ELEMENTS.filter(
            (e) =>
              !q ||
              e.nameUz.toLowerCase().includes(q) ||
              e.symbol.toLowerCase().includes(q) ||
              e.nameLatin.toLowerCase().includes(q) ||
              String(e.number) === q,
          )
        : [];

    const reagents =
      tab === 'all' || tab === 'reagents' || tab === 'hazardous'
        ? REAGENTS.filter((r) => {
            if (tab === 'hazardous' && !r.hazard) return false;
            return (
              !q ||
              r.nameUz.toLowerCase().includes(q) ||
              r.formula.toLowerCase().includes(q) ||
              r.descriptionUz.toLowerCase().includes(q)
            );
          })
        : [];

    const experiments =
      tab === 'all' || tab === 'experiments'
        ? EXPERIMENT_PRESETS.filter(
            (ex) =>
              !q ||
              ex.titleUz.toLowerCase().includes(q) ||
              ex.equation.toLowerCase().includes(q) ||
              ex.categoryUz.toLowerCase().includes(q),
          )
        : [];

    const apparatus =
      tab === 'all' || tab === 'apparatus'
        ? APPARATUS_ITEMS.filter(
            (ap) =>
              !q ||
              ap.nameUz.toLowerCase().includes(q) ||
              ap.descriptionUz.toLowerCase().includes(q),
          )
        : [];

    return { elements, reagents, experiments, apparatus };
  }, [tab, query]);

  const matchCount =
    filtered.elements.length +
    filtered.reagents.length +
    filtered.experiments.length +
    filtered.apparatus.length;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-4 py-5 sm:px-6">
      {/* Header & Search */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#111827] p-5 md:flex-row md:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            To‘liq Kimyoviy Katalog ({totalCount} ta obyekt)
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {ELEMENTS.length} ta element · {REAGENTS.length} ta tuz, kislota, asos va moddalar · {EXPERIMENT_PRESETS.length} ta 3D tajriba · {APPARATUS_ITEMS.length} ta laboratoriya jihozi
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Modda, element yoki reaksiya izlash..."
            className="w-full rounded-lg border border-slate-700 bg-[#0B1120] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-lg bg-[#111827] p-1 border border-slate-800">
          {(
            [
              ['all', `Barchasi (${totalCount})`],
              ['reagents', `Reaktivlar va Tuzlar (${REAGENTS.length})`],
              ['hazardous', `Xavfli / Shiddatli (${hazardousCount})`],
              ['experiments', `3D Tajribalar (${EXPERIMENT_PRESETS.length})`],
              ['elements', `Elementlar (${ELEMENTS.length})`],
              ['apparatus', `Jihozlar (${APPARATUS_ITEMS.length})`],
            ] as Array<[CatalogTab, string]>
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`relative rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="catalog-tab-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-sky-500"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <span className="font-mono text-xs tabular-nums text-slate-400">
          Topildi: {matchCount} ta
        </span>
      </div>

      {/* 1. 3D Guided Experiments */}
      {filtered.experiments.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Tayyor 3D Laboratoriya Tajribalari ({filtered.experiments.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.experiments.map((exp) => (
              <div
                key={exp.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-600"
              >
                <div>
                  <div className="text-xs text-sky-400">
                    {exp.categoryUz} · {exp.difficulty} · {exp.targetTempC} °C
                  </div>
                  <h3 className="mt-1 font-display text-base font-semibold text-white">
                    {exp.titleUz}
                  </h3>
                  <div className="mt-1.5 font-mono text-xs text-amber-300">{exp.equation}</div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{exp.explanationUz}</p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onRunExperiment(exp)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    3D da ishga tushirish
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSpeak({
                        id: exp.id,
                        title: exp.titleUz,
                        subtitle: exp.equation,
                        scriptUz: exp.audioScriptUz,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400 whitespace-nowrap"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Audio
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. Chemical Reagents, Salts, Acids, Bases */}
      {filtered.reagents.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Reaktivlar, Tuzlar, Kislota va Asoslar ({filtered.reagents.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.reagents.map((r) => {
              const hz = r.hazard ?? null;
              return (
                <div
                  key={r.id}
                  className={`flex flex-col justify-between overflow-hidden rounded-xl border bg-[#111827] transition-all duration-150 hover:-translate-y-0.5 ${
                    hz?.level === 'vigorous'
                      ? 'border-orange-500/55 hover:border-orange-400'
                      : hz?.level === 'danger'
                        ? 'border-rose-500/50 hover:border-rose-400'
                        : 'border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div>
                    {hz && (
                      <div
                        className={`flex items-center justify-between gap-2 border-b px-4 py-1.5 text-[11px] font-bold ${
                          hz.level === 'vigorous'
                            ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                            : hz.level === 'danger'
                              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                              : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          {hz.symbol === 'cryo' ? (
                            <Snowflake className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                          ) : hz.symbol === 'flame' ? (
                            <Flame className="h-3.5 w-3.5 shrink-0 text-orange-300" />
                          ) : hz.symbol === 'burst' || hz.level === 'vigorous' ? (
                            <Zap className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate">{hz.labelUz}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] opacity-90">
                          {hz.level === 'vigorous' ? 'SHIDDATLI' : hz.level === 'danger' ? 'XAVFLI' : 'DIQQAT'}
                        </span>
                      </div>
                    )}
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                        <span>{REAGENT_CATEGORY_LABELS_UZ[r.category]} · {r.state}</span>
                        <span className="font-mono tabular-nums text-slate-300">M = {r.molarMass} g/mol</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2.5">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-sm border border-white/20"
                          style={{ backgroundColor: r.colorHex }}
                        />
                        <h3 className="truncate font-display text-base font-semibold text-white">
                          {r.nameUz}
                        </h3>
                      </div>
                      <div className="mt-1 font-mono text-xs text-sky-300">
                        {r.formula} · Eruvchanligi: {r.solubility}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-400">
                        {r.descriptionUz}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 px-4 pb-4">
                    <button
                      type="button"
                      onClick={() => onAddReagentToLab(r)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                        hz?.level === 'vigorous'
                          ? 'bg-orange-500 text-slate-950 hover:bg-orange-400'
                          : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                      }`}
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      3D Stakanga quyish
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSpeak({
                          id: r.id,
                          title: r.nameUz,
                          subtitle: r.formula,
                          scriptUz: r.audioScriptUz,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400 whitespace-nowrap"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Audio
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. All 118 Elements */}
      {filtered.elements.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Kimyoviy Elementlar ({filtered.elements.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.elements.map((el) => (
              <div
                key={el.number}
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#111827] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-[#0B1120] font-display text-sm font-bold text-sky-300">
                      {el.symbol}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {el.number}. {el.nameUz}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-slate-400">
                        Ar = {el.atomicMass} · {el.electronConfig}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenElement3D(el)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-sky-500 hover:text-slate-950 whitespace-nowrap"
                  >
                    <Atom className="h-3.5 w-3.5" />
                    3D Atom
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSpeak({
                        id: `el-${el.number}`,
                        title: `${el.number}. ${el.nameUz} (${el.symbol})`,
                        subtitle: `Atom massasi: ${el.atomicMass}`,
                        scriptUz: `${el.nameUz}, belgisi ${el.symbol}, tartib raqami ${el.number}, nisbiy atom massasi ${el.atomicMass}. ${el.summaryUz}`,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B1120] px-2.5 py-1.5 text-xs text-slate-200 hover:border-sky-400 whitespace-nowrap"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Audio
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. 3D Apparatus */}
      {filtered.apparatus.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Laboratoriya 3D Jihozlari va Qismlari ({filtered.apparatus.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.apparatus.map((ap) => (
              <div
                key={ap.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <Wrench className="h-3.5 w-3.5 text-sky-400" />
                    <span>{ap.categoryUz} · {ap.materialUz}</span>
                  </div>
                  <h3 className="mt-1 font-display text-base font-semibold text-white">{ap.nameUz}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{ap.descriptionUz}</p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      onSpeak({
                        id: ap.id,
                        title: ap.nameUz,
                        subtitle: ap.materialUz,
                        scriptUz: ap.audioScriptUz,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400 whitespace-nowrap"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Audio tushuntirish
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {matchCount === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#111827] py-16 text-center">
          <Beaker className="h-8 w-8 text-slate-500" />
          <p className="mt-3 text-sm font-medium text-slate-200">Mos modda yoki tajriba topilmadi</p>
          <p className="mt-1 text-xs text-slate-400">Qidiruv so‘zini o‘zgartirib qayta urinib ko‘ring.</p>
        </div>
      )}
    </div>
  );
};
