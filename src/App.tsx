import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Atom,
  BookOpen,
  FlaskConical,
  Grid,
  Play,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CatalogView } from './components/CatalogView';
import { ElementInspectorView } from './components/ElementInspectorView';
import { LabCameraPreset, PourAnimationEvent } from './components/Lab3DScene';
import { LabWorkspaceView } from './components/LabWorkspaceView';
import { PeriodicTableView } from './components/PeriodicTableView';
import { CATEGORY_LABELS_UZ, ELEMENT_BY_NUMBER } from './data/elements';
import { APPARATUS_ITEMS, REAGENT_BY_ID } from './data/reagents';
import {
  AddedReagentInstance,
  AudioExplanationPayload,
  BeakerCapacityMl,
  BeakerStatus,
  BurnerTier,
  ElementData,
  ExperimentPreset,
  LabPhysicsPhase,
  LabPhysicsSnapshot,
  ReagentData,
  VaporCloudRecord,
} from './types/chemistry';
import { labAudio } from './utils/audioService';
import { evaluateLabState } from './utils/chemistryEngine';

const CONDENSATION_CYCLE_SEC = 210; // 3.5 minutes (3-4 daqiqa)

type AppView = 'lab' | 'periodic' | 'catalog' | 'atom';

const DEFAULT_ELEMENT: ElementData =
  ELEMENT_BY_NUMBER.get(11) ?? ELEMENT_BY_NUMBER.get(1)!;

const INITIAL_REAGENTS: AddedReagentInstance[] = [
  {
    reagentId: 'h2o',
    amountGrams: 100,
    dissolvedFraction: 1,
    addedAt: Date.now(),
  },
];

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('lab');
  const [selectedElement, setSelectedElement] = useState<ElementData>(DEFAULT_ELEMENT);

  // 3D Lab Simulation State
  const [addedReagents, setAddedReagents] = useState<AddedReagentInstance[]>(INITIAL_REAGENTS);
  const [temperatureC, setTemperatureC] = useState<number>(24);
  const [targetTempC, setTargetTempC] = useState<number>(24);
  const heatLevel = targetTempC <= 26 ? 0 : targetTempC <= 120 ? 1 : targetTempC <= 800 ? 2 : 3;
  const [isStirring, setIsStirring] = useState<boolean>(false);
  const [cameraPreset, setCameraPreset] = useState<LabCameraPreset>('default');
  const [cameraNonce, setCameraNonce] = useState<number>(0);
  const [pourEvent, setPourEvent] = useState<PourAnimationEvent | null>(null);
  const [selectedPartKey, setSelectedPartKey] = useState<string | null>(null);

  // Evaporation, 3-4 min Condensation, Vessel Size, Burner Power, Ice Crack & Glass Melt State
  const [burnerTier, setBurnerTier] = useState<BurnerTier>('standard');
  const [beakerCapacityMl, setBeakerCapacityMl] = useState<BeakerCapacityMl>(250);
  const [beakerStatus, setBeakerStatus] = useState<BeakerStatus>('intact');
  const [evaporatedRecords, setEvaporatedRecords] = useState<VaporCloudRecord[]>([]);
  const [spilledMl, setSpilledMl] = useState<number>(0);
  const [condensationRemainingSec, setCondensationRemainingSec] = useState<number>(CONDENSATION_CYCLE_SEC);
  const [isCondensing, setIsCondensing] = useState<boolean>(false);
  const [isOverflowing, setIsOverflowing] = useState<boolean>(false);
  const [physicsTimeScale, setPhysicsTimeScale] = useState<1 | 15 | 30>(1);

  const overflowHoldUntilRef = useRef<number>(0);
  const postCondenseCooldownRef = useRef<number>(0);
  const beakerTransitionLockRef = useRef<boolean>(false);

  // Audio Playback State
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [transcriptVisible, setTranscriptVisible] = useState<boolean>(true);
  const [audioState, setAudioState] = useState<{
    isPlaying: boolean;
    isLoading: boolean;
    activePayload: AudioExplanationPayload | null;
  }>({
    isPlaying: false,
    isLoading: false,
    activePayload: null,
  });

  useEffect(() => {
    const unsub = labAudio.subscribe((next) => {
      setAudioState(next);
      if (next.activePayload) {
        setTranscriptVisible(true);
      }
    });
    return unsub;
  }, []);

  const totalEvaporatedMl = useMemo(
    () => evaporatedRecords.reduce((acc, rec) => acc + rec.volumeMl, 0),
    [evaporatedRecords],
  );

  const simSummary = useMemo(
    () => evaluateLabState(addedReagents, temperatureC, totalEvaporatedMl, beakerStatus),
    [addedReagents, temperatureC, totalEvaporatedMl, beakerStatus],
  );

  const physicsSnapshot: LabPhysicsSnapshot = useMemo(() => {
    const beakerLiquidMl = simSummary.totalLiquidMl;
    const frozenExpansionMl = simSummary.isFrozen
      ? Number((beakerLiquidMl * 1.09).toFixed(1))
      : beakerLiquidMl;
    const phase: LabPhysicsPhase = isOverflowing
      ? 'overflowing'
      : isCondensing
        ? 'condensing'
        : beakerLiquidMl <= 0.1 && totalEvaporatedMl > 0.5
          ? 'dry'
          : beakerLiquidMl > 0.1 &&
              (simSummary.isBoiling || simSummary.reaction.gasType === 'steam') &&
              Date.now() >= postCondenseCooldownRef.current
            ? 'evaporating'
            : 'normal';

    const vaporColorHex =
      evaporatedRecords[evaporatedRecords.length - 1]?.colorHex || '#E0F2FE';

    return {
      beakerLiquidMl,
      maxBeakerMl: beakerCapacityMl,
      beakerCapacityMl,
      beakerStatus,
      frozenExpansionMl,
      burnerTier,
      evaporatedMl: Number(totalEvaporatedMl.toFixed(1)),
      spilledMl: Number(spilledMl.toFixed(1)),
      condensationTotalSec: CONDENSATION_CYCLE_SEC,
      condensationRemainingSec: Number(condensationRemainingSec.toFixed(1)),
      phase,
      physicsTimeScale,
      vaporColorHex,
    };
  }, [
    simSummary.totalLiquidMl,
    simSummary.isFrozen,
    simSummary.isBoiling,
    simSummary.reaction.gasType,
    beakerCapacityMl,
    beakerStatus,
    burnerTier,
    isOverflowing,
    isCondensing,
    totalEvaporatedMl,
    evaporatedRecords,
    spilledMl,
    condensationRemainingSec,
    physicsTimeScale,
  ]);

  // Mutable ref synced for deterministic 150ms physics loop
  const physLoopRef = useRef({
    addedReagents,
    temperatureC,
    targetTempC,
    isStirring,
    simSummary,
    evaporatedRecords,
    condensationRemainingSec,
    isCondensing,
    isOverflowing,
    physicsTimeScale,
    beakerCapacityMl,
    beakerStatus,
    burnerTier,
  });
  physLoopRef.current = {
    addedReagents,
    temperatureC,
    targetTempC,
    isStirring,
    simSummary,
    evaporatedRecords,
    condensationRemainingSec,
    isCondensing,
    isOverflowing,
    physicsTimeScale,
    beakerCapacityMl,
    beakerStatus,
    burnerTier,
  };

  // Track previous reaction ID to play subtle reaction chime or burst effect on new chemical reactions
  const prevReactionIdRef = useRef<string>(simSummary.reaction.id);
  useEffect(() => {
    if (
      simSummary.reaction.id !== prevReactionIdRef.current &&
      simSummary.reaction.id !== 'rxn-general' &&
      simSummary.reaction.id !== 'rxn-empty' &&
      simSummary.reaction.id !== 'rxn-dry'
    ) {
      const isVigorous =
        simSummary.reaction.hazardLevel === 'vigorous' ||
        simSummary.reaction.effectType === 'spark-burst' ||
        simSummary.reaction.effectType === 'flame-flare';
      labAudio.playEffect(isVigorous ? 'burst' : 'reaction');
    }
    prevReactionIdRef.current = simSummary.reaction.id;
  }, [simSummary.reaction.id, simSummary.reaction.hazardLevel, simSummary.reaction.effectType]);

  // Thermodynamics, Evaporation, 3-4 Min Condensation & Overflow Loop (150ms step)
  useEffect(() => {
    const dt = 0.15;
    const timer = window.setInterval(() => {
      const s = physLoopRef.current;
      const now = Date.now();
      const summary = s.simSummary;

      const burnerMult = s.burnerTier === 'plasma' ? 4.5 : s.burnerTier === 'turbo' ? 2.2 : 1.0;

      // 1. Temperature update
      setTemperatureC((prevTemp) => {
        if (s.isCondensing) {
          const rainCoolTarget = Math.min(
            s.targetTempC,
            Math.max(24, summary.boilingPointC - 18),
          );
          const diff = rainCoolTarget - prevTemp;
          if (Math.abs(diff) < 0.2) return Number(rainCoolTarget.toFixed(1));
          return Number((prevTemp + diff * 0.12).toFixed(1));
        }

        const exo = s.targetTempC <= 120 ? summary.reaction.exothermicDeltaC : 0;
        const effectiveTarget = Math.max(-270, Math.min(4000, s.targetTempC + exo));
        const diff = effectiveTarget - prevTemp;
        if (Math.abs(diff) < 0.08) return Number(effectiveTarget.toFixed(1));

        const baseRate = Math.abs(diff) > 300 ? 0.14 : Math.abs(diff) > 60 ? 0.095 : 0.065;
        const rate = Math.min(0.75, baseRate * burnerMult);
        let nextTemp = prevTemp + diff * rate;

        if (
          summary.hasWater &&
          effectiveTarget > summary.boilingPointC &&
          effectiveTarget <= summary.boilingPointC + 30 &&
          prevTemp < summary.boilingPointC &&
          nextTemp > summary.boilingPointC
        ) {
          nextTemp = summary.boilingPointC + (nextTemp - summary.boilingPointC) * 0.25;
        }
        return Number(nextTemp.toFixed(1));
      });

      const currentEvapMl = s.evaporatedRecords.reduce((acc, r) => acc + r.volumeMl, 0);
      const currentLiquidMl = s.addedReagents.reduce((acc, item) => {
        const r = REAGENT_BY_ID.get(item.reagentId);
        if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) return acc;
        return acc + item.amountGrams;
      }, 0);

      // 1b. Extreme Heat Glass Melting (borosilicate softens & melts >= 1350 °C)
      if (s.beakerStatus !== 'melted' && s.temperatureC >= 1350 && !beakerTransitionLockRef.current) {
        beakerTransitionLockRef.current = true;
        setBeakerStatus('melted');
        if (currentLiquidMl > 0.1) {
          const map = new Map<string, VaporCloudRecord>();
          for (const rec of s.evaporatedRecords) map.set(rec.reagentId, { ...rec });
          for (const item of s.addedReagents) {
            const r = REAGENT_BY_ID.get(item.reagentId);
            if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) continue;
            const existing = map.get(item.reagentId);
            if (existing) existing.volumeMl += item.amountGrams;
            else {
              map.set(item.reagentId, {
                reagentId: item.reagentId,
                volumeMl: item.amountGrams,
                colorHex: r.solutionColorHex || r.colorHex,
              });
            }
          }
          const nextEvap = Array.from(map.values());
          const nextReagents = s.addedReagents.filter((item) => {
            const r = REAGENT_BY_ID.get(item.reagentId);
            return !(r && (r.state === 'suyuq' || r.state === 'eritma'));
          });
          s.evaporatedRecords = nextEvap;
          s.addedReagents = nextReagents;
          setEvaporatedRecords(nextEvap);
          setAddedReagents(nextReagents);
        }
        labAudio.playEffect('melt');
        labAudio.explain({
          id: 'beaker-melted',
          title: 'Shisha stakan erib ketdi!',
          subtitle: `${s.temperatureC.toFixed(0)} °C · Borosilikat shisha erish nuqtasi`,
          formula: 'SiO₂ · B₂O₃ (shisha) ≥ 1350 °C → Suyuq shisha',
          scriptUz:
            'Harorat 1350 daraja Selsiydan oshib, borosilikat shishaning erish nuqtasiga yetdi. Shisha idishning o‘zi ham yumshab erib ketdi!',
        });
        window.setTimeout(() => {
          beakerTransitionLockRef.current = false;
        }, 400);
      }

      // 1c. Ice Expansion Glass Crack (when frozen water expands ~9% beyond beaker capacity)
      if (
        s.beakerStatus === 'intact' &&
        summary.isFrozen &&
        currentLiquidMl * 1.09 > s.beakerCapacityMl &&
        !beakerTransitionLockRef.current
      ) {
        beakerTransitionLockRef.current = true;
        setBeakerStatus('cracked');
        const instantSpill = currentLiquidMl * 0.22;
        if (instantSpill > 0.1) {
          setSpilledMl((prev) => prev + instantSpill);
          overflowHoldUntilRef.current = now + 2200;
          setIsOverflowing(true);
          setAddedReagents((prev) =>
            prev.map((item) => {
              const r = REAGENT_BY_ID.get(item.reagentId);
              if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) return item;
              return { ...item, amountGrams: item.amountGrams * 0.78 };
            }),
          );
        }
        labAudio.playEffect('crack');
        labAudio.explain({
          id: 'beaker-cracked',
          title: 'Muz kengayishidan shisha yorildi!',
          subtitle: `Muz hajmi ~${Math.round(currentLiquidMl * 1.09)} ml > ${s.beakerCapacityMl} ml`,
          formula: 'H₂O (suyuq) → H₂O (muz, hajm +9%) → P_bosim > Shisha chidamliligi',
          scriptUz:
            'Suv muzlaganda molekulalar orasidagi masofa kengayib, hajmi taxminan 9 foizga ortadi. Muz hajmi stakan sig‘imidan oshib ketgani uchun shisha idish yorilib ketdi!',
        });
        window.setTimeout(() => {
          beakerTransitionLockRef.current = false;
        }, 400);
      }

      // 1d. Cracked Beaker Thaw Leak: once ice melts above freezing point, water leaks out
      if (s.beakerStatus === 'cracked' && !summary.isFrozen && currentLiquidMl > 0.1) {
        const leak = Math.min(currentLiquidMl, 42 * dt);
        const keepFactor = Math.max(0, (currentLiquidMl - leak) / currentLiquidMl);
        setSpilledMl((prev) => prev + leak);
        overflowHoldUntilRef.current = now + 1800;
        setIsOverflowing(true);
        setAddedReagents((prev) =>
          prev
            .map((item) => {
              const r = REAGENT_BY_ID.get(item.reagentId);
              if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) return item;
              return { ...item, amountGrams: item.amountGrams * keepFactor };
            })
            .filter((item) => {
              const r = REAGENT_BY_ID.get(item.reagentId);
              if (r && (r.state === 'suyuq' || r.state === 'eritma')) {
                return item.amountGrams > 0.05;
              }
              return true;
            }),
        );
      }

      // 2. Condensation Return Rainfall Phase (returns vapor back to beaker, spilling if > beakerCapacityMl)
      if (s.isCondensing && currentEvapMl > 0.05) {
        const returnRate = Math.max(14, Math.min(55, currentEvapMl / 4.2));
        const dv = Math.min(currentEvapMl, returnRate * dt);
        const ratioRemaining = Math.max(0, (currentEvapMl - dv) / currentEvapMl);

        // Compute how much returns to beaker vs overflows onto bench/ground
        const roomInBeaker =
          s.beakerStatus === 'intact' ? Math.max(0, s.beakerCapacityMl - currentLiquidMl) : 0;
        const toBeaker = Math.min(dv, roomInBeaker);
        const toSpill = Math.max(0, dv - roomInBeaker);

        const sourceEvap = s.evaporatedRecords;
        const nextEvapRecords = sourceEvap
          .map((rec) => ({ ...rec, volumeMl: rec.volumeMl * ratioRemaining }))
          .filter((rec) => rec.volumeMl > 0.05);

        if (toBeaker > 0.01) {
          setAddedReagents((prev) => {
            const next = [...prev];
            for (const rec of sourceEvap) {
              const share = rec.volumeMl / currentEvapMl;
              const addVol = toBeaker * share;
              if (addVol <= 0.005) continue;
              const existingIdx = next.findIndex((it) => it.reagentId === rec.reagentId);
              if (existingIdx >= 0) {
                next[existingIdx] = {
                  ...next[existingIdx],
                  amountGrams: next[existingIdx].amountGrams + addVol,
                  dissolvedFraction: 1,
                };
              } else {
                next.push({
                  reagentId: rec.reagentId,
                  amountGrams: addVol,
                  dissolvedFraction: 1,
                  addedAt: now,
                });
              }
            }
            return next;
          });
        }

        if (toSpill > 0.01) {
          setSpilledMl((prev) => prev + toSpill);
          overflowHoldUntilRef.current = now + 2400;
          setIsOverflowing(true);
        }

        if (nextEvapRecords.length === 0) {
          s.evaporatedRecords = [];
          setEvaporatedRecords([]);
          setIsCondensing(false);
          setCondensationRemainingSec(CONDENSATION_CYCLE_SEC);
          postCondenseCooldownRef.current = now + 8000;
        } else {
          s.evaporatedRecords = nextEvapRecords;
          setEvaporatedRecords(nextEvapRecords);
        }
      } else if (
        !s.isCondensing &&
        s.beakerStatus === 'intact' &&
        currentLiquidMl > 0.05 &&
        (summary.isBoiling || summary.reaction.gasType === 'steam') &&
        now >= postCondenseCooldownRef.current
      ) {
        // 3. Boiling Evaporation Phase: liquid volume decreases -> vapor cloud rises overhead
        const excessTemp = Math.max(0, s.temperatureC - summary.boilingPointC);
        const evapRate = (5.2 + Math.min(28, excessTemp * 0.08 + (summary.isBoiling ? 1.2 : 0))) * burnerMult;
        const dv = Math.min(currentLiquidMl, evapRate * dt);
        const keepFactor = Math.max(0, (currentLiquidMl - dv) / currentLiquidMl);

        const nextAdded: AddedReagentInstance[] = [];
        const vaporMap = new Map<string, VaporCloudRecord>();
        for (const rec of s.evaporatedRecords) {
          vaporMap.set(rec.reagentId, { ...rec });
        }

        for (const item of s.addedReagents) {
          const r = REAGENT_BY_ID.get(item.reagentId);
          if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) {
            nextAdded.push(item);
            continue;
          }
          const lost = item.amountGrams * (1 - keepFactor);
          if (lost > 0.001) {
            const existing = vaporMap.get(item.reagentId);
            if (existing) {
              existing.volumeMl += lost;
            } else {
              vaporMap.set(item.reagentId, {
                reagentId: item.reagentId,
                volumeMl: lost,
                colorHex: r.solutionColorHex || r.colorHex,
              });
            }
          }
          const remainingGrams = item.amountGrams * keepFactor;
          if (remainingGrams > 0.05) {
            nextAdded.push({ ...item, amountGrams: remainingGrams });
          }
        }

        const nextEvap = Array.from(vaporMap.values());
        s.addedReagents = nextAdded;
        s.evaporatedRecords = nextEvap;
        setAddedReagents(nextAdded);
        setEvaporatedRecords(nextEvap);

        if (currentEvapMl <= 0.05) {
          setCondensationRemainingSec(CONDENSATION_CYCLE_SEC);
        }
      }

      // 4. Tick 3-4 minute atmospheric condensation timer while vapor sits aloft
      if (!s.isCondensing && currentEvapMl > 0.05) {
        const nextSec = Math.max(0, s.condensationRemainingSec - dt * s.physicsTimeScale);
        setCondensationRemainingSec(nextSec);
        if (nextSec <= 0.01) {
          setIsCondensing(true);
          labAudio.playEffect('pour');
        }
      }

      // 5. Overflow hold release when pouring/condensing stops
      if (s.isOverflowing && now > overflowHoldUntilRef.current && !s.isCondensing) {
        setIsOverflowing(false);
      }

      // 6. Solid dissolution when liquid exists, OR dry re-crystallization when boiled completely dry
      setAddedReagents((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          const r = REAGENT_BY_ID.get(item.reagentId);
          if (!r || r.state === 'suyuq' || r.state === 'eritma' || r.solubility === 'erimaydi') {
            return item;
          }

          if (currentLiquidMl > 0.1 && !summary.isFrozen) {
            if (item.dissolvedFraction >= 1) return item;
            changed = true;
            const solubilityFactor = r.solubility === 'eruvchan' ? 1.0 : 0.35;
            const stirFactor = s.isStirring ? 3.2 : 0.75;
            const tempFactor = 1 + Math.max(0, s.temperatureC - 20) / 38;
            const step = 0.012 * solubilityFactor * stirFactor * tempFactor;
            return {
              ...item,
              dissolvedFraction: Math.min(1, item.dissolvedFraction + step),
            };
          } else if (currentLiquidMl <= 0.1 && item.dissolvedFraction > 0.06) {
            // Water evaporated completely -> dissolved salts crystallize back out at bottom of beaker
            changed = true;
            return {
              ...item,
              dissolvedFraction: Math.max(0.05, item.dissolvedFraction - 0.08),
            };
          }
          return item;
        });
        return changed ? next : prev;
      });
    }, 150);

    return () => window.clearInterval(timer);
  }, []);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    labAudio.setMuted(next);
  };

  const handleSpeak = useCallback((payload: AudioExplanationPayload) => {
    labAudio.explain(payload);
  }, []);

  const handleAddReagent = useCallback((reagent: ReagentData) => {
    const isLiquid = reagent.state === 'suyuq' || reagent.state === 'eritma';
    const amount = reagent.category === 'solvent' ? 50 : isLiquid ? 15 : 8;

    if (isLiquid) {
      if (physLoopRef.current.beakerStatus !== 'intact') {
        setSpilledMl((prev) => prev + amount);
        overflowHoldUntilRef.current = Date.now() + 2200;
        setIsOverflowing(true);
      } else {
        const currentLiquidMl = physLoopRef.current.addedReagents.reduce((acc, item) => {
          const r = REAGENT_BY_ID.get(item.reagentId);
          if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) return acc;
          return acc + item.amountGrams;
        }, 0);
        const room = Math.max(0, physLoopRef.current.beakerCapacityMl - currentLiquidMl);
        const inBeaker = Math.min(amount, room);
        const excess = Math.max(0, amount - room);

        if (inBeaker > 0.01) {
          setAddedReagents((prev) => [
            ...prev,
            {
              reagentId: reagent.id,
              amountGrams: inBeaker,
              dissolvedFraction: 1,
              addedAt: Date.now(),
            },
          ]);
        }
        if (excess > 0.01) {
          setSpilledMl((prev) => prev + excess);
          overflowHoldUntilRef.current = Date.now() + 2600;
          setIsOverflowing(true);
        }
      }
    } else {
      setAddedReagents((prev) => [
        ...prev,
        {
          reagentId: reagent.id,
          amountGrams: amount,
          dissolvedFraction: 0.04,
          addedAt: Date.now(),
        },
      ]);
    }

    setPourEvent({
      nonce: Date.now(),
      reagentId: reagent.id,
      colorHex: reagent.solutionColorHex || reagent.colorHex,
      isLiquid,
    });

    labAudio.playEffect('pour');
  }, []);

  const handleAddWaterMl = useCallback((ml: number) => {
    const addMl = Math.max(100, Math.min(1000, Math.round(ml)));
    if (physLoopRef.current.beakerStatus !== 'intact') {
      setSpilledMl((prev) => prev + addMl);
      overflowHoldUntilRef.current = Date.now() + 2600;
      setIsOverflowing(true);
      setPourEvent({
        nonce: Date.now(),
        reagentId: 'h2o',
        colorHex: '#38BDF8',
        isLiquid: true,
      });
      labAudio.playEffect('pour');
      return;
    }

    const currentLiquidMl = physLoopRef.current.addedReagents.reduce((acc, item) => {
      const r = REAGENT_BY_ID.get(item.reagentId);
      if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) return acc;
      return acc + item.amountGrams;
    }, 0);
    const room = Math.max(0, physLoopRef.current.beakerCapacityMl - currentLiquidMl);
    const inBeaker = Math.min(addMl, room);
    const excess = Math.max(0, addMl - room);

    if (inBeaker > 0.01) {
      setAddedReagents((prev) => {
        const idx = prev.findIndex((it) => it.reagentId === 'h2o');
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], amountGrams: next[idx].amountGrams + inBeaker };
          return next;
        }
        return [
          ...prev,
          {
            reagentId: 'h2o',
            amountGrams: inBeaker,
            dissolvedFraction: 1,
            addedAt: Date.now(),
          },
        ];
      });
    }

    if (excess > 0.01) {
      setSpilledMl((prev) => prev + excess);
      overflowHoldUntilRef.current = Date.now() + 3000;
      setIsOverflowing(true);
    }

    setPourEvent({
      nonce: Date.now(),
      reagentId: 'h2o',
      colorHex: '#38BDF8',
      isLiquid: true,
    });
    labAudio.playEffect('pour');
  }, []);

  const handleSetBurnerTier = useCallback((tier: BurnerTier) => {
    setBurnerTier(tier);
    labAudio.playEffect('click');
  }, []);

  const handleSetBeakerCapacityMl = useCallback((nextCap: BeakerCapacityMl) => {
    setBeakerCapacityMl(nextCap);
    if (physLoopRef.current.beakerStatus !== 'intact') {
      setBeakerStatus('intact');
      setTargetTempC(24);
      setTemperatureC(24);
      setAddedReagents([]);
    } else {
      const currentLiquidMl = physLoopRef.current.addedReagents.reduce((acc, item) => {
        const r = REAGENT_BY_ID.get(item.reagentId);
        if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) return acc;
        return acc + item.amountGrams;
      }, 0);
      if (currentLiquidMl > nextCap) {
        const excess = currentLiquidMl - nextCap;
        const keepRatio = nextCap / currentLiquidMl;
        setAddedReagents((prev) =>
          prev.map((item) => {
            const r = REAGENT_BY_ID.get(item.reagentId);
            if (!r || (r.state !== 'suyuq' && r.state !== 'eritma')) return item;
            return { ...item, amountGrams: item.amountGrams * keepRatio };
          }),
        );
        setSpilledMl((prev) => prev + excess);
        overflowHoldUntilRef.current = Date.now() + 2600;
        setIsOverflowing(true);
      }
    }
    labAudio.playEffect('click');
  }, []);

  const handleSetTargetTempC = useCallback((nextTemp: number) => {
    const clamped = Math.max(-270, Math.min(4000, Math.round(nextTemp)));
    postCondenseCooldownRef.current = 0;
    setTargetTempC((prev) => {
      if (clamped > 26 && prev <= 26) {
        labAudio.playEffect('ignite');
      }
      return clamped;
    });
  }, []);

  const handleToggleStir = useCallback(() => {
    setIsStirring((prev) => !prev);
    labAudio.playEffect('click');
  }, []);

  const handleCoolDown = useCallback(() => {
    setTargetTempC(24);
    setTemperatureC(24);
    labAudio.playEffect('click');
  }, []);

  const clearCycleState = useCallback(() => {
    setEvaporatedRecords([]);
    setSpilledMl(0);
    setCondensationRemainingSec(CONDENSATION_CYCLE_SEC);
    setIsCondensing(false);
    setIsOverflowing(false);
    overflowHoldUntilRef.current = 0;
    postCondenseCooldownRef.current = 0;
  }, []);

  const handleReplaceBeaker = useCallback(() => {
    setBeakerStatus('intact');
    if (physLoopRef.current.temperatureC >= 1200 || physLoopRef.current.temperatureC <= 0) {
      setTargetTempC(24);
      setTemperatureC(24);
    }
    setAddedReagents([
      {
        reagentId: 'h2o',
        amountGrams: 100,
        dissolvedFraction: 1,
        addedAt: Date.now(),
      },
    ]);
    clearCycleState();
    labAudio.playEffect('click');
  }, [clearCycleState]);

  const handleResetLab = useCallback(() => {
    setBeakerStatus('intact');
    setAddedReagents([
      {
        reagentId: 'h2o',
        amountGrams: 100,
        dissolvedFraction: 1,
        addedAt: Date.now(),
      },
    ]);
    setTargetTempC(24);
    setTemperatureC(24);
    setIsStirring(false);
    setSelectedPartKey(null);
    clearCycleState();
    labAudio.playEffect('click');
  }, [clearCycleState]);

  const handleEmptyLab = useCallback(() => {
    setBeakerStatus('intact');
    setAddedReagents([]);
    setTargetTempC(24);
    setTemperatureC(24);
    setIsStirring(false);
    setSelectedPartKey(null);
    clearCycleState();
    labAudio.playEffect('click');
  }, [clearCycleState]);

  const handleWipeSpill = useCallback(() => {
    setSpilledMl(0);
    setIsOverflowing(false);
    labAudio.playEffect('click');
  }, []);

  const handleCameraPreset = useCallback((preset: LabCameraPreset) => {
    setCameraPreset(preset);
    setCameraNonce((n) => n + 1);
    labAudio.playEffect('click');
  }, []);

  const handleRunExperiment = useCallback((exp: ExperimentPreset) => {
    const now = Date.now();
    const instances: AddedReagentInstance[] = exp.reagentIds
      .map((id, idx) => {
        const r = REAGENT_BY_ID.get(id);
        if (!r) return null;
        const isLiquid = r.state === 'suyuq' || r.state === 'eritma';
        return {
          reagentId: id,
          amountGrams: r.category === 'solvent' ? 100 : isLiquid ? 18 : 10,
          dissolvedFraction: isLiquid ? 1 : 0.15,
          addedAt: now + idx,
        };
      })
      .filter((x): x is AddedReagentInstance => x !== null);

    setBeakerStatus('intact');
    setAddedReagents(instances);
    setIsStirring(exp.shouldStir);
    clearCycleState();
    const goal = Math.max(-270, Math.min(4000, exp.targetTempC));
    setTargetTempC(goal);
    if (goal >= 60) {
      setTemperatureC(Math.max(35, goal - 18));
    } else {
      setTemperatureC(goal);
    }

    const lastId = exp.reagentIds[exp.reagentIds.length - 1];
    const lastReagent = lastId ? REAGENT_BY_ID.get(lastId) : undefined;
    if (lastReagent) {
      setPourEvent({
        nonce: Date.now(),
        reagentId: lastReagent.id,
        colorHex: lastReagent.solutionColorHex || lastReagent.colorHex,
        isLiquid: lastReagent.state === 'suyuq' || lastReagent.state === 'eritma',
      });
    }

    setActiveView('lab');
    labAudio.explain({
      id: exp.id,
      title: exp.titleUz,
      subtitle: `${exp.categoryUz} · ${exp.difficulty}`,
      formula: exp.equation,
      scriptUz: exp.audioScriptUz,
    });
  }, [clearCycleState]);

  const handleLabPartClick = useCallback(
    (partKey: string) => {
      setSelectedPartKey(partKey);
      const baseApparatus = APPARATUS_ITEMS.find((a) => a.partKey === partKey);
      const title = baseApparatus?.nameUz ?? 'Laboratoriya qismi';

      let dynamicScript = baseApparatus?.audioScriptUz ?? '';
      let formula = simSummary.reaction.equation;

      if (partKey === 'liquid') {
        dynamicScript = `${simSummary.reaction.titleUz}. Hozirgi harorat ${temperatureC.toFixed(
          0,
        )} daraja Selsiy, eritma pH ko‘rsatkichi ${simSummary.ph}. ${simSummary.reaction.explanationUz}`;
      } else if (partKey === 'thermometer') {
        dynamicScript = `Raqamli termometr hozir ${temperatureC.toFixed(
          1,
        )} daraja Selsiy haroratni ko‘rsatmoqda. Joriy eritmaning qaynash nuqtasi ${simSummary.boilingPointC.toFixed(
          1,
        )} daraja Selsiy.`;
      } else if (partKey === 'burner') {
        const tierUz =
          burnerTier === 'plasma'
            ? 'Plazma kuchli gorelkasi (4.5 barobar tez)'
            : burnerTier === 'turbo'
              ? 'Turbo kuchaytirilgan gorelka (2.2 barobar tez)'
              : 'Standart Bunsen gorelkasi';
        dynamicScript =
          targetTempC > 26
            ? `${tierUz} ${targetTempC} daraja Selsiyga sozlangan va eritmani qizdirmoqda. ${
                baseApparatus?.audioScriptUz ?? ''
              }`
            : targetTempC < 18
              ? `Kriogen sovutish tizimi ${targetTempC} daraja Selsiyga sozlangan. Past haroratda molekulalar harakati sekinlashib muzlash yuz beradi.`
              : `${tierUz} xona haroratida kutish rejimida turibdi. Pastki paneldan gorelka quvvatini va minus 270 dan 4000 darajagacha istalgan haroratni tanlashingiz mumkin.`;
      } else if (partKey === 'beaker') {
        const capUz = beakerCapacityMl === 1000 ? '1 litr (1000 millilitr)' : `${beakerCapacityMl} millilitr`;
        if (beakerStatus === 'cracked') {
          dynamicScript = `Muzlash paytida suv molekulalari orasidagi masofa kengayib hajm 9 foizga ortdi. Bosim ${capUz} shisha sig‘imidan oshgani sababli stakan yorilib ketdi!`;
        } else if (beakerStatus === 'melted') {
          dynamicScript = `Harorat ${temperatureC.toFixed(0)} daraja Selsiyga chiqib borosilikat shishaning erish nuqtasidan oshdi — stakanning o‘zi ham yumshab erib ketdi!`;
        } else {
          dynamicScript = `Bu ${capUz} sig‘imli borosilikat shisha stakan. Hozir ichida ${Math.round(
            physicsSnapshot.beakerLiquidMl,
          )} millilitr suyuqlik bor. Agar idish to‘la suv muzlasa, hajm kengayishidan shisha yoriladi; 1350 darajadan oshsa shishaning o‘zi eriydi.`;
        }
      } else if (partKey === 'crystals') {
        const solids = addedReagents.filter((item) => {
          const r = REAGENT_BY_ID.get(item.reagentId);
          return r && r.category !== 'solvent';
        });
        if (solids.length > 0) {
          const avgDissolved = Math.round(
            (solids.reduce((acc, s) => acc + s.dissolvedFraction, 0) / solids.length) * 100,
          );
          dynamicScript = `Stakan ichidagi qattiq kristallar hozir ${avgDissolved} foiz erigan. ${
            isStirring
              ? 'Aralashtirgich ishlayotgani sababli erish jadal davom etmoqda.'
              : 'Aralashtirish va qizdirish kristallarning erishini tezlashtiradi.'
          }`;
        }
      } else if (partKey === 'bubbles') {
        dynamicScript =
          simSummary.reaction.gasType === 'steam'
            ? `Suyuqlik ${simSummary.boilingPointC} daraja qaynash nuqtasidan oshdi — bug‘ pufakchalari yuqoriga ko‘tarilmoqda.`
            : simSummary.reaction.gasType !== 'none'
              ? `Reaksiya davomida ${simSummary.reaction.gasType} gazi pufakchalari ajralib chiqmoqda. ${simSummary.reaction.explanationUz}`
              : baseApparatus?.audioScriptUz ?? '';
      } else if (partKey === 'precipitate') {
        dynamicScript = simSummary.reaction.precipitateNameUz
          ? `Stakan tubida ${simSummary.reaction.precipitateNameUz} cho‘kmasi hosil bo‘ldi. ${simSummary.reaction.explanationUz}`
          : baseApparatus?.audioScriptUz ?? '';
      } else if (partKey === 'vapor') {
        const remMin = Math.floor(physicsSnapshot.condensationRemainingSec / 60);
        const remSec = Math.floor(physicsSnapshot.condensationRemainingSec % 60);
        dynamicScript = `Yuqorida ${physicsSnapshot.evaporatedMl.toFixed(0)} millilitr bug‘ buluti to‘plangan. ${
          physicsSnapshot.phase === 'condensing'
            ? 'Hozir kondensatsiya yomg‘iri stakanga qaytib tushmoqda.'
            : `Taxminan ${remMin} daqiqa ${remSec} soniyadan so‘ng bug‘ sovib, tomchi holida stakanga qaytib tushadi.`
        }`;
      } else if (partKey === 'spill') {
        dynamicScript = `Stakan ${beakerCapacityMl === 1000 ? '1 litr' : `${beakerCapacityMl} millilitr`} hajmidan to‘lib toshgani sababli ${physicsSnapshot.spilledMl.toFixed(
          0,
        )} millilitr suv stol va yerga to‘kilib turibdi.`;
      } else {
        formula = baseApparatus?.materialUz ?? '';
      }

      const resolvedTitle =
        partKey === 'vapor'
          ? 'Bug‘ va kondensatsiya buluti'
          : partKey === 'spill'
            ? 'Toshib to‘kilgan suyuqlik'
            : title;

      labAudio.explain({
        id: `lab-part-${partKey}`,
        title: resolvedTitle,
        subtitle: baseApparatus?.categoryUz ?? '3D Laboratoriya qismi',
        formula,
        scriptUz: dynamicScript,
      });
    },
    [addedReagents, targetTempC, isStirring, simSummary, temperatureC, physicsSnapshot, burnerTier, beakerCapacityMl, beakerStatus],
  );

  const handleSelectElement = useCallback((el: ElementData, speak = false) => {
    setSelectedElement(el);
    if (speak) {
      labAudio.playEffect('atom');
      const protons = el.number;
      const neutrons = Math.max(0, Math.round(el.atomicMass) - protons);
      labAudio.explain({
        id: `el-${el.number}`,
        title: `${el.nameUz} (${el.symbol})`,
        subtitle: `${el.number}-element · ${CATEGORY_LABELS_UZ[el.category]}`,
        formula: `Ar = ${el.atomicMass} m.a.b · ${el.electronConfig}`,
        scriptUz: `${el.nameUz}, kimyoviy belgisi ${el.symbol}, tartib raqami ${el.number}. Atom massasi ${el.atomicMass}. Yadroda ${protons} ta proton va ${neutrons} ta neytron mavjud. ${el.summaryUz}`,
      });
    }
  }, []);

  const handleOpenAtom3D = useCallback((el: ElementData) => {
    setSelectedElement(el);
    setActiveView('atom');
    labAudio.playEffect('atom');
  }, []);

  const handleAtomPartClick = useCallback(
    (partKey: 'nucleus' | 'electrons' | 'lattice' | 'overview', el: ElementData) => {
      const protons = el.number;
      const neutrons = Math.max(0, Math.round(el.atomicMass) - protons);
      labAudio.playEffect('atom');

      if (partKey === 'nucleus') {
        labAudio.explain({
          id: `atom-nucleus-${el.number}`,
          title: `${el.nameUz} atom yadrosi`,
          subtitle: `${protons} proton · ${neutrons} neytron`,
          formula: `Z = ${protons}, A ≈ ${Math.round(el.atomicMass)}`,
          scriptUz: `${el.nameUz} atomining yadrosida ${protons} ta musbat zaryadli proton va ${neutrons} ta neytral neytron joylashgan. Atomning deyarli barcha massasi, ya’ni ${el.atomicMass} massa birligi aynan shu yadroda to‘plangan.`,
        });
      } else if (partKey === 'electrons') {
        const valence = el.shells[el.shells.length - 1] ?? 1;
        labAudio.explain({
          id: `atom-electrons-${el.number}`,
          title: `${el.nameUz} elektron qobiqlari`,
          subtitle: `${el.shells.length} ta qobiq (${el.shells.join(' - ')})`,
          formula: el.electronConfig,
          scriptUz: `${el.nameUz} atomi atrofida ${el.number} ta elektron ${el.shells.length} ta energetik qobiqda harakatlanadi. Tashqi qobiqda ${valence} ta valent elektron bo‘lib, u elementning oksidlanish darajasini belgilaydi: ${el.oxidationStates}.`,
        });
      } else if (partKey === 'lattice') {
        const meltText =
          el.meltingPointC !== null ? `${el.meltingPointC} daraja` : 'juda yuqori haroratda';
        const boilText =
          el.boilingPointC !== null ? `${el.boilingPointC} darajada` : 'yuqori haroratda';
        labAudio.explain({
          id: `atom-lattice-${el.number}`,
          title: `${el.nameUz} kristall panjarasi va holati`,
          subtitle: `Erish: ${el.meltingPointC ?? '—'} °C · Qaynash: ${el.boilingPointC ?? '—'} °C`,
          formula: `Xona haroratida: ${el.state25C}`,
          scriptUz: `${el.nameUz} moddasi xona haroratida ${el.state25C} holatda bo‘ladi. U ${meltText} Selsiyda eriydi va ${boilText} qaynaydi. Harorat slayderini surib atomlar tebranishining qattiqdan suyuq va gaz holatiga o‘tishini kuzating.`,
        });
      } else {
        labAudio.explain({
          id: `atom-overview-${el.number}`,
          title: `${el.nameUz} (${el.symbol})`,
          subtitle: `${el.nameLatin} · ${CATEGORY_LABELS_UZ[el.category]}`,
          formula: `Ar = ${el.atomicMass} · ${el.electronConfig}`,
          scriptUz: `${el.nameUz}, lotincha nomi ${el.nameLatin}. Atom massasi ${el.atomicMass}. ${el.summaryUz} Qo‘llanilishi: ${el.usesUz}`,
        });
      }
    },
    [],
  );

  const handleAddReagentFromCatalog = useCallback(
    (reagent: ReagentData) => {
      handleAddReagent(reagent);
      setActiveView('lab');
      labAudio.explain({
        id: `reagent-${reagent.id}`,
        title: `${reagent.nameUz} (${reagent.formula})`,
        subtitle: '3D stakanga qo‘shildi',
        formula: `M = ${reagent.molarMass} g/mol`,
        scriptUz: reagent.audioScriptUz,
      });
    },
    [handleAddReagent],
  );

  const handleSpeakReaction = useCallback(() => {
    labAudio.explain({
      id: `rxn-speak-${simSummary.reaction.id}`,
      title: simSummary.reaction.titleUz,
      subtitle: `${temperatureC.toFixed(1)} °C · pH ${simSummary.ph}`,
      formula: simSummary.reaction.equation,
      scriptUz: `${simSummary.reaction.titleUz}. ${simSummary.reaction.explanationUz}`,
    });
  }, [simSummary, temperatureC]);

  return (
    <div className="flex min-h-screen flex-col bg-[#080E1C] text-slate-100">
      {/* Strict 3-Zone Single-Row Top Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-slate-800/90 bg-[#0B1120]">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Clean Single-Line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('lab')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500 text-slate-950">
              <FlaskConical className="h-4.5 w-4.5" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              KimyoLab 3D
            </span>
          </button>

          {/* Zone 2: 4 Clean Single-Line Typographic Nav Links with Kinetic Underline */}
          <nav className="flex items-center gap-6 overflow-x-auto">
            {(
              [
                { id: 'lab', label: '3D Laboratoriya', icon: FlaskConical },
                { id: 'periodic', label: 'Davriy Jadval', icon: Grid },
                { id: 'catalog', label: '250+ Katalog', icon: BookOpen },
                { id: 'atom', label: '3D Atom Modeli', icon: Atom },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`relative inline-flex items-center gap-1.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
                    active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {active && (
                    <motion.span
                      layoutId="top-nav-underline"
                      transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                      className="absolute inset-x-0 -bottom-[1px] h-0.5 rounded-full bg-sky-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary CTA (Audio Mute/Unmute Toggle) */}
          <button
            type="button"
            onClick={handleToggleMute}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0 ${
              isMuted
                ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                : 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
            }`}
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span className="hidden sm:inline">{isMuted ? 'Audio o‘chiq' : 'O‘zbekcha audio'}</span>
          </button>
        </div>
      </header>

      {/* Main Content View with Smooth Kinetic Transitions */}
      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeView}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="h-full"
          >
            {activeView === 'lab' && (
              <LabWorkspaceView
                addedReagents={addedReagents}
                temperatureC={temperatureC}
                targetTempC={targetTempC}
                heatLevel={heatLevel}
                isStirring={isStirring}
                simSummary={simSummary}
                physics={physicsSnapshot}
                cameraPreset={cameraPreset}
                cameraNonce={cameraNonce}
                pourEvent={pourEvent}
                selectedPartKey={selectedPartKey}
                onAddReagent={handleAddReagent}
                onAddWaterMl={handleAddWaterMl}
                onSetBurnerTier={handleSetBurnerTier}
                onSetBeakerCapacityMl={handleSetBeakerCapacityMl}
                onSetTargetTempC={handleSetTargetTempC}
                onToggleStir={handleToggleStir}
                onCoolDown={handleCoolDown}
                onResetLab={handleResetLab}
                onReplaceBeaker={handleReplaceBeaker}
                onEmptyLab={handleEmptyLab}
                onWipeSpill={handleWipeSpill}
                onSetPhysicsTimeScale={setPhysicsTimeScale}
                onCameraPreset={handleCameraPreset}
                onRunExperiment={handleRunExperiment}
                onPartClick={handleLabPartClick}
                onSpeakReaction={handleSpeakReaction}
              />
            )}

            {activeView === 'periodic' && (
              <PeriodicTableView
                selectedElement={selectedElement}
                onSelectElement={handleSelectElement}
                onOpenAtom3D={handleOpenAtom3D}
              />
            )}

            {activeView === 'catalog' && (
              <CatalogView
                onAddReagentToLab={handleAddReagentFromCatalog}
                onRunExperiment={handleRunExperiment}
                onOpenElement3D={handleOpenAtom3D}
                onSpeak={handleSpeak}
              />
            )}

            {activeView === 'atom' && (
              <ElementInspectorView
                element={selectedElement}
                onChangeElement={(el) => handleSelectElement(el, false)}
                onSpeakPart={handleAtomPartClick}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Active Uzbek Audio Explanation Transcript Bar with Live Waveform (No backdrop-blur over WebGL) */}
      <AnimatePresence>
        {audioState.activePayload && transcriptVisible && (
          <motion.div
            key={audioState.activePayload.id}
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-4 left-4 z-40 w-[calc(100vw-2rem)] max-w-md rounded-xl border border-slate-700 bg-[#0F172A] p-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
                  <div className="flex h-3.5 items-end gap-0.5" aria-hidden="true">
                    {[0.45, 0.9, 0.65, 1.0, 0.5].map((h, i) => (
                      <motion.span
                        key={i}
                        className="w-0.5 rounded-full bg-sky-400"
                        animate={
                          audioState.isPlaying
                            ? { height: ['4px', `${Math.round(h * 14)}px`, '4px'] }
                            : { height: audioState.isLoading ? '7px' : '4px' }
                        }
                        transition={
                          audioState.isPlaying
                            ? { repeat: Infinity, duration: 0.55 + i * 0.08, ease: 'easeInOut' }
                            : { duration: 0.15 }
                        }
                      />
                    ))}
                  </div>
                  <span className="truncate">
                    {audioState.isLoading
                      ? 'Audio tayyorlanmoqda...'
                      : audioState.isPlaying
                        ? 'Audio tushuntirish ijro etilmoqda'
                        : 'Audio tushuntirish'}
                  </span>
                </div>
                <h3 className="mt-1 font-display text-sm font-bold text-white">
                  {audioState.activePayload.title}
                </h3>
                <p className="text-[11px] text-slate-400">{audioState.activePayload.subtitle}</p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {audioState.isPlaying ? (
                  <button
                    type="button"
                    onClick={() => labAudio.stopSpeech()}
                    title="To‘xtatish"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-200 transition-colors hover:border-rose-400 hover:text-rose-300"
                  >
                    <Square className="h-3 w-3" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => audioState.activePayload && labAudio.explain(audioState.activePayload)}
                    title="Qayta tinglash"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-sky-300 transition-colors hover:border-sky-400 hover:text-white"
                  >
                    <Play className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    labAudio.stopSpeech();
                    setTranscriptVisible(false);
                  }}
                  title="Yopish"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-400 transition-colors hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {audioState.activePayload.formula && (
              <div className="mt-2 rounded bg-[#080E1C] px-2.5 py-1 font-mono text-[11px] text-amber-300">
                {audioState.activePayload.formula}
              </div>
            )}

            <p className="mt-2 text-xs leading-relaxed text-slate-200">
              {audioState.activePayload.scriptUz}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
