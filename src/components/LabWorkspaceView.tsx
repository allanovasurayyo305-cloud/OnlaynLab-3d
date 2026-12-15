import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Beaker,
  Camera,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Droplets,
  Flame,
  FlaskConical,
  Footprints,
  LayoutGrid,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Thermometer,
  Trash2,
  Unlock,
  Volume2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { EXPERIMENT_PRESETS, REAGENTS, REAGENT_BY_ID, REAGENT_CATEGORY_LABELS_UZ } from '../data/reagents';
import {
  AddedReagentInstance,
  BeakerCapacityMl,
  BurnerTier,
  ExperimentPreset,
  LabPhysicsSnapshot,
  LabPlayMode,
  ReagentCategory,
  ReagentData,
} from '../types/chemistry';
import { LabSimulationSummary } from '../utils/chemistryEngine';
import { Lab3DScene, LabCameraPreset, PourAnimationEvent } from './Lab3DScene';

interface LabWorkspaceViewProps {
  addedReagents: AddedReagentInstance[];
  temperatureC: number;
  targetTempC: number;
  heatLevel: number;
  isStirring: boolean;
  simSummary: LabSimulationSummary;
  physics: LabPhysicsSnapshot;
  cameraPreset: LabCameraPreset;
  cameraNonce: number;
  pourEvent: PourAnimationEvent | null;
  selectedPartKey: string | null;
  onAddReagent: (reagent: ReagentData) => void;
  onAddWaterMl: (ml: number) => void;
  onSetBurnerTier: (tier: BurnerTier) => void;
  onSetBeakerCapacityMl: (capacityMl: BeakerCapacityMl) => void;
  onSetTargetTempC: (tempC: number) => void;
  onToggleStir: () => void;
  onCoolDown: () => void;
  onResetLab: () => void;
  onReplaceBeaker: () => void;
  onEmptyLab: () => void;
  onWipeSpill: () => void;
  onSetPhysicsTimeScale: (scale: 1 | 15 | 30) => void;
  onCameraPreset: (preset: LabCameraPreset) => void;
  onRunExperiment: (exp: ExperimentPreset) => void;
  onPartClick: (partKey: string) => void;
  onSpeakReaction: () => void;
}

type DrawerTab = 'telemetry' | 'reagents' | 'experiments';
type FullMenuTab = 'controls' | DrawerTab;

export const LabWorkspaceView: React.FC<LabWorkspaceViewProps> = ({
  addedReagents,
  temperatureC,
  targetTempC,
  heatLevel,
  isStirring,
  simSummary,
  physics,
  cameraPreset,
  cameraNonce,
  pourEvent,
  selectedPartKey,
  onAddReagent,
  onAddWaterMl,
  onSetBurnerTier,
  onSetBeakerCapacityMl,
  onSetTargetTempC,
  onToggleStir,
  onCoolDown,
  onResetLab,
  onReplaceBeaker,
  onEmptyLab,
  onWipeSpill,
  onSetPhysicsTimeScale,
  onCameraPreset,
  onRunExperiment,
  onPartClick,
  onSpeakReaction,
}) => {
  const [playMode, setPlayMode] = useState<LabPlayMode>('orbit');
  const [fpMenuOpen, setFpMenuOpen] = useState(false);
  const [fpMenuTab, setFpMenuTab] = useState<FullMenuTab>('controls');
  const [shiftLockEnabled, setShiftLockEnabled] = useState(false);
  const [shiftLockNonce, setShiftLockNonce] = useState(0);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [waterPourMl, setWaterPourMl] = useState<number>(250);
  const [tempDraft, setTempDraft] = useState<string>(String(Math.round(targetTempC)));
  const [isEditingTemp, setIsEditingTemp] = useState(false);

  const displayedTempInput = isEditingTemp ? tempDraft : String(Math.round(targetTempC));

  const commitTempString = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isNaN(parsed) && raw.trim() !== '' && raw.trim() !== '-') {
      const clamped = Math.max(-270, Math.min(4000, Math.round(parsed)));
      onSetTargetTempC(clamped);
      setTempDraft(String(clamped));
    } else {
      setTempDraft(String(Math.round(targetTempC)));
    }
    setIsEditingTemp(false);
  };
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('telemetry');
  const [reagentQuery, setReagentQuery] = useState('');
  const [reagentCategory, setReagentCategory] = useState<ReagentCategory | 'all' | 'liquids' | 'hazardous'>('all');
  const [expQuery, setExpQuery] = useState('');

  useEffect(() => {
    if (playMode !== 'first-person') {
      setFpMenuOpen(false);
      setShiftLockEnabled(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyM') {
        e.preventDefault();
        setFpMenuOpen((prev) => {
          const next = !prev;
          if (next) {
            setShiftLockEnabled(false);
            if (document.pointerLockElement) {
              document.exitPointerLock?.();
            }
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playMode]);

  const toggleShiftLock = () => {
    setShiftLockEnabled((prev) => {
      const next = !prev;
      if (next) {
        setFpMenuOpen(false);
        setShiftLockNonce((n) => n + 1);
      }
      return next;
    });
  };

  const openFpFullMenu = (tab: FullMenuTab) => {
    setShiftLockEnabled(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setFpMenuTab(tab);
    setFpMenuOpen(true);
  };

  const liquidReagentCount = useMemo(
    () => REAGENTS.filter((r) => r.state === 'suyuq' || r.state === 'eritma').length,
    [],
  );

  const hazardousReagentCount = useMemo(
    () => REAGENTS.filter((r) => Boolean(r.hazard)).length,
    [],
  );

  const quickReagents = useMemo(() => {
    const ids = ['h2o', 'k_m', 'na_m', 'h2o2', 'ki', 'hcl', 'naoh', 'ln2'];
    return ids.map((id) => REAGENT_BY_ID.get(id)).filter((r): r is ReagentData => Boolean(r));
  }, []);

  const filteredReagents = useMemo(() => {
    const q = reagentQuery.trim().toLowerCase();
    return REAGENTS.filter((r) => {
      const catOk =
        reagentCategory === 'all'
          ? true
          : reagentCategory === 'liquids'
            ? r.state === 'suyuq' || r.state === 'eritma'
            : reagentCategory === 'hazardous'
              ? Boolean(r.hazard)
              : r.category === reagentCategory;
      const txtOk =
        !q ||
        r.nameUz.toLowerCase().includes(q) ||
        r.formula.toLowerCase().includes(q) ||
        r.descriptionUz.toLowerCase().includes(q);
      return catOk && txtOk;
    });
  }, [reagentQuery, reagentCategory]);

  const filteredExperiments = useMemo(() => {
    const q = expQuery.trim().toLowerCase();
    return EXPERIMENT_PRESETS.filter(
      (ex) =>
        !q ||
        ex.titleUz.toLowerCase().includes(q) ||
        ex.equation.toLowerCase().includes(q) ||
        ex.categoryUz.toLowerCase().includes(q),
    );
  }, [expQuery]);

  const groupedAdded = useMemo(() => {
    const map = new Map<string, { reagent: ReagentData; totalGrams: number; dissolvedFraction: number }>();
    for (const item of addedReagents) {
      const reagent = REAGENT_BY_ID.get(item.reagentId);
      if (!reagent) continue;
      const existing = map.get(item.reagentId);
      if (existing) {
        existing.totalGrams += item.amountGrams;
        existing.dissolvedFraction = Math.min(existing.dissolvedFraction, item.dissolvedFraction);
      } else {
        map.set(item.reagentId, {
          reagent,
          totalGrams: item.amountGrams,
          dissolvedFraction: item.dissolvedFraction,
        });
      }
    }
    return Array.from(map.values());
  }, [addedReagents]);

  const reagentCategories = Object.keys(REAGENT_CATEGORY_LABELS_UZ) as ReagentCategory[];
  const tempKelvin = (temperatureC + 273.15).toFixed(1);

  const activeHazard = useMemo(() => {
    const rank = (lvl?: string) => (lvl === 'vigorous' ? 3 : lvl === 'danger' ? 2 : lvl === 'caution' ? 1 : 0);
    let bestLevel = simSummary.reaction.hazardLevel || 'none';
    let bestTitle = simSummary.reaction.hazardBadgeUz || '';
    let bestDetail = simSummary.reaction.exothermicDeltaC !== 0
      ? `Reaksiya issiqlik o‘zgarishi: ${simSummary.reaction.exothermicDeltaC > 0 ? '+' : ''}${simSummary.reaction.exothermicDeltaC} °C`
      : '';

    for (const { reagent } of groupedAdded) {
      if (reagent.hazard && rank(reagent.hazard.level) > rank(bestLevel)) {
        bestLevel = reagent.hazard.level;
        if (!bestTitle) bestTitle = `${reagent.formula}: ${reagent.hazard.labelUz}`;
        if (!bestDetail) bestDetail = reagent.descriptionUz;
      } else if (reagent.hazard && !bestTitle) {
        bestLevel = reagent.hazard.level;
        bestTitle = `${reagent.formula}: ${reagent.hazard.labelUz}`;
        bestDetail = reagent.descriptionUz;
      }
    }

    if (bestLevel === 'none' || !bestTitle) return null;
    return { level: bestLevel, title: bestTitle, detail: bestDetail };
  }, [simSummary.reaction, groupedAdded]);

  const renderTelemetryContent = () => (
    <div className="flex flex-col gap-3.5">
      {/* Active Reaction Card */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-4">
        {activeHazard && (
          <div
            className={`mb-2.5 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
              activeHazard.level === 'vigorous'
                ? 'border-orange-500/60 bg-orange-500/15 text-orange-200'
                : activeHazard.level === 'danger'
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
            }`}
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="min-w-0">
              <div>{activeHazard.title}</div>
              {activeHazard.detail && (
                <div className="mt-0.5 font-normal opacity-90">{activeHazard.detail}</div>
              )}
            </div>
          </div>
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="text-xs font-medium text-sky-400">
              Faol kimyoviy jarayon
            </span>
            <h2 className="mt-0.5 font-display text-base font-bold text-slate-100">
              {simSummary.reaction.titleUz}
            </h2>
          </div>
          <button
            type="button"
            onClick={onSpeakReaction}
            title="Jarayonni audioda tinglash"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-sky-300 transition-all hover:border-sky-400 hover:text-white active:scale-95 shrink-0"
          >
            <Volume2 className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-slate-800 bg-[#080E1C] px-3 py-2 font-mono text-xs text-amber-300">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/20"
            style={{ backgroundColor: simSummary.reaction.liquidColorHex }}
          />
          <span className="truncate">{simSummary.reaction.equation}</span>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
          {simSummary.reaction.explanationUz}
        </p>
      </div>

      {/* Atmospheric Water Cycle, Evaporation & Overflow Physics Card */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <CloudRain className="h-4 w-4 text-sky-400" />
            <span>Bug‘lanish va kondensatsiya</span>
          </div>
          <span
            className={`font-mono text-[11px] font-semibold ${
              physics.phase === 'overflowing'
                ? 'text-rose-400'
                : physics.phase === 'condensing'
                  ? 'text-cyan-300'
                  : physics.phase === 'evaporating'
                    ? 'text-amber-300'
                    : physics.phase === 'dry'
                      ? 'text-slate-400'
                      : 'text-emerald-400'
            }`}
          >
            {physics.phase === 'overflowing'
              ? 'Toshib to‘kildi!'
              : physics.phase === 'condensing'
                ? 'Qaytib tushmoqda'
                : physics.phase === 'evaporating'
                  ? 'Parlanmoqda...'
                  : physics.phase === 'dry'
                    ? 'Qurib tugadi'
                    : 'Barqaror'}
          </span>
        </div>

        {/* Beaker Fill Level Bar (250 ml / 500 ml / 1 L) + Ice +9% Expansion / Integrity */}
        <div className="mt-2.5">
          <div className="mb-1 flex justify-between text-[11px] text-slate-400">
            <span>
              {physics.beakerStatus === 'cracked'
                ? 'Stakan yorilgan!'
                : physics.beakerStatus === 'melted'
                  ? 'Shisha erib ketdi!'
                  : simSummary.isFrozen
                    ? 'Muz hajmi (+9% kengaygan)'
                    : 'Stakan hajmi'}
            </span>
            <span className="font-mono font-bold tabular-nums text-slate-200">
              {Math.round(simSummary.isFrozen ? physics.frozenExpansionMl : physics.beakerLiquidMl)} /{' '}
              {physics.maxBeakerMl === 1000 ? '1000 ml (1 L)' : `${physics.maxBeakerMl} ml`}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                physics.beakerStatus !== 'intact'
                  ? 'bg-rose-500'
                  : (simSummary.isFrozen ? physics.frozenExpansionMl : physics.beakerLiquidMl) >=
                      physics.maxBeakerMl - 5
                    ? 'bg-rose-400'
                    : simSummary.isFrozen
                      ? 'bg-cyan-300'
                      : 'bg-sky-400'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  ((simSummary.isFrozen ? physics.frozenExpansionMl : physics.beakerLiquidMl) /
                    physics.maxBeakerMl) *
                    100,
                )}%`,
              }}
            />
          </div>
          {physics.beakerStatus !== 'intact' && (
            <button
              type="button"
              onClick={onReplaceBeaker}
              className="mt-2 w-full rounded-lg border border-amber-400/50 bg-amber-500/15 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
            >
              Yangi shisha stakan qo‘yish
            </button>
          )}
        </div>

        {/* Vapor Cloud & 3-4 Min Condensation Countdown */}
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#080E1C] px-2.5 py-2 text-[11px]">
          <div>
            <div className="text-slate-400">Bug‘ buluti</div>
            <div className="font-mono font-bold tabular-nums text-sky-300">
              {Math.round(physics.evaporatedMl)} ml
            </div>
          </div>
          <div className="text-right">
            <div className="text-slate-400">Qaytib tushish (3–4 daq)</div>
            <div className="font-mono font-bold tabular-nums text-amber-300">
              {physics.evaporatedMl <= 0.5
                ? '—'
                : physics.phase === 'condensing'
                  ? 'Yomg‘ir...'
                  : `${String(Math.floor(physics.condensationRemainingSec / 60)).padStart(2, '0')}:${String(
                      Math.floor(physics.condensationRemainingSec % 60),
                    ).padStart(2, '0')}`}
            </div>
          </div>
        </div>

        {/* Time Scale & Spill Cleanup Row */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-slate-500">Tezlik:</span>
            {([1, 15, 30] as const).map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => onSetPhysicsTimeScale(scale)}
                className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                  physics.physicsTimeScale === scale
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {scale}×
              </button>
            ))}
          </div>

          {physics.spilledMl > 0.2 && (
            <button
              type="button"
              onClick={onWipeSpill}
              className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/25"
            >
              To‘kilgan ({Math.round(physics.spilledMl)} ml) · Artish
            </button>
          )}
        </div>
      </div>

      {/* Live Thermal Spectrum Bar (-270 °C to 4000 °C) */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">Termik rejim (-270..4000 °C)</span>
          <span className="font-mono font-bold tabular-nums text-white">
            {temperatureC.toFixed(1)} °C · {tempKelvin} K
          </span>
        </div>
        <div className="relative mt-2.5 h-2.5 w-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 via-40% to-rose-500">
          <div
            className="absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-950 bg-white shadow transition-all duration-150"
            style={{
              left: `${Math.max(1, Math.min(99, ((temperatureC + 270) / 4270) * 100))}%`,
            }}
          />
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[10px] tabular-nums text-slate-500">
          <span>-270°C</span>
          <span>0°C</span>
          <span>100°C</span>
          <span>2000°C</span>
          <span>4000°C</span>
        </div>
      </div>

      {/* Live pH Spectrum Scale (0..14) */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">Kislota-ishqor muvozanati (pH)</span>
          <span className="font-mono font-bold tabular-nums text-white">
            {simSummary.hasWater ? `pH ${simSummary.ph}` : '—'} ·{' '}
            {simSummary.ph < 6.5 ? 'Kislotali' : simSummary.ph > 7.5 ? 'Ishqoriy' : 'Neytral'}
          </span>
        </div>
        <div
          className="relative mt-2.5 h-2 w-full rounded-full"
          style={{
            background:
              'linear-gradient(90deg, #EF4444 0%, #F59E0B 28%, #22C55E 50%, #0EA5E9 72%, #8B5CF6 100%)',
          }}
        >
          {simSummary.hasWater && (
            <div
              className="absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-950 bg-white shadow transition-all duration-200"
              style={{ left: `${Math.max(2, Math.min(98, (simSummary.ph / 14) * 100))}%` }}
            />
          )}
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[10px] tabular-nums text-slate-500">
          <span>0 (Kislota)</span>
          <span>7 (Neytral)</span>
          <span>14 (Ishqor)</span>
        </div>
      </div>

      {/* Telemetry Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-slate-800 bg-[#0B1120] p-3">
          <div className="text-[11px] text-slate-400">Qaynash / Muzlash</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-100">
            {simSummary.hasWater ? `${simSummary.boilingPointC.toFixed(1)} / ${simSummary.freezingPointC.toFixed(1)} °C` : '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {!simSummary.hasWater
              ? 'Suyuqlik yo‘q'
              : simSummary.isFrozen
                ? 'Muzlagan / Qotgan'
                : simSummary.isBoiling
                  ? 'Qaynamoqda'
                  : 'Suyuq faza'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0B1120] p-3">
          <div className="text-[11px] text-slate-400">Gaz / Cho‘kma</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-slate-100">
            {simSummary.reaction.gasType !== 'none'
              ? simSummary.reaction.gasType === 'steam'
                ? 'Bug‘lanish'
                : `${simSummary.reaction.gasType} gazi`
              : 'Gaz yo‘q'}
          </div>
          <div className="truncate text-[11px] text-slate-500">
            {simSummary.reaction.precipitateNameUz || 'Cho‘kma yo‘q'}
          </div>
        </div>
      </div>

      {/* Stakan tarkibi (Dissolution progress) */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-300">
            Stakandagi moddalar ({groupedAdded.length})
          </h3>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {simSummary.totalSoluteGrams} g qattiq
          </span>
        </div>

        {groupedAdded.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
            Stakan bo‘sh. Suyuqliklar ({liquidReagentCount}) orqali istalgan suyuqlik quying yoki tayyor tajribani tanlang.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {groupedAdded.map(({ reagent, totalGrams, dissolvedFraction }) => {
              const pct = Math.round(dissolvedFraction * 100);
              const isLiq = reagent.state === 'suyuq' || reagent.state === 'eritma';
              return (
                <div key={reagent.id} className="rounded-lg border border-slate-800 bg-[#080E1C] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: reagent.solutionColorHex || reagent.colorHex }}
                      />
                      <span className="text-xs font-semibold text-slate-100">{reagent.nameUz}</span>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-400">
                      {reagent.formula} · {isLiq ? Math.round(totalGrams) : totalGrams} {isLiq ? 'ml' : 'g'}
                    </span>
                  </div>
                  {!isLiq && (
                    <div className="mt-2">
                      <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                        <span>Erish darajasi</span>
                        <span className="font-mono tabular-nums">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-sky-400 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Starter Experiment Callout */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <Sparkles className="h-4 w-4 text-amber-400" />
          3D Qismlarni Chap Tugma Bilan Bosing
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
          3D sahnadagi stakan, suyuqlik, tuz kristallari, alanga (gorelka), termometr yoki tayoqchaga chap
          tugma bilan bosing — tizim o‘zbek tilida audio tushuntirish beradi.
        </p>
      </div>
    </div>
  );

  const renderReagentsContent = () => (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={reagentQuery}
          onChange={(e) => setReagentQuery(e.target.value)}
          placeholder="Reaktiv qidirish: NaCl, CuSO4, Kislota..."
          className="w-full rounded-lg border border-slate-700 bg-[#0B1120] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setReagentCategory('all')}
          className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
            reagentCategory === 'all' ? 'bg-sky-500 text-slate-950' : 'bg-[#0B1120] text-slate-400 hover:text-white'
          }`}
        >
          Barchasi ({REAGENTS.length})
        </button>
        <button
          type="button"
          onClick={() => setReagentCategory('liquids')}
          className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
            reagentCategory === 'liquids'
              ? 'bg-cyan-400 text-slate-950'
              : 'bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
          }`}
        >
          Suyuqliklar ({liquidReagentCount})
        </button>
        <button
          type="button"
          onClick={() => setReagentCategory('hazardous')}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
            reagentCategory === 'hazardous'
              ? 'bg-orange-500 text-slate-950'
              : 'bg-orange-500/15 text-orange-300 hover:bg-orange-500/25'
          }`}
        >
          <AlertTriangle className="h-3 w-3" />
          Xavfli / Shiddatli ({hazardousReagentCount})
        </button>
        {reagentCategories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setReagentCategory(cat)}
            className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              reagentCategory === cat ? 'bg-sky-500 text-slate-950' : 'bg-[#0B1120] text-slate-400 hover:text-white'
            }`}
          >
            {REAGENT_CATEGORY_LABELS_UZ[cat]}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        {filteredReagents.map((r) => {
          const hz = r.hazard ?? null;
          const hzHeaderClass =
            hz?.level === 'vigorous'
              ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
              : hz?.level === 'danger'
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                : 'border-amber-500/35 bg-amber-500/12 text-amber-200';
          return (
            <div
              key={r.id}
              className={`overflow-hidden rounded-lg border bg-[#0B1120] transition-colors ${
                hz?.level === 'vigorous'
                  ? 'border-orange-500/50 hover:border-orange-400'
                  : hz?.level === 'danger'
                    ? 'border-rose-500/45 hover:border-rose-400'
                    : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              {hz && (
                <div
                  title={r.descriptionUz}
                  className={`flex items-center justify-between gap-2 border-b px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${hzHeaderClass}`}
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    {hz.symbol === 'cryo' ? (
                      <Snowflake className="h-3 w-3 shrink-0 text-cyan-300" />
                    ) : hz.symbol === 'flame' ? (
                      <Flame className="h-3 w-3 shrink-0 text-orange-300" />
                    ) : hz.symbol === 'burst' || hz.level === 'vigorous' ? (
                      <Zap className="h-3 w-3 shrink-0 text-amber-300" />
                    ) : (
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                    )}
                    <span className="truncate">{hz.labelUz}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[9px] opacity-85">
                    {hz.level === 'vigorous' ? 'SHIDDATLI' : hz.level === 'danger' ? 'XAVFLI' : 'DIQQAT'}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 p-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: r.solutionColorHex || r.colorHex }}
                    />
                    <span className="truncate text-xs font-semibold text-slate-100">{r.nameUz}</span>
                    <span className="font-mono text-[11px] text-sky-400 shrink-0">{r.formula}</span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-slate-400">
                    {r.descriptionUz}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAddReagent(r)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    hz?.level === 'vigorous'
                      ? 'bg-orange-500 text-slate-950 hover:bg-orange-400'
                      : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                  }`}
                >
                  <Droplets className="h-3 w-3" />
                  Quyish
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderExperimentsContent = () => (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={expQuery}
          onChange={(e) => setExpQuery(e.target.value)}
          placeholder="Tajriba qidirish: tuz, oltin yomg‘ir, gaz..."
          className="w-full rounded-lg border border-slate-700 bg-[#0B1120] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-2.5">
        {filteredExperiments.map((ex) => (
          <div key={ex.id} className="rounded-xl border border-slate-800 bg-[#0B1120] p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-sky-400">
                  {ex.categoryUz} · {ex.difficulty}
                </span>
                <h3 className="mt-0.5 text-xs font-bold text-slate-100">{ex.titleUz}</h3>
              </div>
            </div>
            <div className="mt-2 rounded bg-[#080E1C] px-2 py-1 font-mono text-[11px] text-amber-300">
              {ex.equation}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{ex.explanationUz}</p>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-slate-500">
                Maqsad: {ex.targetTempC} °C
              </span>
              <button
                type="button"
                onClick={() => onRunExperiment(ex)}
                className="inline-flex items-center gap-1 rounded-md bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
              >
                <Play className="h-3 w-3" />
                3D da boshlash
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderControlsMenuContent = () => (
    <div className="flex flex-col gap-3.5">
      {/* Quick Reagents */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">Tezkor moddalar</span>
          <button
            type="button"
            onClick={() => setFpMenuTab('reagents')}
            className="text-[11px] font-semibold text-sky-400 hover:text-sky-300"
          >
            Barcha {REAGENTS.length} reaktiv →
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {quickReagents.map((r) => {
            const hz = r.hazard ?? null;
            return (
              <button
                key={r.id}
                type="button"
                title={hz ? `${hz.labelUz} — ${r.nameUz}` : r.nameUz}
                onClick={() => onAddReagent(r)}
                className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  hz?.level === 'vigorous'
                    ? 'border-orange-500/60 bg-orange-950/35 text-orange-100 hover:border-orange-400'
                    : hz?.level === 'danger'
                      ? 'border-rose-500/50 bg-rose-950/30 text-rose-100 hover:border-rose-400'
                      : 'border-slate-700 bg-[#080E1C] text-slate-200 hover:border-sky-400 hover:text-white'
                }`}
              >
                {hz && (
                  <AlertTriangle
                    className={`h-3 w-3 shrink-0 ${
                      hz.level === 'vigorous' ? 'text-orange-400' : 'text-amber-400'
                    }`}
                  />
                )}
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: r.solutionColorHex || r.colorHex }}
                />
                <span>+ {r.formula}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Suv qo'shish (100 ml - 1 L) */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
            <Droplets className="h-3.5 w-3.5" />
            Suv qo‘shish (100 ml – 1 L)
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-white">
            {waterPourMl === 1000 ? '1 L (1000 ml)' : `${waterPourMl} ml`}
          </span>
        </div>
        <input
          type="range"
          min={100}
          max={1000}
          step={50}
          value={waterPourMl}
          onChange={(e) => setWaterPourMl(Number(e.target.value))}
          className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400"
        />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {([100, 250, 500, 750, 1000] as const).map((ml) => (
              <button
                key={ml}
                type="button"
                onClick={() => setWaterPourMl(ml)}
                className={`rounded px-2 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  waterPourMl === ml ? 'bg-cyan-400 text-slate-950' : 'bg-[#080E1C] text-slate-400 hover:text-white'
                }`}
              >
                {ml === 1000 ? '1 L' : `${ml}`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onAddWaterMl(waterPourMl)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 whitespace-nowrap shrink-0"
          >
            + {waterPourMl === 1000 ? '1 L' : `${waterPourMl} ml`} quyish
          </button>
        </div>
      </div>

      {/* Idish hajmi & Gorelka quvvati */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="mb-2.5">
          <div className="mb-1.5 text-xs font-semibold text-slate-200">Stakan (Idish) sig‘imi</div>
          <div className="grid grid-cols-3 gap-1.5">
            {([250, 500, 1000] as BeakerCapacityMl[]).map((cap) => (
              <button
                key={cap}
                type="button"
                onClick={() => onSetBeakerCapacityMl(cap)}
                className={`rounded-lg border py-1.5 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  physics.beakerCapacityMl === cap
                    ? 'border-sky-400 bg-sky-500 text-slate-950'
                    : 'border-slate-700 bg-[#080E1C] text-slate-300 hover:border-slate-500'
                }`}
              >
                {cap === 1000 ? '1 L (1000 ml)' : `${cap} ml`}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-semibold text-slate-200">Gorelka quvvati</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'standard', label: 'Standart 1×' },
                { id: 'turbo', label: 'Turbo 2.2×' },
                { id: 'plasma', label: 'Plazma 4.5×' },
              ] as { id: BurnerTier; label: string }[]
            ).map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => onSetBurnerTier(tier.id)}
                className={`rounded-lg border py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  physics.burnerTier === tier.id
                    ? tier.id === 'plasma'
                      ? 'border-violet-400 bg-violet-500 text-white'
                      : tier.id === 'turbo'
                        ? 'border-amber-400 bg-amber-500 text-slate-950'
                        : 'border-sky-400 bg-sky-500 text-slate-950'
                    : 'border-slate-700 bg-[#080E1C] text-slate-300 hover:border-slate-500'
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Harorat boshqaruvi (-270 .. 4000 °C) */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Flame className={`h-3.5 w-3.5 ${targetTempC < 18 ? 'text-cyan-400' : targetTempC > 26 ? 'text-amber-400' : 'text-slate-500'}`} />
            Gorelka harorati (-270..4000 °C)
          </span>
          <div className="flex items-center rounded-lg border border-slate-700 bg-[#080E1C] px-2 py-0.5">
            <input
              type="number"
              min={-270}
              max={4000}
              value={displayedTempInput}
              onFocus={() => {
                setIsEditingTemp(true);
                setTempDraft(String(Math.round(targetTempC)));
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setTempDraft(raw);
                const parsed = Number(raw);
                if (!Number.isNaN(parsed) && raw.trim() !== '' && raw.trim() !== '-') {
                  if (parsed >= -270 && parsed <= 4000) {
                    onSetTargetTempC(Math.round(parsed));
                  }
                }
              }}
              onBlur={(e) => commitTempString(e.target.value)}
              className="w-16 bg-transparent text-right font-mono text-xs font-bold tabular-nums text-white focus:outline-none"
            />
            <span className="ml-1 font-mono text-[11px] text-slate-400">°C</span>
          </div>
        </div>

        <input
          type="range"
          min={-270}
          max={4000}
          step={1}
          value={targetTempC}
          onChange={(e) => {
            const val = Number(e.target.value);
            onSetTargetTempC(val);
            setTempDraft(String(val));
          }}
          className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-amber-400"
        />

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {[
            { temp: -270, label: '-270°C' },
            { temp: 0, label: '0°C' },
            { temp: 24, label: '24°C' },
            { temp: 100, label: '100°C' },
            { temp: 1000, label: '1000°C' },
            { temp: 4000, label: '4000°C' },
          ].map((preset) => (
            <button
              key={preset.temp}
              type="button"
              onClick={() => {
                onSetTargetTempC(preset.temp);
                setTempDraft(String(preset.temp));
              }}
              className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                targetTempC === preset.temp
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-slate-700 bg-[#080E1C] text-slate-300 hover:border-slate-500'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lab Utility Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onToggleStir}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            isStirring ? 'border-sky-400 bg-sky-500 text-slate-950' : 'border-slate-700 bg-[#0B1120] text-slate-200 hover:border-slate-500'
          }`}
        >
          <Waves className="h-3.5 w-3.5" />
          {isStirring ? 'Aralashtirilmoqda' : 'Aralashtirish'}
        </button>

        <button
          type="button"
          onClick={onCoolDown}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400 whitespace-nowrap shrink-0"
        >
          <Snowflake className="h-3.5 w-3.5 text-sky-400" />
          Sovutish (24°C)
        </button>

        <button
          type="button"
          onClick={onResetLab}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Suv (Reset)
        </button>

        <button
          type="button"
          onClick={onEmptyLab}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-rose-400 hover:text-rose-300 whitespace-nowrap shrink-0"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Bo‘shatish
        </button>

        {physics.spilledMl > 0.2 && (
          <button
            type="button"
            onClick={onWipeSpill}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/25"
          >
            Yerga to‘kilgan suvni artish ({Math.round(physics.spilledMl)} ml)
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex h-[calc(100vh-64px)] w-full max-w-[1600px] flex-col gap-3 px-3 py-3 sm:px-5 lg:flex-row">
      {/* Main 3D Stage (Expands to full width in First-Person Player mode) */}
      <div className="relative flex min-h-[430px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#080E1C]">
        {/* Top-left live header inside canvas (solid dark surface for crisp contrast over outdoor sky) */}
        <div className="pointer-events-auto absolute left-4 top-4 z-10 flex flex-col gap-1 rounded-lg border border-slate-700/80 bg-[#0F172A]/92 px-3.5 py-2 shadow-lg">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-base font-bold tracking-tight text-slate-100 sm:text-lg">
              3D Virtual Kimyo Laboratoriyasi
            </span>
          </div>
          <p className="font-mono text-xs tabular-nums text-slate-300">
            {temperatureC.toFixed(1)} °C · {tempKelvin} K ·{' '}
            {simSummary.isFrozen
              ? `Muz (+9%): ${Math.round(physics.frozenExpansionMl)}/${physics.maxBeakerMl === 1000 ? '1 L' : `${physics.maxBeakerMl} ml`}`
              : `Stakan: ${Math.round(physics.beakerLiquidMl)}/${physics.maxBeakerMl === 1000 ? '1 L' : `${physics.maxBeakerMl} ml`}`}
            {physics.evaporatedMl > 0.5 ? ` · Bug‘: ${Math.round(physics.evaporatedMl)} ml` : ''}
            {physics.spilledMl > 0.5 ? ` · Yerga to‘kilgan: ${Math.round(physics.spilledMl)} ml` : ''}
          </p>
          {physics.beakerStatus !== 'intact' && (
            <div className="mt-1 flex flex-wrap items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-xs">
              <span className="font-semibold text-rose-200">
                {physics.beakerStatus === 'cracked'
                  ? 'Muz hajmi ortib shisha yorildi!'
                  : 'Ekstremal haroratdan shisha erib ketdi!'}
              </span>
              <button
                type="button"
                onClick={onReplaceBeaker}
                className="rounded bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 transition-colors hover:bg-amber-300 whitespace-nowrap shrink-0"
              >
                Yangi stakan qo‘yish
              </button>
            </div>
          )}
        </div>

        {/* Top-Center Hazard Warning Banner directly above the 3D Beaker */}
        {activeHazard && physics.beakerStatus === 'intact' && (
          <div
            className={`pointer-events-none absolute left-1/2 top-4 z-20 hidden max-w-md -translate-x-1/2 items-center gap-2.5 rounded-xl border px-3.5 py-2 shadow-xl md:flex ${
              activeHazard.level === 'vigorous'
                ? 'border-orange-500/80 bg-[#1F1209]/95 text-orange-100'
                : activeHazard.level === 'danger'
                  ? 'border-rose-500/80 bg-[#1F0F16]/95 text-rose-100'
                  : 'border-amber-500/75 bg-[#1B170A]/95 text-amber-100'
            }`}
          >
            {activeHazard.level === 'vigorous' ? (
              <Zap className="h-4 w-4 shrink-0 text-orange-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-bold tracking-tight">
                {activeHazard.title}
              </div>
              {activeHazard.detail && (
                <div className="truncate text-[11px] opacity-85">{activeHazard.detail}</div>
              )}
            </div>
            {simSummary.reaction.exothermicDeltaC !== 0 && (
              <span className="shrink-0 rounded bg-black/40 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                {simSummary.reaction.exothermicDeltaC > 0 ? '+' : ''}
                {simSummary.reaction.exothermicDeltaC}°C
              </span>
            )}
          </div>
        )}

        {/* Top-right 2-Option Mode Switcher + Camera Presets */}
        <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center justify-end gap-2">
          {/* 2 Options: 1) Klassik ko'rinish (Orbit) | 2) Birinchi shaxs (O'yinchi) */}
          <div className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0F172A]/95 p-1 shadow-lg">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setPlayMode('orbit');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                playMode === 'orbit'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>1. Klassik</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setPlayMode('first-person');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                playMode === 'first-person'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Footprints className="h-3.5 w-3.5" />
              <span>2. O‘yinchi (FPS)</span>
            </button>
          </div>

          {playMode === 'orbit' && (
            <div className="hidden items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0F172A]/95 p-1 shadow-lg sm:flex">
              <Camera className="mx-1.5 h-3.5 w-3.5 text-slate-400" />
              {(
                [
                  { id: 'default', label: 'Umumiy' },
                  { id: 'closeup', label: 'Stakan' },
                  { id: 'top', label: 'Yuqori' },
                  { id: 'burner', label: 'Gorelka' },
                ] as { id: LabCameraPreset; label: string }[]
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onCameraPreset(cam.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    cameraPreset === cam.id
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Interactive Three.js Canvas */}
        <div className="h-full w-full flex-1">
          <Lab3DScene
            addedReagents={addedReagents}
            temperatureC={temperatureC}
            targetTempC={targetTempC}
            heatLevel={heatLevel}
            isStirring={isStirring}
            simSummary={simSummary}
            physics={physics}
            cameraPreset={cameraPreset}
            cameraNonce={cameraNonce}
            pourEvent={pourEvent}
            selectedPartKey={selectedPartKey}
            playMode={playMode}
            shiftLockEnabled={shiftLockEnabled}
            shiftLockNonce={shiftLockNonce}
            onShiftLockChange={(enabled) => {
              setShiftLockEnabled(enabled);
              if (enabled) {
                setFpMenuOpen(false);
                setShiftLockNonce((n) => n + 1);
              }
            }}
            onPartClick={onPartClick}
          />
        </div>

        {/* OPTION 2 (FIRST-PERSON): Bottom-Left Player Controls Hint & Shift Lock Toggle */}
        {playMode === 'first-person' && (
          <div className="pointer-events-auto absolute bottom-4 left-4 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700/80 bg-[#0F172A]/92 px-3 py-2 text-xs text-slate-200 shadow-lg">
            <span className="font-mono text-[11px] text-slate-300">
              W A S D · Yurish · Ctrl · Yugurish · Space · Sakrash · Shift · Shift Lock · M · Menyu
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                toggleShiftLock();
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                shiftLockEnabled
                  ? 'border border-emerald-400/60 bg-emerald-400 text-slate-950'
                  : 'border border-slate-600 bg-[#080E1C] text-slate-200 hover:border-emerald-400 hover:text-white'
              }`}
            >
              {shiftLockEnabled ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {shiftLockEnabled ? 'Shift Lock: YONIQ (Shift)' : 'Shift Lock: O‘CHIQ (Shift)'}
            </button>
          </div>
        )}

        {/* OPTION 2 (FIRST-PERSON): Right-Side Shortcut Rail -> Click opens Full Menu */}
        {playMode === 'first-person' && !fpMenuOpen && (
          <div className="pointer-events-auto absolute right-4 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A]/95 p-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => openFpFullMenu('controls')}
              title="To‘liq menyuni ochish (M)"
              className="flex flex-col items-center gap-0.5 rounded-lg bg-sky-500 px-2.5 py-2 text-[10px] font-bold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Menyu</span>
            </button>

            <button
              type="button"
              onClick={() => openFpFullMenu('controls')}
              title="Suv qo‘shish va Idish hajmi"
              className="flex flex-col items-center gap-0.5 rounded-lg border border-slate-800 bg-[#080E1C] px-2.5 py-2 text-[10px] font-medium text-cyan-300 transition-colors hover:border-cyan-400 whitespace-nowrap shrink-0"
            >
              <Droplets className="h-4 w-4" />
              <span>Suv</span>
            </button>

            <button
              type="button"
              onClick={() => openFpFullMenu('controls')}
              title="Gorelka harorati va quvvati"
              className="flex flex-col items-center gap-0.5 rounded-lg border border-slate-800 bg-[#080E1C] px-2.5 py-2 text-[10px] font-medium text-amber-300 transition-colors hover:border-amber-400 whitespace-nowrap shrink-0"
            >
              <Flame className="h-4 w-4" />
              <span>Gorelka</span>
            </button>

            <button
              type="button"
              onClick={() => openFpFullMenu('reagents')}
              title="Barcha reaktivlar va suyuqliklar"
              className="flex flex-col items-center gap-0.5 rounded-lg border border-slate-800 bg-[#080E1C] px-2.5 py-2 text-[10px] font-medium text-slate-200 transition-colors hover:border-sky-400 whitespace-nowrap shrink-0"
            >
              <Beaker className="h-4 w-4" />
              <span>Modda</span>
            </button>

            <button
              type="button"
              onClick={() => openFpFullMenu('experiments')}
              title="Tayyor kimyoviy tajribalar"
              className="flex flex-col items-center gap-0.5 rounded-lg border border-slate-800 bg-[#080E1C] px-2.5 py-2 text-[10px] font-medium text-slate-200 transition-colors hover:border-sky-400 whitespace-nowrap shrink-0"
            >
              <FlaskConical className="h-4 w-4" />
              <span>Tajriba</span>
            </button>

            <button
              type="button"
              onClick={() => openFpFullMenu('telemetry')}
              title="Jarayon va laboratoriya ko‘rsatkichlari"
              className="flex flex-col items-center gap-0.5 rounded-lg border border-slate-800 bg-[#080E1C] px-2.5 py-2 text-[10px] font-medium text-slate-200 transition-colors hover:border-sky-400 whitespace-nowrap shrink-0"
            >
              <Thermometer className="h-4 w-4" />
              <span>Jarayon</span>
            </button>
          </div>
        )}

        {/* OPTION 2 (FIRST-PERSON): Full Menu Panel triggered from Right-Side Shortcuts */}
        <AnimatePresence>
          {playMode === 'first-person' && fpMenuOpen && (
            <motion.div
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto absolute bottom-4 right-4 top-16 z-30 flex w-[calc(100%-2rem)] max-w-[440px] flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#111827] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#0B1120] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4 text-sky-400" />
                  <h2 className="font-display text-sm font-bold text-white">
                    To‘liq laboratoriya menyusi
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setFpMenuOpen(false)}
                  title="Menyuni yopish (M)"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-300 transition-colors hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 border-b border-slate-800 bg-[#0B1120] p-1">
                {(
                  [
                    { id: 'controls', label: 'Boshqaruv', icon: SlidersHorizontal },
                    { id: 'telemetry', label: 'Jarayon', icon: Thermometer },
                    { id: 'reagents', label: 'Modda', icon: Beaker },
                    { id: 'experiments', label: 'Tajriba', icon: FlaskConical },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = fpMenuTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setFpMenuTab(t.id)}
                      className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {fpMenuTab === 'controls' && renderControlsMenuContent()}
                {fpMenuTab === 'telemetry' && renderTelemetryContent()}
                {fpMenuTab === 'reagents' && renderReagentsContent()}
                {fpMenuTab === 'experiments' && renderExperimentsContent()}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* OPTION 1 (KLASSIK ORBIT): Collapsible Bottom Control Dock */}
        {playMode === 'orbit' && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex w-[96%] max-w-4xl -translate-x-1/2 flex-col items-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F172A]/95 px-3 py-1 text-[11px] font-medium text-slate-300 shadow transition-colors hover:border-slate-500 hover:text-white active:scale-95 whitespace-nowrap shrink-0"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {dockCollapsed ? 'Laboratoriya boshqaruvini ochish' : 'Boshqaruv panelini yig‘ish'}
          </button>

          <AnimatePresence initial={false}>
            {!dockCollapsed && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-auto flex w-full flex-col gap-2.5 rounded-xl border border-slate-700/80 bg-[#0F172A]/95 px-3.5 py-3 shadow-2xl"
              >
                {/* Row 1: Quick Pour Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {quickReagents.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onAddReagent(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#080E1C] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-all hover:-translate-y-0.5 hover:border-sky-400 hover:text-white active:scale-95 whitespace-nowrap shrink-0"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: r.solutionColorHex || r.colorHex }}
                        />
                        <span>+ {r.formula}</span>
                        <span className="hidden text-slate-400 sm:inline">({r.nameUz.split(' ')[0]})</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerTab('reagents');
                        setReagentCategory('liquids');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 transition-all hover:bg-cyan-500/25 active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <Droplets className="h-3.5 w-3.5" />
                      Suyuqliklar ({liquidReagentCount})
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDrawerTab('reagents');
                        setReagentCategory('all');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 transition-all hover:bg-sky-500/25 active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Barcha {REAGENTS.length} reaktiv
                    </button>
                  </div>
                </div>

                {/* Row 1b: Water Pouring (100 ml - 1 L), Beaker Size & Burner Power Tier */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
                  {/* Suv qo'shish (100 ml .. 1 L) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 whitespace-nowrap shrink-0">
                      <Droplets className="h-3.5 w-3.5" />
                      Suv qo‘shish:
                    </span>
                    <input
                      type="range"
                      min={100}
                      max={1000}
                      step={50}
                      value={waterPourMl}
                      onChange={(e) => setWaterPourMl(Number(e.target.value))}
                      aria-label="Suv miqdori (100 ml dan 1 litrgacha)"
                      className="h-1.5 w-20 cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400 sm:w-24"
                    />
                    <div className="flex items-center gap-1">
                      {([100, 250, 500, 1000] as const).map((ml) => (
                        <button
                          key={ml}
                          type="button"
                          onClick={() => setWaterPourMl(ml)}
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            waterPourMl === ml
                              ? 'bg-cyan-400 text-slate-950'
                              : 'bg-[#080E1C] text-slate-400 hover:text-white'
                          }`}
                        >
                          {ml === 1000 ? '1L' : `${ml}`}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddWaterMl(waterPourMl)}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition-all hover:bg-cyan-400 active:scale-95 whitespace-nowrap shrink-0"
                    >
                      + {waterPourMl === 1000 ? '1 L' : `${waterPourMl} ml`} quyish
                    </button>
                  </div>

                  {/* Idish hajmi & Gorelka quvvati */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">Idish:</span>
                      {([250, 500, 1000] as BeakerCapacityMl[]).map((cap) => (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => onSetBeakerCapacityMl(cap)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            physics.beakerCapacityMl === cap
                              ? 'border-sky-400 bg-sky-500 text-slate-950'
                              : 'border-slate-700 bg-[#080E1C] text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {cap === 1000 ? '1 L' : `${cap} ml`}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">Gorelka:</span>
                      {(
                        [
                          { id: 'standard', label: 'Standart' },
                          { id: 'turbo', label: 'Turbo 2.2×' },
                          { id: 'plasma', label: 'Plazma 4.5×' },
                        ] as { id: BurnerTier; label: string }[]
                      ).map((tier) => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => onSetBurnerTier(tier.id)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            physics.burnerTier === tier.id
                              ? tier.id === 'plasma'
                                ? 'border-violet-400 bg-violet-500 text-white'
                                : tier.id === 'turbo'
                                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                                  : 'border-sky-400 bg-sky-500 text-slate-950'
                              : 'border-slate-700 bg-[#080E1C] text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {tier.label}
                        </button>
                      ))}
                    </div>

                    {physics.spilledMl > 0.2 && (
                      <button
                        type="button"
                        onClick={onWipeSpill}
                        className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 whitespace-nowrap shrink-0"
                      >
                        Yerni artish ({Math.round(physics.spilledMl)} ml)
                      </button>
                    )}
                  </div>
                </div>

              {/* Row 2: Precision Burner Thermal Controller (-270 °C .. 4000 °C) */}
              <div className="flex flex-col gap-2 border-t border-slate-800 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-[240px] flex-1 items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 whitespace-nowrap shrink-0">
                      <Flame className={`h-3.5 w-3.5 ${targetTempC < 18 ? 'text-cyan-400' : targetTempC > 26 ? 'text-amber-400' : 'text-slate-500'}`} />
                      Gorelka (°C):
                    </span>

                    <input
                      type="range"
                      min={-270}
                      max={4000}
                      step={1}
                      value={targetTempC}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onSetTargetTempC(val);
                        setTempDraft(String(val));
                      }}
                      aria-label="Gorelka harorati (-270 dan 4000 gacha)"
                      className="h-2 min-w-[120px] flex-1 cursor-pointer appearance-none rounded-lg bg-slate-800 accent-amber-400"
                    />

                    <div className="flex items-center rounded-lg border border-slate-700 bg-[#080E1C] px-2 py-1 focus-within:border-sky-400">
                      <input
                        type="number"
                        min={-270}
                        max={4000}
                        value={displayedTempInput}
                        onFocus={() => {
                          setIsEditingTemp(true);
                          setTempDraft(String(Math.round(targetTempC)));
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setTempDraft(raw);
                          const parsed = Number(raw);
                          if (!Number.isNaN(parsed) && raw.trim() !== '' && raw.trim() !== '-') {
                            if (parsed >= -270 && parsed <= 4000) {
                              onSetTargetTempC(Math.round(parsed));
                            }
                          }
                        }}
                        onBlur={(e) => commitTempString(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitTempString((e.target as HTMLInputElement).value);
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        aria-label="Aniq harorat kiritish (-270 dan 4000 °C gacha)"
                        className="w-16 bg-transparent text-right font-mono text-xs font-bold tabular-nums text-white focus:outline-none"
                      />
                      <span className="ml-1 font-mono text-[11px] text-slate-400">°C</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleStir}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isStirring
                          ? 'border-sky-400 bg-sky-500 text-slate-950 font-semibold'
                          : 'border-slate-700 bg-[#080E1C] text-slate-200 hover:border-slate-500'
                      }`}
                    >
                      <Waves className="h-3.5 w-3.5" />
                      {isStirring ? 'Aralashtirilmoqda' : 'Aralashtirish'}
                    </button>

                    <button
                      type="button"
                      onClick={onCoolDown}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#080E1C] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400 hover:text-white whitespace-nowrap shrink-0"
                    >
                      <Snowflake className="h-3.5 w-3.5 text-sky-400" />
                      Sovutish (24°C)
                    </button>

                    <button
                      type="button"
                      onClick={onResetLab}
                      title="Toza suv (H₂O) bilan qayta boshlash"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#080E1C] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400 hover:text-white whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Suv (Reset)
                    </button>

                    <button
                      type="button"
                      onClick={onEmptyLab}
                      title="Stakanni bo‘shatish (boshqa suyuqlik quyish uchun)"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#080E1C] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400 hover:text-rose-300 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Bo‘shatish
                    </button>
                  </div>
                </div>

                {/* Quick Preset Temperatures across -270 °C to 4000 °C */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Tezkor harorat:</span>
                  {[
                    { temp: -270, label: '-270°C (Kriogen)' },
                    { temp: -196, label: '-196°C' },
                    { temp: 0, label: '0°C (Muz)' },
                    { temp: 24, label: '24°C (Xona)' },
                    { temp: 100, label: '100°C (Qaynash)' },
                    { temp: 1000, label: '1000°C' },
                    { temp: 2500, label: '2500°C' },
                    { temp: 4000, label: '4000°C (Maks)' },
                  ].map((preset) => (
                    <button
                      key={preset.temp}
                      type="button"
                      onClick={() => {
                        onSetTargetTempC(preset.temp);
                        setTempDraft(String(preset.temp));
                      }}
                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        targetTempC === preset.temp
                          ? preset.temp <= 0
                            ? 'border-cyan-400 bg-cyan-500 text-slate-950 font-semibold'
                            : preset.temp >= 1000
                              ? 'border-rose-400 bg-rose-500 text-white font-semibold'
                              : 'border-amber-400 bg-amber-500 text-slate-950 font-semibold'
                          : 'border-slate-800 bg-[#080E1C] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        )}
      </div>

      {/* OPTION 1 (KLASSIK ORBIT): Right Compact Scientific Workbench Drawer */}
      {playMode === 'orbit' && (
      <aside className="flex h-[380px] w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#111827] lg:h-full lg:w-[395px] shrink-0">
        {/* Drawer Tabs with Kinetic Indicator */}
        <div className="grid grid-cols-3 border-b border-slate-800 bg-[#0B1120] p-1">
          {(
            [
              { id: 'telemetry', label: 'Jarayon', icon: Thermometer },
              { id: 'reagents', label: `Reaktivlar (${REAGENTS.length})`, icon: Beaker },
              { id: 'experiments', label: `Tajribalar (${EXPERIMENT_PRESETS.length})`, icon: FlaskConical },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = drawerTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setDrawerTab(t.id)}
                className={`relative flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="drawer-tab-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-sky-500"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {drawerTab === 'telemetry' && renderTelemetryContent()}
          {drawerTab === 'reagents' && renderReagentsContent()}
          {drawerTab === 'experiments' && renderExperimentsContent()}
        </div>
      </aside>
      )}
    </div>
  );
};
