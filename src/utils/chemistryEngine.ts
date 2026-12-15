import { REAGENT_BY_ID } from '../data/reagents';
import { ActiveReactionOutcome, AddedReagentInstance, BeakerStatus } from '../types/chemistry';

export interface LabSimulationSummary {
  hasWater: boolean;
  waterCount: number;
  totalLiquidMl: number;
  freezingPointC: number;
  boilingPointC: number;
  totalSoluteGrams: number;
  isBoiling: boolean;
  isFrozen: boolean;
  isExtremeHeat: boolean;
  ph: number;
  reaction: ActiveReactionOutcome;
  flameColorHex: string;
}

const LIQUID_THERMAL_POINTS: Record<string, { freeze: number; boil: number }> = {
  lhe: { freeze: -272.2, boil: -268.9 },
  ln2: { freeze: -210.0, boil: -195.8 },
  lox: { freeze: -218.8, boil: -183.0 },
  lar: { freeze: -189.3, boil: -185.8 },
  lch4: { freeze: -182.5, boil: -161.5 },
  diethyl_ether: { freeze: -116.3, boil: 34.6 },
  nh3: { freeze: -20.0, boil: 38.0 },
  acetone: { freeze: -94.7, boil: 56.0 },
  br2_liq: { freeze: -7.2, boil: 58.8 },
  chloroform: { freeze: -63.5, boil: 61.2 },
  ch3oh: { freeze: -97.6, boil: 64.7 },
  hexane: { freeze: -95.3, boil: 68.7 },
  ethyl_acetate: { freeze: -83.6, boil: 77.1 },
  c2h5oh: { freeze: -114.1, boil: 78.4 },
  benzene: { freeze: 5.5, boil: 80.1 },
  isopropanol: { freeze: -89.0, boil: 82.6 },
  h2o: { freeze: 0.0, boil: 100.0 },
  hf_demo: { freeze: -1.0, boil: 100.0 },
  formic_acid: { freeze: 8.4, boil: 100.8 },
  naclo: { freeze: -6.0, boil: 101.0 },
  ki_sol: { freeze: -2.5, boil: 101.2 },
  kmno4_sol: { freeze: -1.5, boil: 101.2 },
  fecl3_sol: { freeze: -4.0, boil: 101.4 },
  cuso4_sol: { freeze: -2.0, boil: 101.5 },
  koh_sol: { freeze: -5.0, boil: 102.0 },
  hcl: { freeze: -18.0, boil: 105.0 },
  brine_sol: { freeze: -21.1, boil: 108.7 },
  toluene: { freeze: -95.0, boil: 110.6 },
  ch3cooh: { freeze: 16.6, boil: 118.1 },
  hno3: { freeze: -22.0, boil: 120.5 },
  h2o2: { freeze: -0.4, boil: 150.2 },
  h3po4: { freeze: -10.0, boil: 158.0 },
  dmso: { freeze: 18.5, boil: 189.0 },
  eth_glycol: { freeze: -12.9, boil: 197.3 },
  glycerol: { freeze: 17.8, boil: 290.0 },
  olive_oil: { freeze: -6.0, boil: 300.0 },
  h2so4: { freeze: 10.3, boil: 337.0 },
  hg_liq: { freeze: -38.8, boil: 356.7 },
  ga_liq: { freeze: 29.8, boil: 2204.0 },
};

export function evaluateLabState(
  addedReagents: AddedReagentInstance[],
  temperatureC: number,
  evaporatedMl = 0,
  beakerStatus: BeakerStatus = 'intact',
): LabSimulationSummary {
  const activeItems = addedReagents.filter((r) => r.amountGrams > 0.01);
  const ids = new Set(activeItems.map((r) => r.reagentId));

  let liquidCount = 0;
  let totalLiquidMl = 0;
  let totalSoluteGrams = 0;
  let boilingDelta = 0;
  let ph = 7.0;
  let flameColorHex = '#38BDF8';
  let primaryLiquidId: string | null = null;

  for (const item of activeItems) {
    const reagent = REAGENT_BY_ID.get(item.reagentId);
    if (!reagent) continue;

    const isLiquid = reagent.state === 'suyuq' || reagent.state === 'eritma';
    if (isLiquid) {
      liquidCount += 1;
      totalLiquidMl += item.amountGrams;
      if (!primaryLiquidId || (primaryLiquidId === 'h2o' && reagent.category !== 'indicator')) {
        primaryLiquidId = reagent.id;
      }
    } else {
      totalSoluteGrams += item.amountGrams;
    }

    if (reagent.boilingElevationPerUnit && reagent.category !== 'solvent') {
      boilingDelta += reagent.boilingElevationPerUnit * item.dissolvedFraction;
    }
    ph += reagent.phEffect;
    if (reagent.flameColor) {
      flameColorHex = reagent.flameColor;
    }
  }

  const hasWater = totalLiquidMl > 0.1;
  ph = Math.max(0.5, Math.min(13.8, Number(ph.toFixed(1))));

  // Compute physical freezing & boiling points based on the active liquid(s)
  let baseFreeze = 0.0;
  let baseBoil = 100.0;

  if (ids.has('h2o') && ids.has('eth_glycol')) {
    // Water + ethylene glycol antifreeze mixture
    baseFreeze = -37.0;
    baseBoil = 108.5;
  } else if (ids.has('h2o') && (ids.has('c2h5oh') || ids.has('ch3oh') || ids.has('isopropanol'))) {
    // Alcohol-water mixture
    baseFreeze = -22.0;
    baseBoil = 84.0;
  } else if (ids.has('h2o') && ids.has('h2so4')) {
    baseFreeze = -12.0;
    baseBoil = 106.0;
  } else if (ids.has('h2o') && ids.has('ch3cooh')) {
    baseFreeze = -5.0;
    baseBoil = 101.0;
  } else if (ids.has('h2o') && ids.has('h2o2')) {
    baseFreeze = -5.0;
    baseBoil = 102.0;
  } else if (primaryLiquidId && LIQUID_THERMAL_POINTS[primaryLiquidId]) {
    const pts = LIQUID_THERMAL_POINTS[primaryLiquidId];
    baseFreeze = pts.freeze;
    baseBoil = pts.boil;
  }

  if (ids.has('nacl') && ids.has('h2o')) {
    baseFreeze = Math.min(baseFreeze, -6.0);
  }

  const extraBoilLift = primaryLiquidId === 'ga_liq' ? 0 : Math.min(16, Math.max(0, boilingDelta));
  const boilingPointC = Number((baseBoil + extraBoilLift).toFixed(1));
  const freezingPointC = Number(baseFreeze.toFixed(1));

  const isFrozen = hasWater && temperatureC <= freezingPointC;
  const isBoiling = hasWater && !isFrozen && temperatureC >= boilingPointC;
  const isExtremeHeat = temperatureC >= 1200;

  const reaction = detectReaction(
    ids,
    temperatureC,
    ph,
    hasWater,
    isBoiling,
    boilingPointC,
    freezingPointC,
    isFrozen,
    evaporatedMl,
    beakerStatus,
  );

  return {
    hasWater,
    waterCount: liquidCount,
    totalLiquidMl: Number(totalLiquidMl.toFixed(1)),
    freezingPointC,
    boilingPointC,
    totalSoluteGrams,
    isBoiling,
    isFrozen,
    isExtremeHeat,
    ph,
    reaction,
    flameColorHex,
  };
}

function detectReaction(
  ids: Set<string>,
  temperatureC: number,
  ph: number,
  hasWater: boolean,
  isBoiling: boolean,
  boilingPointC: number,
  freezingPointC: number,
  isFrozen: boolean,
  evaporatedMl: number,
  beakerStatus: BeakerStatus,
): ActiveReactionOutcome {
  if (beakerStatus === 'melted') {
    return {
      id: 'rxn-beaker-melted',
      titleUz: 'Shisha stakan erib ketdi!',
      equation: `SiO₂·B₂O₃ (shisha) —(${temperatureC.toFixed(0)} °C ≥ 1350 °C)→ Suyuq shisha eritmasi`,
      liquidColorHex: '#FB923C',
      liquidOpacity: 0.85,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 0,
      flameColorHex: '#FACC15',
      explanationUz:
        'Harorat borosilikat shishaning erish nuqtasidan (~1350 °C) oshib ketgani uchun idishning o‘zi ham yumshab, erib tushdi. Tajribani davom ettirish uchun yangi stakan qo‘ying.',
    };
  }

  if (beakerStatus === 'cracked') {
    return {
      id: 'rxn-beaker-cracked',
      titleUz: 'Muz kengayishidan shisha yorildi!',
      equation: 'H₂O (suyuq) → H₂O (muz, hajm +9%) → Shisha yorilishi',
      liquidColorHex: '#BAE6FD',
      liquidOpacity: 0.78,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz:
        'Suv muzlaganda molekulalar orasidagi masofa ortib, hajmi ~9% ga kengayadi. Muz hajmi stakan sig‘imidan oshgani uchun borosilikat shisha yorilib ketdi!',
    };
  }

  if (ids.size === 0) {
    return {
      id: 'rxn-empty',
      titleUz: evaporatedMl > 0.5 ? 'Suyuqlik to‘liq bug‘lanib ketdi' : 'Stakan bo‘sh',
      equation: evaporatedMl > 0.5 ? `Bug‘ buluti: ${evaporatedMl.toFixed(0)} ml · Kondensatsiya kutilmoqda` : 'Stakanda hali modda yo‘q',
      liquidColorHex: '#38BDF8',
      liquidOpacity: 0.34,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz:
        evaporatedMl > 0.5
          ? `Gorelka ta’sirida barcha suyuqlik (${evaporatedMl.toFixed(0)} ml) bug‘lanib ketdi. 3–4 daqiqadan so‘ng bug‘ kondensatlanib stakanga qaytib tushadi.`
          : 'Pastki paneldan "Suyuqliklar (45)" bo‘limini ochib suv, suyuq azot, simob, atseton yoki boshqa suyuqliklardan birini quying.',
    };
  }

  if (!hasWater) {
    return {
      id: 'rxn-dry',
      titleUz:
        evaporatedMl > 0.5
          ? 'Suyuqlik bug‘landi — quruq qoldiq'
          : temperatureC >= 1200
            ? `Quruq termik rejim (${temperatureC.toFixed(0)} °C)`
            : 'Quruq moddalar (suyuqliksiz)',
      equation: evaporatedMl > 0.5 ? `Quruq kristallar · Bug‘da ${evaporatedMl.toFixed(0)} ml` : 'Qattiq faza · Suyuqlik qo‘shing',
      liquidColorHex: '#38BDF8',
      liquidOpacity: 0.34,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz:
        evaporatedMl > 0.5
          ? `Erituvchi to‘liq bug‘lanib, tubida qattiq moddalar qayta kristallandi. 3–4 daqiqadan so‘ng ${evaporatedMl.toFixed(0)} ml bug‘ kondensatlanib qaytib tushadi.`
          : 'Stakanda hozir faqat qattiq moddalar bor. Reaksiya yoki erishni ko‘rish uchun suv yoxud boshqa suyuqlik quying.',
    };
  }

  const hasCu = ids.has('cuso4') || ids.has('cuso4_sol') || ids.has('cucl2') || ids.has('cu_no3');
  const hasKi = ids.has('ki') || ids.has('ki_sol');
  const hasFe3 = ids.has('fecl3') || ids.has('fecl3_sol') || ids.has('fe_no3');
  const hasCl = ids.has('nacl') || ids.has('brine_sol') || ids.has('hcl') || ids.has('kcl') || ids.has('cacl2') || ids.has('bacl2') || ids.has('fecl3') || ids.has('fecl3_sol');
  const hasSO4 = ids.has('h2so4') || ids.has('cuso4') || ids.has('cuso4_sol') || ids.has('na2so4') || ids.has('mgso4') || ids.has('znso4') || ids.has('feso4');
  const hasOH = ids.has('naoh') || ids.has('koh') || ids.has('koh_sol');
  const hasKMnO4 = ids.has('kmno4') || ids.has('kmno4_sol');

  // 1. Pb(NO3)2 + KI -> Golden Rain PbI2
  if (ids.has('pbno3') && hasKi) {
    return {
      id: 'rxn-golden-rain',
      titleUz: 'Oltin yomg‘ir reaksiyasi (PbI₂)',
      equation: 'Pb(NO₃)₂ + 2KI → PbI₂↓ + 2KNO₃',
      liquidColorHex: '#FEF08A',
      liquidOpacity: 0.58,
      precipitateColorHex: '#FACC15',
      precipitateNameUz: 'Qo‘rg‘oshin(II) yodid (tilla kristallar)',
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 2,
      flameColorHex: null,
      explanationUz: 'Qo‘rg‘oshin(II) nitrat va kaliy yodid reaksiyasidan tilla-sariq yaltiroq PbI₂ kristallari cho‘kmaga tushmoqda.',
    };
  }

  // 2. FeCl3 + KSCN -> Blood red Fe(SCN)3
  if (hasFe3 && ids.has('kscn')) {
    return {
      id: 'rxn-fe-scn',
      titleUz: 'Temir(III) rodanid qon-qizil kompleksi',
      equation: 'Fe³⁺ + 3SCN⁻ → [Fe(SCN)₃]',
      liquidColorHex: '#991B1B',
      liquidOpacity: 0.86,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 1,
      flameColorHex: null,
      explanationUz: 'Temir(III) ionlari rodanid ionlari bilan birikib to‘q qon-qizil rangli kompleks eritma hosil qildi.',
    };
  }

  // 3. AgNO3 + Cl- -> AgCl white precipitate
  if (ids.has('agno3') && hasCl) {
    return {
      id: 'rxn-agcl',
      titleUz: 'Kumush xlorid oq cho‘kmasi',
      equation: 'Ag⁺ + Cl⁻ → AgCl↓',
      liquidColorHex: '#E2E8F0',
      liquidOpacity: 0.55,
      precipitateColorHex: '#F8FAFC',
      precipitateNameUz: 'Kumush xlorid (AgCl) oq tvorogsimon cho‘kma',
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 1,
      flameColorHex: null,
      explanationUz: 'Kumush ionlari xlorid ionlari bilan suvda erimaydigan oq AgCl cho‘kmasini hosil qildi.',
    };
  }

  // 4. Ba2+ + SO4 2- -> BaSO4 white precipitate
  if ((ids.has('bacl2') || ids.has('baoh2')) && hasSO4) {
    return {
      id: 'rxn-baso4',
      titleUz: 'Bariy sulfat oq cho‘kmasi',
      equation: 'Ba²⁺ + SO₄²⁻ → BaSO₄↓',
      liquidColorHex: '#E2E8F0',
      liquidOpacity: 0.62,
      precipitateColorHex: '#FFFFFF',
      precipitateNameUz: 'Bariy sulfat (BaSO₄) zich oq cho‘kma',
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 3,
      flameColorHex: '#84CC16',
      explanationUz: 'Bariy va sulfat ionlari uchrashib kislotalarda ham erimaydigan oq BaSO₄ cho‘kmasini berdi.',
    };
  }

  // 5. H2O2 + KI or MnO2 or KMnO4 -> vigorous O2 foam plume
  if (ids.has('h2o2') && (hasKi || ids.has('mno2') || hasKMnO4)) {
    return {
      id: 'rxn-h2o2-o2',
      titleUz: 'Vodorod peroksidning shiddatli katalitik parchalanishi',
      equation: '2H₂O₂ → 2H₂O + O₂↑ + Issiqlik',
      liquidColorHex: hasKi ? '#FDE047' : hasKMnO4 ? '#9333EA' : '#334155',
      liquidOpacity: 0.68,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'O2',
      gasRate: 1.0,
      exothermicDeltaC: 34,
      flameColorHex: null,
      hazardLevel: 'vigorous',
      hazardBadgeUz: 'SHIDDATLI EKZOTERMIK · TEZKOR KISLOROD VA KO‘PIK',
      effectType: 'foam-plume',
      explanationUz: 'Katalizator ta’sirida vodorod peroksid jadal kislorod (O₂) pufakchalari, issiq bug‘ va ko‘pik oqimi chiqarib parchalanmoqda.',
    };
  }

  // 6. Soda / Carbonate + Acid -> CO2 gas
  if (
    (ids.has('nahco3') || ids.has('na2co3') || ids.has('caco3') || ids.has('k2co3') || ids.has('cu_co3')) &&
    (ids.has('hcl') || ids.has('ch3cooh') || ids.has('h2so4') || ids.has('hno3') || ids.has('citric') || ids.has('formic_acid'))
  ) {
    return {
      id: 'rxn-co2',
      titleUz: 'Karbonat va kislota: CO₂ gazi ajralishi',
      equation: 'HCO₃⁻ + H⁺ → H₂O + CO₂↑',
      liquidColorHex: ids.has('cu_co3') ? '#0EA5E9' : '#BAE6FD',
      liquidOpacity: 0.48,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'CO2',
      gasRate: 0.9,
      exothermicDeltaC: 4,
      flameColorHex: null,
      hazardLevel: 'caution',
      hazardBadgeUz: 'JADAL GAZ (CO₂) KO‘PIKLANISHI',
      effectType: 'none',
      explanationUz: 'Kislota ta’sirida karbonat parchalanib jadal karbonat angidrid (CO₂) gazi pufakchalari ko‘tarilmoqda.',
    };
  }

  // 7. Active metal (Zn, Mg, Fe, Al) + Acid -> H2 gas + heat
  if ((ids.has('zn_m') || ids.has('mg_m') || ids.has('fe_m') || ids.has('al_m')) && (ids.has('hcl') || ids.has('h2so4') || ids.has('formic_acid') || ids.has('hno3'))) {
    const isFe = ids.has('fe_m');
    const isMg = ids.has('mg_m');
    return {
      id: 'rxn-h2',
      titleUz: isMg ? 'Magniy va kislota: Shiddatli vodorod ajralishi' : 'Metall va kislota: Vodorod (H₂) ajralishi',
      equation: 'M + 2H⁺ → M²⁺ + H₂↑ + Q',
      liquidColorHex: isFe ? '#6EE7B7' : '#BAE6FD',
      liquidOpacity: 0.48,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'H2',
      gasRate: isMg ? 1.0 : 0.82,
      exothermicDeltaC: isMg ? 28 : 16,
      flameColorHex: isMg ? '#FFFFFF' : null,
      hazardLevel: isMg ? 'danger' : 'caution',
      hazardBadgeUz: isMg ? 'SHIDDATLI · VODOROD GAZI VA ISSIQLIK' : 'OGOHLANTIRISH · VODOROD (H₂) AJRALISHI',
      effectType: isMg ? 'spark-burst' : 'acid-heat',
      explanationUz: 'Metall kislotadan vodorodni siqib chiqarmoqda — stakan ichida vodorod pufakchalari faol ko‘tarilib harorat ortmoqda.',
    };
  }

  // 8. Na / K / Li / Ca + Water -> Vigorous Exothermic Spark Burst + H2 + alkaline
  if ((ids.has('na_m') || ids.has('k_m') || ids.has('li_m') || ids.has('ca_m')) && (ids.has('h2o') || ids.has('brine_sol'))) {
    const isPhenol = ids.has('phenolphthalein');
    const isK = ids.has('k_m');
    const isNa = ids.has('na_m');
    const isCa = ids.has('ca_m');
    return {
      id: 'rxn-alkali-water',
      titleUz: isK
        ? 'Kaliy + Suv: Shiddatli binafsha alangali reaksiya!'
        : isNa
          ? 'Natriy + Suv: Shiddatli uchqunli reaksiya!'
          : 'Faol metallning suv bilan reaksiyasi',
      equation: isK
        ? '2K + 2H₂O → 2KOH + H₂↑ + Q (Binafsha uchqun)'
        : '2Na + 2H₂O → 2NaOH + H₂↑ + Q',
      liquidColorHex: isPhenol ? '#EC4899' : isCa ? '#E2E8F0' : '#7DD3FC',
      liquidOpacity: isPhenol ? 0.65 : 0.48,
      precipitateColorHex: isCa ? '#F8FAFC' : null,
      precipitateNameUz: isCa ? 'Kalsiy gidroksid loyqasi' : null,
      gasType: 'H2',
      gasRate: 1.0,
      exothermicDeltaC: isK ? 58 : isNa ? 46 : isCa ? 20 : 30,
      flameColorHex: isK ? '#C084FC' : ids.has('li_m') ? '#DC143C' : '#FACC15',
      hazardLevel: isCa ? 'caution' : 'vigorous',
      hazardBadgeUz: isK
        ? 'SHIDDATLI REAKSIYA · BINAFSHA ALANGA VA UCHQUN'
        : isNa
          ? 'SHIDDATLI REAKSIYA · SARIQ UCHQUN VA VODOROD'
          : isCa
            ? 'FAOL REAKSIYA · VODOROD AJRALISHI'
            : 'SHIDDATLI REAKSIYA · QIRMIZI UCHQUN',
      effectType: isCa ? 'acid-heat' : 'spark-burst',
      explanationUz: 'Ishqoriy metall suv bilan shiddatli ekzotermik reaksiyaga kirishib vodorod gazi, uchqunlar va ishqoriy muhit hosil qilmoqda.',
    };
  }

  // 8b. Strong Acid + Strong Base -> Vigorous Exothermic Neutralization
  if (
    (ids.has('h2so4') || ids.has('hcl') || ids.has('hno3')) &&
    hasOH
  ) {
    return {
      id: 'rxn-neutralization-exo',
      titleUz: 'Kuchli kislota va ishqor: Ekzotermik neytrallanish',
      equation: 'H⁺ + OH⁻ → H₂O + Q (ΔT keskin ortishi)',
      liquidColorHex: ids.has('phenolphthalein') && ph > 8.1 ? '#EC4899' : '#BAE6FD',
      liquidOpacity: 0.48,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'steam',
      gasRate: 0.85,
      exothermicDeltaC: 42,
      flameColorHex: null,
      hazardLevel: 'danger',
      hazardBadgeUz: 'XAVFLI EKZOTERMIK NEYTRALLANISH · ISSIQ BUG‘',
      effectType: 'acid-heat',
      explanationUz: 'Kuchli kislota va kuchli ishqor aralashganda keskin issiqlik ajralib, eritma harorati ko‘tariladi va bug‘ chiqadi.',
    };
  }

  // 8c. Cryogenic liquid (LN2 / LHe / LAr / LOX) + Water -> Thick Cryogenic Fog Plume
  if ((ids.has('ln2') || ids.has('lhe') || ids.has('lar') || ids.has('lox')) && ids.has('h2o') && temperatureC > -40) {
    return {
      id: 'rxn-cryo-fog',
      titleUz: 'Kriogen suyuqlik + Suv: Qalin oq tuman oqimi',
      equation: 'N₂(suyuq, -196 °C) + H₂O → N₂↑ + Qalin kondensat tumani',
      liquidColorHex: '#BAE6FD',
      liquidOpacity: 0.56,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'steam',
      gasRate: 1.0,
      exothermicDeltaC: -36,
      flameColorHex: null,
      hazardLevel: 'caution',
      hazardBadgeUz: 'KRIOGEN BUG‘LANISH · QALIN OQ TUMAN',
      effectType: 'cryo-fog',
      explanationUz: 'O‘ta sovuq kriogen suyuqlik suv bilan uchrashganda keskin bug‘lanib, stakan og‘zidan qalin oq tuman oqimi ko‘tariladi.',
    };
  }

  // 9. CaC2 + Water -> C2H2 gas + flare if hot
  if (ids.has('cac2') && (ids.has('h2o') || ids.has('brine_sol'))) {
    const flaring = temperatureC >= 80;
    return {
      id: 'rxn-c2h2',
      titleUz: flaring ? 'Kalsiy karbid + Issiqlik: Atsetilen alangasi!' : 'Kalsiy karbid gidrolizi (Atsetilen)',
      equation: 'CaC₂ + 2H₂O → Ca(OH)₂↓ + C₂H₂↑',
      liquidColorHex: '#CBD5E1',
      liquidOpacity: 0.62,
      precipitateColorHex: '#F1F5F9',
      precipitateNameUz: 'So‘ndirilgan ohak loyqasi',
      gasType: 'C2H2',
      gasRate: 0.92,
      exothermicDeltaC: 22,
      flameColorHex: '#F59E0B',
      hazardLevel: 'danger',
      hazardBadgeUz: flaring ? 'YONUVCHI ATSETILEN ALANGASI!' : 'YONUVCHI ATSETILEN GAZI (C₂H₂)',
      effectType: flaring ? 'flame-flare' : 'acid-heat',
      explanationUz: 'Kalsiy karbid suv bilan reaksiyaga kirishib yonuvchi atsetilen gazi ajratib chiqarmoqda.',
    };
  }

  // 10. Fe + Cu2+ -> FeSO4 (green) + Cu precipitate
  if (ids.has('fe_m') && hasCu) {
    return {
      id: 'rxn-fe-cu',
      titleUz: 'Temir bilan misni siqib chiqarish',
      equation: 'Fe + Cu²⁺ → Fe²⁺ + Cu↓',
      liquidColorHex: '#34D399',
      liquidOpacity: 0.56,
      precipitateColorHex: '#D97706',
      precipitateNameUz: 'Toza qizil mis (Cu) qatlami',
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 8,
      flameColorHex: '#22D3EE',
      explanationUz: 'Temir mis tuzidan misni siqib chiqardi: eritma ko‘kdan yashil tusga o‘tdi va qizil mis cho‘kdi.',
    };
  }

  // 11. Glycerol + Cu2+ + OH- -> Deep royal-blue Copper(II) glycerate complex
  if (ids.has('glycerol') && hasCu && hasOH) {
    return {
      id: 'rxn-cu-glycerol',
      titleUz: 'Mis(II) glitserat to‘q ko‘k kompleksi',
      equation: 'Cu(OH)₂↓ + 2C₃H₈O₃ → [Cu(C₃H₆O₃)₂]²⁻ (ko‘k)',
      liquidColorHex: '#1D4ED8',
      liquidOpacity: 0.82,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.65 : 0,
      exothermicDeltaC: 2,
      flameColorHex: '#22D3EE',
      explanationUz: 'Ko‘p atomli spirt glitserin mis(II) gidroksid cho‘kmasini eritib, yorqin to‘q ko‘k mis glitserat kompleksini hosil qildi.',
    };
  }

  // 12. Cu2+ + OH- -> Cu(OH)2 (or CuO when heated > 75°C)
  if (hasCu && hasOH) {
    const decomposed = temperatureC >= 75;
    return {
      id: 'rxn-cuoh2',
      titleUz: decomposed ? 'Cu(OH)₂ ning qora CuO ga parchalanishi' : 'Mis(II) gidroksid havorang cho‘kmasi',
      equation: decomposed ? 'Cu(OH)₂ —(t°)→ CuO↓ (qora) + H₂O' : 'Cu²⁺ + 2OH⁻ → Cu(OH)₂↓',
      liquidColorHex: '#BAE6FD',
      liquidOpacity: 0.45,
      precipitateColorHex: decomposed ? '#1E293B' : '#0EA5E9',
      precipitateNameUz: decomposed ? 'Mis(II) oksidi (CuO) qora cho‘kma' : 'Mis(II) gidroksid (Cu(OH)₂) cho‘kma',
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.7 : 0,
      exothermicDeltaC: 3,
      flameColorHex: '#22D3EE',
      explanationUz: decomposed
        ? 'Qizdirish natijasida havorang mis(II) gidroksid suv yo‘qotib qora mis(II) oksidiga aylandi.'
        : 'Mis(II) ionlari ishqor bilan erimaydigan havorang jelatinsimon Cu(OH)₂ cho‘kmasini hosil qildi.',
    };
  }

  // 13. Cu2+ + NH3 -> Deep azure complex
  if (hasCu && ids.has('nh3')) {
    return {
      id: 'rxn-cu-nh3',
      titleUz: 'Tetraamminmis(II) lojuvard kompleksi',
      equation: 'Cu²⁺ + 4NH₃ → [Cu(NH₃)₄]²⁺',
      liquidColorHex: '#1D4ED8',
      liquidOpacity: 0.85,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.6 : 0,
      exothermicDeltaC: 2,
      flameColorHex: '#22D3EE',
      explanationUz: 'Ammiak mis(II) ionlari bilan chuqur lojuvard ko‘k kompleks eritma hosil qildi.',
    };
  }

  // 14. KMnO4 redox decolorization
  if (hasKMnO4 && (ids.has('oxalic') || ids.has('na2so3') || ids.has('ascorbic'))) {
    return {
      id: 'rxn-kmno4-redox',
      titleUz: 'Permanganatning qaytarilib rangsizlanishi',
      equation: '2MnO₄⁻ + 5SO₃²⁻ + 6H⁺ → 2Mn²⁺ (rangsiz) + 5SO₄²⁻',
      liquidColorHex: '#E0F2FE',
      liquidOpacity: 0.36,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.6 : 0,
      exothermicDeltaC: 5,
      flameColorHex: null,
      explanationUz: 'Kuchli qaytaruvchi ta’sirida to‘q binafsha permanganat ionlari rangsiz Mn²⁺ ionlariga o‘tib eritma oqardi.',
    };
  }

  // 15. Starch + I2 -> Deep Blue
  if (ids.has('starch') && ids.has('i2_nm')) {
    return {
      id: 'rxn-starch-i2',
      titleUz: 'Yod va kraxmal ko‘k kompleksi',
      equation: 'Amiloza + I₂ → [Amiloza·I₂] (to‘q ko‘k)',
      liquidColorHex: '#1E1B4B',
      liquidOpacity: 0.88,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'none',
      gasRate: 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: 'Yod molekulalari kraxmal zanjiriga kirib to‘q ko‘k-binafsha rang hosil qildi.',
    };
  }

  // 16. Cobalt chloride thermochromism
  if (ids.has('cocl2')) {
    const isHot = temperatureC >= 65;
    return {
      id: 'rxn-cobalt',
      titleUz: isHot ? 'Kobalt kompleksi: Issiqda ko‘k faza' : 'Kobalt akva-kompleksi: Pushti faza',
      equation: '[Co(H₂O)₆]²⁺ (pushti) ⇌ [CoCl₄]²⁻ (ko‘k)',
      liquidColorHex: isHot ? '#2563EB' : '#F43F5E',
      liquidOpacity: 0.65,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.75 : 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: isHot
        ? 'Harorat ko‘tarilishi bilan muvozanat ko‘k rangli tetraxlorokobaltat kompleksiga siljidi.'
        : 'Xona haroratida pushti akva-kompleks ustunlik qiladi; 65 °C dan yuqori qizdirib ko‘ring.',
    };
  }

  // 17. Indicators check (Phenolphthalein / Methyl orange / Litmus / Bromothymol / Universal)
  if (ids.has('phenolphthalein')) {
    const isBasic = ph > 8.1;
    return {
      id: 'rxn-phenol',
      titleUz: isBasic ? 'Fenolftalein: Ishqoriy muhit (Malina rang)' : 'Fenolftalein: Neytral/Kislotali (Rangsiz)',
      equation: `pH = ${ph} · ${isBasic ? 'OH⁻ ortiqcha → Malina rang' : 'H⁺ yoki neytral → Rangsiz'}`,
      liquidColorHex: isBasic ? '#EC4899' : '#38BDF8',
      liquidOpacity: isBasic ? 0.68 : 0.34,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.7 : 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: isBasic
        ? `Eritma pH qiymati ${ph} (ishqoriy), shuning uchun fenolftalein yorqin malina-pushti rangga bo‘yaldi.`
        : `Eritma pH qiymati ${ph}, bu muhitda fenolftalein rangsiz qoladi.`,
    };
  }

  if (ids.has('methyl_orange')) {
    const color = ph < 4.5 ? '#EF4444' : ph > 7.5 ? '#FACC15' : '#F97316';
    return {
      id: 'rxn-mo',
      titleUz: `Metil zarg‘aldoq (pH ${ph})`,
      equation: `pH = ${ph} → ${ph < 4.5 ? 'Qizil (kislota)' : ph > 7.5 ? 'Sariq (ishqor)' : 'Zarg‘aldoq (neytral)'}`,
      liquidColorHex: color,
      liquidOpacity: 0.62,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.7 : 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: `Metil zarg‘aldoq indikatori pH ${ph} muhitini rang o‘zgarishi orqali ko‘rsatmoqda.`,
    };
  }

  if (ids.has('litmus')) {
    const color = ph < 6.0 ? '#EF4444' : ph > 8.0 ? '#2563EB' : '#8B5CF6';
    return {
      id: 'rxn-litmus',
      titleUz: `Lakmus indikatori (pH ${ph})`,
      equation: `pH = ${ph} → ${ph < 6 ? 'Qizil (kislota)' : ph > 8 ? 'Ko‘k (ishqor)' : 'Binafsha (neytral)'}`,
      liquidColorHex: color,
      liquidOpacity: 0.64,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.7 : 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: `Lakmus eritmasi pH ${ph} bo‘lgan muhitda ${ph < 6 ? 'qizil' : ph > 8 ? 'ko‘k' : 'binafsha'} rangni ko‘rsatmoqda.`,
    };
  }

  if (ids.has('bromothymol')) {
    const color = ph < 6.0 ? '#FACC15' : ph > 7.8 ? '#2563EB' : '#10B981';
    return {
      id: 'rxn-btb',
      titleUz: `Bromtimol ko‘ki (pH ${ph})`,
      equation: `pH = ${ph} → ${ph < 6 ? 'Sariq (kislota)' : ph > 7.8 ? 'Ko‘k (ishqor)' : 'Yashil (neytral)'}`,
      liquidColorHex: color,
      liquidOpacity: 0.64,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.7 : 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: `Bromtimol ko‘ki pH ${ph} muhitida ${ph < 6 ? 'sariq' : ph > 7.8 ? 'ko‘k' : 'yashil'} rangga kirdi.`,
    };
  }

  if (ids.has('universal_ind')) {
    const color = ph < 3 ? '#EF4444' : ph < 6 ? '#F97316' : ph <= 8 ? '#22C55E' : ph <= 10.5 ? '#0EA5E9' : '#7C3AED';
    return {
      id: 'rxn-ui',
      titleUz: `Universal indikator (pH ${ph})`,
      equation: `pH = ${ph} · Kamalak spektri`,
      liquidColorHex: color,
      liquidOpacity: 0.66,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.7 : 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: `Universal indikator pH ${ph} darajasiga mos rang spektrini ko‘rsatmoqda.`,
    };
  }

  // 18. Antifreeze (Water + Ethylene glycol)
  if (ids.has('eth_glycol') && ids.has('h2o')) {
    return {
      id: 'rxn-antifreeze',
      titleUz: isBoiling ? `Antifriz eritmasi qaynashi (${boilingPointC} °C)` : 'Etilen glikol + Suv (Antifriz)',
      equation: `C₂H₆O₂ + H₂O · T_muzlash = ${freezingPointC} °C · T_qaynash = ${boilingPointC} °C`,
      liquidColorHex: '#34D399',
      liquidOpacity: 0.46,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isBoiling ? 'steam' : 'none',
      gasRate: isBoiling ? 0.75 : 0,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: isBoiling
        ? `Etilen glikol va suv aralashmasi ${boilingPointC} °C da qaynashga kirdi.`
        : `Etilen glikol suv molekulalari orasidagi vodorod bog‘lanishini o‘zgartirib, muzlash haroratini ${freezingPointC} °C gacha tushirdi.`,
    };
  }

  // 19. NaCl / Brine + Water
  if ((ids.has('nacl') || ids.has('brine_sol')) && hasWater) {
    return {
      id: 'rxn-nacl-h2o',
      titleUz: isFrozen
        ? `Sho‘r suv muzlashi (${freezingPointC} °C)`
        : isBoiling
          ? 'Tuzli suvning qaynashi (Ebullioskopiya)'
          : 'Osh tuzining suvda dissotsiyalanishi',
      equation: `NaCl(q) → Na⁺(aq) + Cl⁻(aq) · T_qaynash = ${boilingPointC} °C`,
      liquidColorHex: isFrozen ? '#BAE6FD' : '#38BDF8',
      liquidOpacity: isFrozen ? 0.72 : 0.40,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: isFrozen ? 'none' : isBoiling ? 'steam' : 'none',
      gasRate: isFrozen ? 0 : isBoiling ? 0.85 : 0,
      exothermicDeltaC: 0,
      flameColorHex: '#FACC15',
      explanationUz: isFrozen
        ? `Harorat ${freezingPointC} °C dan pastga tushib tuzli eritma ham kristall muzga aylandi.`
        : isBoiling
          ? `Tuzli eritma ${boilingPointC} °C da qaynashga kirdi! Tuz ionlari suv molekulalarini tutib turgani uchun qaynash nuqtasi yuqoriga ko‘tarildi.`
          : 'NaCl kristallari suvda Na⁺ va Cl⁻ ionlariga ajralib erimoqda. Aralashtirish yoki qizdirish erishni tezlashtiradi.',
    };
  }

  // 20. Sugar caramelization
  if (ids.has('sucrose') && temperatureC >= 102) {
    return {
      id: 'rxn-caramel',
      titleUz: 'Shakar eritmasining quyuqlashishi (Karamellashish)',
      equation: 'C₁₂H₂₂O₁₁(aq) + Q → Quyuq sirop / Karamel',
      liquidColorHex: '#D97706',
      liquidOpacity: 0.68,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'steam',
      gasRate: 0.8,
      exothermicDeltaC: 0,
      flameColorHex: null,
      explanationUz: 'Suv bug‘lanib harorat ko‘tarilishi bilan shakar siropi quyuqlashib karamel rangiga kirmoqda.',
    };
  }

  // 21. General pure liquid or colored solute in any of the 45+ liquids
  let liquidColorHex = '#38BDF8';
  let liquidOpacity = 0.34;
  let titleUz = 'Suyuqlik holati';
  let equation = 'H₂O(suyuq)';
  let explanationUz = 'Stakandagi suyuqlik holatini kuzating: reaktiv qo‘shing, aralashtiring yoki gorelka haroratini -270..4000 °C oralig‘ida o‘zgartiring.';

  let primaryLiquidName = 'Suv';
  let primaryLiquidFormula = 'H₂O';

  // Pass 1: base liquid color & identity
  for (const id of ids) {
    const r = REAGENT_BY_ID.get(id);
    if (r && (r.state === 'suyuq' || r.state === 'eritma')) {
      if (ids.size === 1 || r.id !== 'h2o') {
        liquidColorHex = r.solutionColorHex || r.colorHex;
        liquidOpacity = Math.max(liquidOpacity, r.opacity);
        titleUz = `${r.nameUz}`;
        equation = `${r.formula} · T_qaynash = ${boilingPointC} °C`;
        explanationUz = r.descriptionUz;
        primaryLiquidName = r.nameUz;
        primaryLiquidFormula = r.formula;
      }
    }
  }

  // Pass 2: dissolved solute overrides color/title if present
  for (const id of ids) {
    const r = REAGENT_BY_ID.get(id);
    if (r && r.state === 'qattiq' && r.solutionColorHex) {
      liquidColorHex = r.solutionColorHex;
      liquidOpacity = Math.max(liquidOpacity, r.opacity);
      titleUz = `${r.nameUz} eritmasi`;
      equation = `${r.formula} + ${primaryLiquidFormula} → Eritma`;
      explanationUz = r.descriptionUz;
    }
  }

  const hasFlammableSolvent =
    ids.has('diethyl_ether') ||
    ids.has('acetone') ||
    ids.has('c2h5oh') ||
    ids.has('ch3oh') ||
    ids.has('isopropanol') ||
    ids.has('hexane') ||
    ids.has('benzene') ||
    ids.has('toluene') ||
    ids.has('ethyl_acetate');

  if (hasFlammableSolvent && !isFrozen && (temperatureC >= boilingPointC - 4 || temperatureC >= 85)) {
    return {
      id: 'rxn-flammable-flare',
      titleUz: `Tez alangalanuvchi bug‘ chaqnashi! (${primaryLiquidName})`,
      equation: `${primaryLiquidFormula}(bug‘) + O₂ —(${temperatureC.toFixed(0)} °C)→ Alanga + CO₂ + H₂O`,
      liquidColorHex,
      liquidOpacity,
      precipitateColorHex: null,
      precipitateNameUz: null,
      gasType: 'steam',
      gasRate: 0.96,
      exothermicDeltaC: 0,
      flameColorHex: ids.has('ch3oh') ? '#86EFAC' : '#FB923C',
      hazardLevel: 'danger',
      hazardBadgeUz: 'XAVFLI · TEZ ALANGALANUVCHI ORGANIK BUG‘!',
      effectType: 'flame-flare',
      explanationUz: `Diqqat! ${primaryLiquidName} bug‘i yuqori haroratda tez alangalanuvchi muhit hosil qiladi — stakan ustida yorqin alanga chaqnashi kuzatilmoqda.`,
    };
  }

  if (isFrozen) {
    titleUz = `Qotgan / Muzlagan faza (${temperatureC.toFixed(0)} °C)`;
    equation = `${primaryLiquidFormula}(suyuq) → Qattiq muz/kristall · T_muzlash = ${freezingPointC} °C`;
    if (primaryLiquidIdRequiresCoolColor(ids)) {
      liquidColorHex = '#BAE6FD';
    }
    liquidOpacity = Math.max(liquidOpacity, 0.72);
    explanationUz = `Harorat ${freezingPointC} °C muzlash nuqtasidan pastga (${temperatureC.toFixed(1)} °C) tushdi — ${primaryLiquidName.toLowerCase()} qattiq fazaga o‘tdi.`;
  } else if (temperatureC >= 1200) {
    titleUz = `Ekstremal termik rejim (${temperatureC.toFixed(0)} °C)`;
    equation = `${primaryLiquidFormula} · T = ${temperatureC.toFixed(0)} °C`;
    explanationUz = `Gorelka harorati ${temperatureC.toFixed(0)} °C ga yetdi: yuqori haroratli plazma-termik muhit yuzaga kelmoqda.`;
  } else if (isBoiling) {
    titleUz = `Qaynamoqda: ${primaryLiquidName} (${temperatureC.toFixed(0)} °C)`;
    equation = `${primaryLiquidFormula} · T_qaynash = ${boilingPointC} °C`;
    explanationUz = `${primaryLiquidName} ${boilingPointC} °C qaynash haroratidan oshdi — bug‘ pufakchalari faol ko‘tarilmoqda.`;
  }

  return {
    id: 'rxn-general',
    titleUz,
    equation,
    liquidColorHex,
    liquidOpacity,
    precipitateColorHex: null,
    precipitateNameUz: null,
    gasType: isFrozen ? 'none' : isBoiling ? 'steam' : 'none',
    gasRate: isFrozen ? 0 : isBoiling ? (temperatureC >= 1000 ? 1.0 : 0.85) : 0,
    exothermicDeltaC: 0,
    flameColorHex: null,
    hazardLevel: 'none',
    effectType: 'none',
    explanationUz,
  };
}

function primaryLiquidIdRequiresCoolColor(ids: Set<string>): boolean {
  return !ids.has('hg_liq') && !ids.has('ga_liq') && !ids.has('br2_liq') && !ids.has('olive_oil');
}

