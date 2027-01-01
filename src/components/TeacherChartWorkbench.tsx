import { useEffect, useMemo, useRef, useState } from 'react';
import { BookingRecord } from '../types/booking';
import {
  COMMON_IANA_TIMEZONES,
  resolveCityGeo,
  resolveLocalDateTimeToUtc,
} from '../data/cityTimezones';
import { computeEphemeris30Direct, computeEphemeris30Sync, Ephemeris30Result } from '../engine/ephemerisCore';
import {
  analyzeBodygraph,
  ANGLE_KEYS,
  DerivedBodygraphProps,
  PLANET_ORDER_CORE,
} from '../engine/hdCalculator';
import { BodyGraph2DChart, BodyGraphHighlight, CenterHoverMode, ChannelCardMode, ChartElementClick } from './BodyGraph2DChart';
import { BasicMandala2DChart, CompositeMandalaInput } from './BasicMandala2DChart';
import { DayScrubber24h } from './DayScrubber24h';
import {
  CompositeSummaryCard,
  OverlayViewSlice,
  PartnerInputState,
  PhaseBControlBar,
  WorkbenchChartMode,
} from './PhaseBPanel';
import { analyzeCompositeCharts } from '../engine/compositeEngine';
import {
  computeReturnCycle,
  RETURN_CYCLE_LIST,
  ReturnCycleKind,
  ReturnCycleSolution,
} from '../engine/returnCycles';
import {
  computeSpanTotalDays,
  formatMinutesToHHMM,
  formatOffsetInTz,
  parseHHMMToMinutes,
  scanTimeWindowTransitions,
  TimeSpanUnit,
} from '../utils/dayScanner24h';
import { CODON_RINGS, GATE_BY_NUMBER } from '../data/mandalaData';
import {
  BODY_SYSTEM_GROUPS,
  computeHealthVulnerabilities,
} from '../data/physiologyData';
import {
  CAREER_APTITUDE_GROUPS,
  computeCareerAptitude,
} from '../data/careerAptitudeData';
import {
  getLayerPresetHighlight,
  LAYER_PRESETS,
  LayerPresetCategory,
  LayerPresetId,
  SpecialCircuitId,
} from '../data/channelCircuits';
import { pickRandomGlowColor } from '../utils/glowPalette';
import { PLANET_GLYPH_PATHS, PlanetGlyphIcon } from './PlanetGlyph';
import { UndoableTextarea } from './UndoableTextarea';
import { CompositePaletteControl } from './CompositePalettePopover';
import {
  GatePlanetContextItem,
  KnowledgeCardData,
  KnowledgeCardPopover,
  KnowledgePopoverTarget,
} from './KnowledgeCardPopover';
import { lookupHdDictionary, lookupHdLabelDictionary } from '../data/hdDictionary';
import {
  fixingSymbol,
  getPlanetLineFixing,
  PLANET_KEYWORDS,
} from '../data/planetKeywords';
import {
  compositeBodygraphWithPlanetsToPngBlob,
  compositeMandalaToPngBlob,
  ExportPlanetRow,
} from '../utils/svgToPng';
import { IS_SUPABASE_CONFIGURED, supabase } from '../services/supabaseClient';

type ChartTab = 'bodygraph' | 'mandala';
type LayerGroupKey =
  | 'view'
  | 'channelCard'
  | 'centerHover'
  | 'special'
  | 'channelType'
  | 'gateTheme'
  | 'gkSiddhi'
  | 'career'
  | 'physiology'
  | 'aminoCodon';
const DEFAULT_LAYER_GROUP_ORDER: LayerGroupKey[] = [
  'view',
  'channelCard',
  'centerHover',
  'special',
  'channelType',
  'gateTheme',
  'gkSiddhi',
  'career',
  'physiology',
  'aminoCodon',
];
const LAYER_GROUP_ORDER_STORAGE_KEY = 'hd_wb_layer_group_order_v3';

type AccordionKey = 'timeline' | 'methods' | 'props' | 'health' | 'career';
const DEFAULT_ACC_ORDER: AccordionKey[] = ['timeline', 'methods', 'props', 'health', 'career'];
const ACC_ORDER_STORAGE_KEY = 'hd_wb_acc_order_v1';

function loadAccOrder(): AccordionKey[] {
  try {
    const raw = localStorage.getItem(ACC_ORDER_STORAGE_KEY);
    if (!raw) return DEFAULT_ACC_ORDER;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_ACC_ORDER;
    const valid = parsed.filter((k): k is AccordionKey =>
      DEFAULT_ACC_ORDER.includes(k as AccordionKey)
    );
    const missing = DEFAULT_ACC_ORDER.filter((k) => !valid.includes(k));
    return [...valid, ...missing];
  } catch {
    return DEFAULT_ACC_ORDER;
  }
}

interface AminoCodonChipItem {
  key: string;
  aminoLabel: string;
  codonLabel: string;
  gates: number[];
  description: string;
}

const AMINO_CODON_CHIPS: ReadonlyArray<AminoCodonChipItem> = CODON_RINGS.map((ring) => {
  // 去掉英文與注音括號（例如 Proline 脯(ㄆㄨˊ)胺酸 → 脯胺酸）
  const cleanZh = ring.aminoAcid
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[A-Za-z\-]+/g, '')
    .trim();
  const aminoLabel =
    cleanZh === '終止密碼子' ? `終止密碼子(${ring.gates.join('/')})` : cleanZh || ring.aminoAcid;
  const codonLabel = ring.name.replace(/\*+$/g, '');
  return {
    key: ring.enName,
    aminoLabel,
    codonLabel,
    gates: ring.gates,
    description: `${codonLabel} · ${aminoLabel}（閘門 ${ring.gates.join('、')}）`,
  };
});

const DEFAULT_PROP_ORDER = [
  'Type',
  'Profile',
  'Authority',
  'Definition',
  'Incarnation Cross',
  'Variables',
  'Zen HD Mode',
  '星體週期',
] as const;
const PROP_ORDER_STORAGE_KEY = 'hd_wb_props_order_v1';

interface PlanetaryCycleStage {
  minAge: number;
  maxAge: number;
  rangeLabel: string;
  planetKey: string;
  agentLabel: string;
  keywords: string;
}

/** 對應 Notion「十、星體 Imprinting Agent」DB（7f4ec3b3-0389-4a4e-91d7-1d608ec554a8）：華德福每 7 年生命階段進程 */
const PLANETARY_CYCLE_STAGES: ReadonlyArray<PlanetaryCycleStage> = [
  { minAge: 0, maxAge: 7, rangeLabel: '0~7 歲', planetKey: 'Moon', agentLabel: '☾ 月亮', keywords: '內在驅動力' },
  { minAge: 7, maxAge: 14, rangeLabel: '7~14 歲', planetKey: 'Mercury', agentLabel: '☿ 水星', keywords: '心智、覺察、溝通、想法' },
  { minAge: 14, maxAge: 21, rangeLabel: '14~21 歲', planetKey: 'Venus', agentLabel: '♀ 金星', keywords: '理解世界的模式、美學、價值觀、社會、關係' },
  { minAge: 21, maxAge: 28, rangeLabel: '21~28 歲', planetKey: 'Mars', agentLabel: '♂ 火星', keywords: '未成熟的能量、慾望、氣勢' },
  { minAge: 28, maxAge: 35, rangeLabel: '28~35 歲', planetKey: 'Jupiter', agentLabel: '♃ 木星', keywords: '擴張、機會、保護' },
  { minAge: 35, maxAge: 42, rangeLabel: '35~42 歲', planetKey: 'Saturn', agentLabel: '♄ 土星', keywords: '校準、紀律' },
  { minAge: 42, maxAge: 49, rangeLabel: '42~49 歲', planetKey: 'Uranus', agentLabel: '♅ 天王星', keywords: '創新、反常、革命' },
  { minAge: 49, maxAge: 56, rangeLabel: '49~56 歲', planetKey: 'Neptune', agentLabel: '♆ 海王星', keywords: '神秘、幻想、靈性' },
  { minAge: 56, maxAge: 63, rangeLabel: '56~63 歲', planetKey: 'Pluto', agentLabel: '♇ 冥王星', keywords: '天真、真實' },
];

function computeCurrentPlanetaryCycle(birthDate: string): {
  age: number;
  planetKey: string | null;
  agentLabel: string;
  display: string;
} | null {
  if (!birthDate) return null;
  const m = birthDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const by = Number(m[1]);
  const bm = Number(m[2]);
  const bd = Number(m[3]);
  const now = new Date();
  let age = now.getFullYear() - by;
  const curMonth = now.getMonth() + 1;
  const curDay = now.getDate();
  if (curMonth < bm || (curMonth === bm && curDay < bd)) {
    age -= 1;
  }
  if (age < 0) age = 0;

  const stage = PLANETARY_CYCLE_STAGES.find((s) => age >= s.minAge && age < s.maxAge);
  if (stage) {
    return {
      age,
      planetKey: stage.planetKey,
      agentLabel: stage.agentLabel,
      display: `${stage.agentLabel}（${stage.rangeLabel}｜現年 ${age} 歲）· ${stage.keywords}`,
    };
  }
  return {
    age,
    planetKey: 'Pluto',
    agentLabel: '♇ 冥王星後',
    display: `63+ 歲（現年 ${age} 歲）· 完整走過 9 大星體週期`,
  };
}

function loadPropOrder(): string[] {
  try {
    const raw = localStorage.getItem(PROP_ORDER_STORAGE_KEY);
    if (!raw) return [...DEFAULT_PROP_ORDER];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_PROP_ORDER];
    const valid = parsed.filter((k): k is string =>
      (DEFAULT_PROP_ORDER as readonly string[]).includes(k)
    );
    const missing = DEFAULT_PROP_ORDER.filter((k) => !valid.includes(k));
    return [...valid, ...missing];
  } catch {
    return [...DEFAULT_PROP_ORDER];
  }
}

function loadLayerGroupOrder(): LayerGroupKey[] {
  try {
    const raw = localStorage.getItem(LAYER_GROUP_ORDER_STORAGE_KEY);
    if (!raw) return DEFAULT_LAYER_GROUP_ORDER;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_LAYER_GROUP_ORDER;
    const valid = parsed.filter((k): k is LayerGroupKey =>
      DEFAULT_LAYER_GROUP_ORDER.includes(k as LayerGroupKey)
    );
    const missing = DEFAULT_LAYER_GROUP_ORDER.filter((k) => !valid.includes(k));
    const merged = [...valid];
    for (const m of missing) {
      if (m === 'career') {
        const physIdx = merged.indexOf('physiology');
        if (physIdx !== -1) {
          merged.splice(physIdx, 0, m);
          continue;
        }
        const gkIdx = merged.indexOf('gkSiddhi');
        if (gkIdx !== -1) {
          merged.splice(gkIdx + 1, 0, m);
          continue;
        }
      }
      if (m === 'physiology') {
        const aminoIdx = merged.indexOf('aminoCodon');
        if (aminoIdx !== -1) {
          merged.splice(aminoIdx, 0, m);
          continue;
        }
      }
      merged.push(m);
    }
    return merged;
  } catch {
    return DEFAULT_LAYER_GROUP_ORDER;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function spaceZhEn(str: string): string {
  return str
    .replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, '$1 $2')
    .replace(/([A-Za-z0-9])([\u4e00-\u9fff])/g, '$1 $2');
}

/** 同步自 Notion「十六變量」資料庫之 16 種象徵動物對照表 */
const VARIABLES_ANIMAL_MAP: Record<string, string> = {
  'PRL DRR': '羊',
  'PLL DRR': '熊貓',
  'PLR DRR': '兔',
  'PRR DRR': '阿福（動物解放陣線）',
  'PRL DLR': '貓頭鷹',
  'PLL DLR': '獅子',
  'PLR DLR': '貓',
  'PRR DLR': '章魚',
  'PRL DLL': '蜜蜂',
  'PLL DLL': '鯊魚',
  'PLR DLL': '狗',
  'PRR DLL': '熊',
  'PRL DRL': '駱駝',
  'PLL DRL': '海豚',
  'PLR DRL': '馬',
  'PRR DRL': '牛',
};

function getVariablesRows(derived: DerivedBodygraphProps): Array<{ raw: string; display: string }> {
  const byPos = Object.fromEntries(derived.variables.map((v) => [v.position, v]));
  const tl = byPos.tl;
  const bl = byPos.bl;
  const tr = byPos.tr;
  const br = byPos.br;
  if (!tl || !bl || !tr || !br) return [];
  const code = `P${tr.isLeft ? 'L' : 'R'}${br.isLeft ? 'L' : 'R'} D${tl.isLeft ? 'L' : 'R'}${bl.isLeft ? 'L' : 'R'}`;
  const animal = VARIABLES_ANIMAL_MAP[code];
  const codeDisplay = animal ? `${code} · ${animal}` : code;
  const arrowRows = [tl, bl, tr, br].map((v) => {
    const label = `${v.label} ${v.isLeft ? 'L' : 'R'} ${v.color}.${v.tone}.${v.base}`;
    return { raw: label, display: label };
  });
  return [{ raw: code, display: codeDisplay }, ...arrowRows];
}

function formatVariablesString(derived: DerivedBodygraphProps): string {
  const rows = getVariablesRows(derived);
  if (rows.length === 0) return '';
  const [code, ...rest] = rows;
  return `${code.display}｜${rest.map((r) => r.display).join(' / ')}`;
}

export function TeacherChartWorkbench({
  booking,
  allBookings = [],
}: {
  booking: BookingRecord;
  allBookings?: BookingRecord[];
}) {
  const geoInit = useMemo(() => resolveCityGeo(booking.birthInfo.birthCity), [booking.birthInfo.birthCity]);
  const [ianaTz, setIanaTz] = useState<string>(geoInit.record.tz);
  const [tab, setTab] = useState<ChartTab>('bodygraph');

  // Phase B：本命 ／ 回歸盤（太陽回歸＋三大回歸） ／ 雙人合盤狀態
  const [chartMode, setChartMode] = useState<WorkbenchChartMode>('natal');
  const [overlaySlice, setOverlaySlice] = useState<OverlayViewSlice>('overlay');
  const [returnKind, setReturnKind] = useState<ReturnCycleKind>('solar');
  const [solarYear, setSolarYear] = useState<number>(() => new Date().getFullYear());
  const [lunarMonth, setLunarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [returnPassIdx, setReturnPassIdx] = useState<number>(0);
  const [returnSolution, setReturnSolution] = useState<ReturnCycleSolution | null>(null);
  const [returnLoading, setReturnLoading] = useState(false);

  const [partnerInput, setPartnerInput] = useState<PartnerInputState>({
    name: '',
    birthDate: '1992-08-18',
    birthTime: '12:00',
    birthCity: '台北',
    ianaTz: 'Asia/Taipei',
  });
  const [partnerEphem, setPartnerEphem] = useState<Ephemeris30Result | null>(null);
  const [partnerLoading, setPartnerLoading] = useState(false);
  const [partnerErr, setPartnerErr] = useState('');
  const [compHoverHl, setCompHoverHl] = useState<BodyGraphHighlight | null>(null);
  const [mandalaDisplayMode, setMandalaDisplayMode] = useState<'bodygraph' | 'allPlanets'>('bodygraph');
  const [mergedColsFolded, setMergedColsFolded] = useState(false);

  const otherBookings = useMemo(
    () => allBookings.filter((b) => b.id !== booking.id && Boolean(b.birthInfo?.birthDate)),
    [allBookings, booking.id]
  );
  const [showNodes, setShowNodes] = useState(true);
  const [showChiron, setShowChiron] = useState(false);
  const chironAutoOpenedRef = useRef(false);
  const [showLilith, setShowLilith] = useState(false);

  // 進入凱龍回歸盤時預設自動開啟凱龍顯示；離開凱龍回歸盤時若為自動開啟則自動還原
  useEffect(() => {
    const isChironReturn = chartMode === 'return' && returnKind === 'chiron';
    if (isChironReturn) {
      if (!showChiron) {
        chironAutoOpenedRef.current = true;
        setShowChiron(true);
      }
    } else if (chironAutoOpenedRef.current) {
      chironAutoOpenedRef.current = false;
      setShowChiron(false);
    }
    // 僅於模式／回歸盤種類切換時觸發，保留老師於齒輪內手動切換凱龍之自由
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartMode, returnKind]);
  const [showAngles, setShowAngles] = useState(false);
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [timelineAccOpen, setTimelineAccOpen] = useState(false);
  const [methodsAccOpen, setMethodsAccOpen] = useState(false);
  const [propsAccOpen, setPropsAccOpen] = useState(false);
  const [healthAccOpen, setHealthAccOpen] = useState(false);
  const [careerAccOpen, setCareerAccOpen] = useState(false);
  const [accOrder, setAccOrder] = useState<AccordionKey[]>(loadAccOrder);
  const [draggingAcc, setDraggingAcc] = useState<AccordionKey | null>(null);
  const [dragOverAcc, setDragOverAcc] = useState<AccordionKey | null>(null);

  const handleReorderAcc = (fromKey: AccordionKey, toKey: AccordionKey) => {
    if (fromKey === toKey) return;
    setAccOrder((prev) => {
      const next = prev.filter((k) => k !== fromKey);
      const targetIdx = next.indexOf(toKey);
      if (targetIdx === -1) return prev;
      next.splice(targetIdx, 0, fromKey);
      try {
        localStorage.setItem(ACC_ORDER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 忽略本機儲存限制
      }
      return next;
    });
  };
  const [aminoCodonMode, setAminoCodonMode] = useState<'amino' | 'codon'>('amino');
  const [aminoCodonCollapsed, setAminoCodonCollapsed] = useState(true);
  const aminoLongPressTimerRef = useRef<number | null>(null);
  const aminoLongPressFiredRef = useRef(false);
  const [physiologyCollapsed, setPhysiologyCollapsed] = useState(true);
  const physLongPressTimerRef = useRef<number | null>(null);
  const physLongPressFiredRef = useRef(false);

  const initialMinutes = useMemo(
    () => parseHHMMToMinutes(booking.birthInfo.birthTime || '12:00'),
    [booking.birthInfo.birthTime]
  );
  const [scrubMinutes, setScrubMinutes] = useState<number>(initialMinutes);
  const [spanCount, setSpanCount] = useState<number>(1);
  const [spanUnit, setSpanUnit] = useState<TimeSpanUnit>('day');

  useEffect(() => {
    setScrubMinutes(initialMinutes);
  }, [booking.id, initialMinutes]);

  // 展開老師解讀工作臺時解除頂部 .top-bar 釘選，讓工作臺可滑動隱藏頁首；離開工作臺自動恢復釘選
  useEffect(() => {
    document.body.classList.add('wb-workbench-open');
    return () => {
      document.body.classList.remove('wb-workbench-open');
    };
  }, []);

  const spanDays = useMemo(() => computeSpanTotalDays(spanCount, spanUnit), [spanCount, spanUnit]);
  const isTimeCalibrated = scrubMinutes !== initialMinutes;
  const [channelCardMode, setChannelCardMode] = useState<ChannelCardMode>('channel');
  const [centerHoverMode, setCenterHoverMode] = useState<CenterHoverMode>('centerWithGates');
  const [layerGroupOrder, setLayerGroupOrder] = useState<LayerGroupKey[]>(loadLayerGroupOrder);
  const [draggingLayerGroup, setDraggingLayerGroup] = useState<LayerGroupKey | null>(null);
  const [dragOverLayerGroup, setDragOverLayerGroup] = useState<LayerGroupKey | null>(null);
  const [propOrder, setPropOrder] = useState<string[]>(loadPropOrder);
  const [draggingProp, setDraggingProp] = useState<string | null>(null);
  const [dragOverProp, setDragOverProp] = useState<string | null>(null);
  const [activeLayerPreset, setActiveLayerPreset] = useState<{ id: LayerPresetId; color: string } | null>(null);
  const [activeAminoCodon, setActiveAminoCodon] = useState<{ key: string; gates: number[]; color: string } | null>(null);
  const [hoverAminoCodon, setHoverAminoCodon] = useState<{ key: string; gates: number[]; color: string } | null>(null);

  const handleReorderProp = (fromCat: string, toCat: string) => {
    if (fromCat === toCat) return;
    setPropOrder((prev) => {
      const next = prev.filter((k) => k !== fromCat);
      const targetIdx = next.indexOf(toCat);
      if (targetIdx === -1) return prev;
      next.splice(targetIdx, 0, fromCat);
      try {
        localStorage.setItem(PROP_ORDER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 忽略本機儲存限制
      }
      return next;
    });
  };

  const handleReorderLayerGroup = (fromKey: LayerGroupKey, toKey: LayerGroupKey) => {
    if (fromKey === toKey) return;
    setLayerGroupOrder((prev) => {
      const next = prev.filter((k) => k !== fromKey);
      const targetIdx = next.indexOf(toKey);
      if (targetIdx === -1) return prev;
      next.splice(targetIdx, 0, fromKey);
      try {
        localStorage.setItem(LAYER_GROUP_ORDER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 忽略本機儲存限制
      }
      return next;
    });
  };
  const [hoverLayerPreset, setHoverLayerPreset] = useState<{ id: LayerPresetId; color: string } | null>(null);
  const [planetHoverHl, setPlanetHoverHl] = useState<BodyGraphHighlight | null>(null);
  const [chartHoverHl, setChartHoverHl] = useState<BodyGraphHighlight | null>(null);
  const planetLongPressTimerRef = useRef<number | null>(null);
  const planetLongPressFiredRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [calcErr, setCalcErr] = useState('');
  const [ephem, setEphem] = useState<Ephemeris30Result | null>(null);

  const activeSpecialCircuit: SpecialCircuitId | null = useMemo(() => {
    const id = activeLayerPreset?.id;
    if (id === 'mystical' || id === 'material' || id === 'creative') return id;
    return null;
  }, [activeLayerPreset]);

  const toolbarPresetHl = useMemo<BodyGraphHighlight | null>(() => {
    if (hoverAminoCodon) {
      return {
        gates: hoverAminoCodon.gates,
        centers: [],
        color: hoverAminoCodon.color,
        linkedGates: hoverAminoCodon.gates,
      };
    }
    const current = hoverLayerPreset || activeLayerPreset;
    if (current) {
      const crossGates = ephem
        ? [
            ephem.personality.Sun.gate,
            ephem.personality.Earth.gate,
            ephem.design.Sun.gate,
            ephem.design.Earth.gate,
          ]
        : [];
      const data = getLayerPresetHighlight(current.id, crossGates);
      return {
        gates: data.gates,
        centers: data.centers,
        color: current.color,
        highlightGateCircles: data.highlightGateCircles,
        linkedGates: data.gates,
      };
    }
    if (activeAminoCodon) {
      return {
        gates: activeAminoCodon.gates,
        centers: [],
        color: activeAminoCodon.color,
        linkedGates: activeAminoCodon.gates,
      };
    }
    return null;
  }, [hoverAminoCodon, activeAminoCodon, hoverLayerPreset, activeLayerPreset, ephem]);

  const highlightedPlanetGates = useMemo(() => {
    const active = planetHoverHl || chartHoverHl || toolbarPresetHl;
    return new Set(active?.linkedGates ?? active?.gates ?? []);
  }, [planetHoverHl, chartHoverHl, toolbarPresetHl]);

  const highlightedPlanetGateColors = (planetHoverHl || chartHoverHl || toolbarPresetHl)?.gateColors;
  const highlightedPlanetFallbackColor = (planetHoverHl || chartHoverHl || toolbarPresetHl)?.color;

  const makePlanetHighlight = (
    gateNum: number,
    side?: 'design' | 'personality',
    bodyKey?: string
  ): BodyGraphHighlight => {
    const cid = GATE_BY_NUMBER[gateNum]?.centerId;
    const arrowPositions: Array<'tl' | 'bl' | 'tr' | 'br'> = [];
    if (side === 'design') {
      if (bodyKey === 'Sun' || bodyKey === 'Earth') arrowPositions.push('tl');
      if (bodyKey === 'North Node' || bodyKey === 'South Node') arrowPositions.push('bl');
    } else if (side === 'personality') {
      if (bodyKey === 'Sun' || bodyKey === 'Earth') arrowPositions.push('tr');
      if (bodyKey === 'North Node' || bodyKey === 'South Node') arrowPositions.push('br');
    }
    return {
      gates: [gateNum],
      centers: cid ? [cid] : [],
      color: pickRandomGlowColor(),
      highlightGateCircles: [gateNum],
      arrowPositions: arrowPositions.length > 0 ? arrowPositions : undefined,
      linkedGates: [gateNum],
    };
  };

  const makePlanetRowHandlers = (
    gateNum: number,
    side?: 'design' | 'personality',
    bodyKey?: string
  ) => ({
    onMouseEnter: () => setPlanetHoverHl(makePlanetHighlight(gateNum, side, bodyKey)),
    onMouseLeave: () => setPlanetHoverHl(null),
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      planetLongPressFiredRef.current = false;
      if (planetLongPressTimerRef.current !== null) window.clearTimeout(planetLongPressTimerRef.current);
      planetLongPressTimerRef.current = window.setTimeout(() => {
        planetLongPressFiredRef.current = true;
        planetLongPressTimerRef.current = null;
        setPlanetHoverHl(makePlanetHighlight(gateNum, side, bodyKey));
      }, 260);
    },
    onPointerUp: () => {
      if (planetLongPressTimerRef.current !== null) {
        window.clearTimeout(planetLongPressTimerRef.current);
        planetLongPressTimerRef.current = null;
      }
      if (planetLongPressFiredRef.current) {
        setPlanetHoverHl(null);
      }
    },
    onPointerCancel: () => {
      if (planetLongPressTimerRef.current !== null) {
        window.clearTimeout(planetLongPressTimerRef.current);
        planetLongPressTimerRef.current = null;
      }
      setPlanetHoverHl(null);
    },
  });

  const noteStorageKey = `hd_teacher_note_${booking.id}`;
  const notionSavedStorageKey = `hd_teacher_notion_saved_${booking.id}`;
  const [notes, setNotes] = useState<string>(() => {
    try {
      return localStorage.getItem(noteStorageKey) || '';
    } catch {
      return '';
    }
  });
  const [notionSavedState, setNotionSavedState] = useState<{
    saved: boolean;
    notesColumnId?: string;
  }>(() => {
    try {
      const raw = localStorage.getItem(notionSavedStorageKey);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return { saved: false };
  });
  const [savingNotion, setSavingNotion] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');

  // Notion 資訊卡狀態與快取（含 Profile「人類設計 Lifestyle」一句話描述與關聯跳轉歷程）
  const [cardCache, setCardCache] = useState<Record<string, KnowledgeCardData>>({});
  const [activePopover, setActivePopover] = useState<KnowledgePopoverTarget | null>(null);
  const [popoverHistory, setPopoverHistory] = useState<KnowledgePopoverTarget[]>([]);
  const [popoverLoading, setPopoverLoading] = useState(false);
  const [popoverError, setPopoverError] = useState('');

  const bodygraphSvgRef = useRef<SVGSVGElement | null>(null);
  const mandalaSvgRef = useRef<SVGSVGElement | null>(null);
  const mandalaCoreSvgRef = useRef<SVGSVGElement | null>(null);

  const windowStartInfo = useMemo(
    () => resolveLocalDateTimeToUtc(booking.birthInfo.birthDate, '00:00', ianaTz),
    [booking.birthInfo.birthDate, ianaTz]
  );

  const utcInfo = useMemo(() => {
    const utcDate = new Date(windowStartInfo.utcDate.getTime() + scrubMinutes * 60000);
    return { ...windowStartInfo, utcDate };
  }, [windowStartInfo, scrubMinutes]);

  useEffect(() => {
    // 若星曆引擎已在記憶體快取，採同步計算以達時間軸拖曳 60fps 零閃爍
    const syncRes = computeEphemeris30Sync(utcInfo.utcDate, geoInit.record.lat, geoInit.record.lng);
    if (syncRes) {
      setEphem(syncRes);
      setLoading(false);
      setCalcErr('');
      return;
    }

    let alive = true;
    setLoading(true);
    setCalcErr('');
    computeEphemeris30Direct(utcInfo.utcDate, geoInit.record.lat, geoInit.record.lng)
      .then((res) => {
        if (!alive) return;
        setEphem(res);
      })
      .catch((err) => {
        if (alive) setCalcErr(err instanceof Error ? err.message : '星曆計算失敗');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [utcInfo.utcDate, geoInit.record.lat, geoInit.record.lng]);

  const ephemReady = Boolean(ephem);
  const day24hScan = useMemo(() => {
    // 閘門與屬性切換分段限定於 24H（1 日）內展示
    if (!ephemReady || spanDays > 1) return null;
    return scanTimeWindowTransitions(
      windowStartInfo.utcDate,
      1,
      ianaTz,
      geoInit.record.lat,
      geoInit.record.lng,
      { nodes: showNodes, chiron: showChiron, lilith: showLilith }
    );
  }, [ephemReady, windowStartInfo.utcDate, spanDays, ianaTz, geoInit.record.lat, geoInit.record.lng, showNodes, showChiron, showLilith]);

  // 套用元宇宙切換邏輯：南北交、凱龍與四大尖軸開關即時動態重算跑圖與屬性；莉莉絲不計入人體圖定義
  const derived = useMemo(() => {
    if (!ephem) return null;
    return analyzeBodygraph(ephem.design, ephem.personality, 1, {
      nodes: showNodes,
      chiron: showChiron,
      lilith: false,
      angles: showAngles,
    });
  }, [ephem, showNodes, showChiron, showAngles]);

  const birthUtcMs = utcInfo.utcDate.getTime();
  // B-1：切換至回歸盤模式時自動求解太陽／月亮／三大回歸盤（以 primitive 數值為依賴，避免物件參考變動造成無限重算）
  useEffect(() => {
    if (chartMode !== 'return' || !ephem) return;
    let alive = true;
    setReturnLoading(true);
    computeReturnCycle(
      ephem,
      new Date(birthUtcMs),
      returnKind,
      solarYear,
      geoInit.record.lat,
      geoInit.record.lng,
      returnPassIdx,
      { year: lunarMonth.year, month: lunarMonth.month }
    )
      .then((sol) => {
        if (!alive) return;
        setReturnSolution(sol);
      })
      .catch(() => {
        if (alive) setReturnSolution(null);
      })
      .finally(() => {
        if (alive) setReturnLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    chartMode,
    ephem,
    birthUtcMs,
    returnKind,
    solarYear,
    lunarMonth.year,
    lunarMonth.month,
    returnPassIdx,
    geoInit.record.lat,
    geoInit.record.lng,
  ]);

  // B-2：計算雙人合盤對象星曆
  const computePartnerChart = async (input: PartnerInputState) => {
    if (!input.birthDate) return;
    setPartnerLoading(true);
    setPartnerErr('');
    try {
      const pGeo = resolveCityGeo(input.birthCity);
      const pUtc = resolveLocalDateTimeToUtc(input.birthDate, input.birthTime || '12:00', input.ianaTz).utcDate;
      const res = await computeEphemeris30Direct(pUtc, pGeo.record.lat, pGeo.record.lng);
      setPartnerEphem(res);
      setOverlaySlice('overlay');
    } catch (err) {
      setPartnerErr(err instanceof Error ? err.message : '對象星曆計算失敗');
    } finally {
      setPartnerLoading(false);
    }
  };

  const secondaryEphem: Ephemeris30Result | null =
    chartMode === 'return'
      ? returnSolution?.returnEphem || null
      : chartMode === 'composite'
      ? partnerEphem
      : null;

  const secondaryDerived = useMemo(() => {
    if (!secondaryEphem) return null;
    return analyzeBodygraph(secondaryEphem.design, secondaryEphem.personality, 1, {
      nodes: showNodes,
      chiron: showChiron,
      lilith: false,
      angles: showAngles,
    });
  }, [secondaryEphem, showNodes, showChiron, showAngles]);

  const secondaryLabel =
    chartMode === 'return'
      ? RETURN_CYCLE_LIST.find((r) => r.id === returnKind)?.shortLabel || '回歸盤'
      : partnerInput.name.trim() || '對象';

  const isOverlayView =
    (chartMode === 'return' || chartMode === 'composite') &&
    overlaySlice === 'overlay' &&
    Boolean(derived && secondaryDerived);

  const activeComposite = useMemo(() => {
    if (!isOverlayView || !derived || !secondaryDerived) return null;
    return analyzeCompositeCharts(derived, secondaryDerived, booking.nickname || '本命', secondaryLabel);
  }, [isOverlayView, derived, secondaryDerived, booking.nickname, secondaryLabel]);

  const displayDerived = useMemo(() => {
    if (activeComposite) return activeComposite.mergedDerived;
    if ((chartMode === 'return' || chartMode === 'composite') && overlaySlice === 'secondary' && secondaryDerived) {
      return secondaryDerived;
    }
    return derived;
  }, [activeComposite, chartMode, overlaySlice, secondaryDerived, derived]);

  const displayEphem = useMemo(() => {
    if (!ephem) return null;
    if ((chartMode === 'return' || chartMode === 'composite') && overlaySlice === 'secondary' && secondaryEphem) {
      return secondaryEphem;
    }
    return ephem;
  }, [ephem, chartMode, overlaySlice, secondaryEphem]);

  const healthAnalysis = useMemo(() => {
    if (!displayEphem) return null;
    return computeHealthVulnerabilities(displayEphem.design, {
      includeNodes: showNodes,
      includeChiron: showChiron,
    });
  }, [displayEphem, showNodes, showChiron]);

  const careerAnalysis = useMemo(() => {
    if (!displayEphem) return [];
    return computeCareerAptitude(displayEphem.design, displayEphem.personality, {
      includeNodes: showNodes,
      includeChiron: showChiron,
    });
  }, [displayEphem, showNodes, showChiron]);

  const leftColPlanets = isOverlayView ? ephem?.personality : displayEphem?.design;
  const rightColPlanets = isOverlayView ? secondaryEphem?.personality : displayEphem?.personality;
  const leftColTitle = isOverlayView ? `${booking.nickname || '本命'} (A)` : '無意識/設計';
  const rightColTitle = isOverlayView ? `${secondaryLabel} (B)` : '意識/個性';

  const compositeMandalaData = useMemo<CompositeMandalaInput | null>(() => {
    if (!isOverlayView || !ephem || !secondaryEphem || !derived || !secondaryDerived) return null;
    return {
      labelA: booking.nickname || '本命',
      labelB: secondaryLabel,
      designA: ephem.design,
      personalityA: ephem.personality,
      designB: secondaryEphem.design,
      personalityB: secondaryEphem.personality,
      gatesA: new Set(derived.activeGates),
      gatesB: new Set(secondaryDerived.activeGates),
    };
  }, [isOverlayView, ephem, secondaryEphem, derived, secondaryDerived, booking.nickname, secondaryLabel]);

  const renderMergedPersonCol = (
    personKey: 'a' | 'b',
    title: string,
    personEphem: Ephemeris30Result
  ) => {
    const keys = [
      ...PLANET_ORDER_CORE,
      ...(showChiron ? (['Chiron'] as const) : []),
      ...(showLilith ? (['Lilith'] as const) : []),
    ];
    const isFolded = mergedColsFolded;
    return (
      <div
        className={`wb-planet-col wb-planet-merged-col wb-planet-merged-col--${personKey} ${
          isFolded ? 'wb-planet-merged-col--folded' : ''
        }`}
      >
        <button
          type="button"
          className="wb-planet-head wb-planet-merged-head wb-planet-merged-head--btn"
          onClick={() => setMergedColsFolded((v) => !v)}
          aria-expanded={!isFolded}
          title={isFolded ? '同步展開雙方星體列表' : '同步收合雙方星體列表'}
        >
          <span className={`wb-comp-dot wb-comp-dot--${personKey}`} aria-hidden="true" />
          <span className="wb-planet-merged-title">{title}</span>
          <span className="wb-merged-caret" aria-hidden="true">
            {isFolded ? '▸' : '▾'}
          </span>
        </button>
        {!isFolded && keys.map((k) => {
          const dAct = personEphem.design[k];
          const pAct = personEphem.personality[k];
          const dFix = fixingSymbol(getPlanetLineFixing(k, dAct.gate, dAct.line));
          const pFix = fixingSymbol(getPlanetLineFixing(k, pAct.gate, pAct.line));
          const isMutedNode = !showNodes && (k === 'North Node' || k === 'South Node');
          const dHl = highlightedPlanetGates.has(dAct.gate);
          const pHl = highlightedPlanetGates.has(pAct.gate);
          const dHlColor = highlightedPlanetGateColors?.[dAct.gate] || highlightedPlanetFallbackColor;
          const pHlColor = highlightedPlanetGateColors?.[pAct.gate] || highlightedPlanetFallbackColor;
          return (
            <div
              key={`m-${personKey}-${k}`}
              className={`wb-planet-merged-row ${isMutedNode ? 'wb-planet-row--muted' : ''}`}
            >
              <span className="wb-merged-fix wb-merged-fix--design" aria-hidden={!dFix}>
                {dFix}
              </span>
              <button
                type="button"
                className={`wb-merged-val wb-merged-val--design wb-planet-hit ${
                  dHl ? 'wb-merged-val--hl' : ''
                }`}
                style={dHl && dHlColor ? { boxShadow: `inset 0 0 0 1.5px ${dHlColor}` } : undefined}
                {...makePlanetRowHandlers(dAct.gate, 'design', k)}
                onClick={() => {
                  if (planetLongPressFiredRef.current) {
                    planetLongPressFiredRef.current = false;
                    return;
                  }
                  openFullscreenChartCard({
                    category: 'Gate',
                    value: `Gate ${dAct.gate}`,
                    displayValue: `Gate ${dAct.gate}（${dAct.gate} 號閘門）`,
                  });
                }}
                title={`${title} 無意識/設計 ${k}：Gate ${dAct.gate}.${dAct.line}`}
              >
                {dAct.gate}.{dAct.line}
              </button>
              <button
                type="button"
                className="wb-merged-sym wb-planet-hit"
                onClick={() =>
                  openFullscreenChartCard({
                    category: 'Planet',
                    value: `Personality::${k}`,
                    displayValue: `${title} · ${k}`,
                  })
                }
                title={`檢視星體 ${k} 資訊卡`}
              >
                <PlanetGlyphIcon body={k} size={12} strokeWidth={1.35} />
              </button>
              <button
                type="button"
                className={`wb-merged-val wb-merged-val--personality wb-planet-hit ${
                  pHl ? 'wb-merged-val--hl' : ''
                }`}
                style={pHl && pHlColor ? { boxShadow: `inset 0 0 0 1.5px ${pHlColor}` } : undefined}
                {...makePlanetRowHandlers(pAct.gate, 'personality', k)}
                onClick={() => {
                  if (planetLongPressFiredRef.current) {
                    planetLongPressFiredRef.current = false;
                    return;
                  }
                  openFullscreenChartCard({
                    category: 'Gate',
                    value: `Gate ${pAct.gate}`,
                    displayValue: `Gate ${pAct.gate}（${pAct.gate} 號閘門）`,
                  });
                }}
                title={`${title} 意識/個性 ${k}：Gate ${pAct.gate}.${pAct.line}`}
              >
                {pAct.gate}.{pAct.line}
              </button>
              <span className="wb-merged-fix wb-merged-fix--personality" aria-hidden={!pFix}>
                {pFix}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  // 跑圖完成後自動向 Notion 讀取 Profile 的「人類設計 Lifestyle」一句話描述
  useEffect(() => {
    if (!derived || !IS_SUPABASE_CONFIGURED || !supabase) return;
    const cacheKey = `Profile::${derived.Profile}`;
    if (cardCache[cacheKey]) return;

    let alive = true;
    supabase.functions
      .invoke('hd-knowledge-card', {
        body: { action: 'get', category: 'Profile', value: derived.Profile },
      })
      .then(({ data }) => {
        if (!alive || !data?.ok) return;
        setCardCache((prev) => ({
          ...prev,
          [cacheKey]: {
            found: Boolean(data.found),
            needsConnection: Boolean(data.needsConnection),
            errorHint: data.errorHint || '',
            title: data.title || derived.Profile,
            tagline: data.tagline || '',
            properties: Array.isArray(data.properties) ? data.properties : [],
            content: data.content || '',
            pageId: data.pageId || '',
            toggleBlockId: data.toggleBlockId || '',
          },
        }));
      })
      .catch(() => {
        // 靜默忽略預載失敗，點擊時可再試
      });

    return () => {
      alive = false;
    };
  }, [derived?.Profile]);

  const formatProfileDisplay = (profileCode: string): string => {
    const cached = cardCache[`Profile::${profileCode}`];
    const notionTagline = cached?.tagline?.trim();
    if (notionTagline) {
      const stripped = notionTagline.replace(/^\d\s*\/\s*\d\s*[：:·\-—\s]*/, '').trim();
      return stripped ? `${profileCode} · ${stripped}` : notionTagline;
    }
    const dictFallback = lookupHdDictionary('Profile', profileCode);
    if (dictFallback?.tagline) {
      return `${profileCode} · ${dictFallback.tagline}`;
    }
    return profileCode;
  };

  // 點擊屬性標題（如 Zen HD Mode、Type、Profile...）時直接以元宇宙字典檔開啟概念說明卡
  const openLabelDictionaryCard = (category: string, labelBtn: HTMLButtonElement | null) => {
    const entry = lookupHdLabelDictionary(category);
    if (!entry || !labelBtn) return;
    const liEl = labelBtn.closest('li') as HTMLLIElement | null;
    if (!liEl) return;
    const rect = liEl.getBoundingClientRect();
    const valRect = labelBtn.getBoundingClientRect();
    const topBar = document.querySelector('.top-bar');
    const headerBottom = topBar ? Math.max(0, Math.round(topBar.getBoundingClientRect().bottom)) : 0;

    const cacheKey = `Label::${category}`;
    setCardCache((prev) => ({
      ...prev,
      [cacheKey]: {
        found: true,
        source: 'dictionary',
        title: entry.title,
        tagline: '',
        properties: [],
        content: entry.content,
        pageId: '',
        toggleBlockId: '',
      },
    }));
    setPopoverHistory([]);
    setPopoverError('');
    setPopoverLoading(false);
    setActivePopover({
      mode: 'anchored',
      category: 'Label',
      value: category,
      displayValue: category,
      rect: {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        right: rect.right,
      },
      valRect: {
        top: valRect.top,
        left: valRect.left,
        width: valRect.width,
        height: valRect.height,
        bottom: valRect.bottom,
        right: valRect.right,
      },
      headerBottom,
    });
  };

  const openKnowledgeCard = async (
    category: string,
    rawValue: string,
    displayValue: string,
    triggerEl: HTMLButtonElement | null
  ) => {
    const liEl = triggerEl?.closest('li') as HTMLLIElement | null;
    if (!liEl || !triggerEl) return;
    const isMulti = Boolean(triggerEl.closest('.wb-prop-multi'));
    const liRect = liEl.getBoundingClientRect();
    const strongEl = triggerEl.querySelector('strong') || triggerEl;
    const valRect = strongEl.getBoundingClientRect();
    // 多值列表（如 Variables 五行）以被點擊的單一值為定位基準，避免整個五行區塊佔掉展開空間
    const rect = isMulti
      ? {
          top: Math.max(liRect.top, valRect.top - 24),
          left: liRect.left,
          width: liRect.width,
          height: valRect.height + 24,
          bottom: valRect.bottom + 2,
          right: liRect.right,
        }
      : {
          top: liRect.top,
          left: liRect.left,
          width: liRect.width,
          height: liRect.height,
          bottom: liRect.bottom,
          right: liRect.right,
        };
    const topBar = document.querySelector('.top-bar');
    const headerBottom = topBar ? Math.max(0, Math.round(topBar.getBoundingClientRect().bottom)) : 0;

    setPopoverHistory([]);
    setActivePopover({
      category,
      value: rawValue,
      displayValue,
      rect,
      valRect: {
        top: valRect.top,
        left: valRect.left,
        width: valRect.width,
        height: valRect.height,
        bottom: valRect.bottom,
        right: valRect.right,
      },
      headerBottom,
    });
    setPopoverError('');

    const cacheKey = `${category}::${rawValue}`;
    const dictEntry = lookupHdDictionary(category, rawValue);

    // 若快取已有 Notion 結果直接秒開
    if (cardCache[cacheKey]?.source === 'notion') {
      setPopoverLoading(false);
      return;
    }

    // 非 Incarnation Cross：先用元宇宙字典秒開（無等待感），背景再向 Notion 同步
    // Incarnation Cross：優先從 Notion 抓「Love Your Human Design」原文版
    if (dictEntry && category !== 'Incarnation Cross' && !cardCache[cacheKey]) {
      setCardCache((prev) => ({
        ...prev,
        [cacheKey]: {
          found: true,
          source: 'dictionary',
          title: dictEntry.title,
          tagline: dictEntry.tagline,
          content: dictEntry.content,
          pageId: '',
          toggleBlockId: '',
        },
      }));
    }

    if (!IS_SUPABASE_CONFIGURED || !supabase) {
      setPopoverLoading(false);
      if (!dictEntry) {
        setPopoverError('本機模擬模式無法連線至雲端 Notion 資料庫');
      }
      return;
    }

    setPopoverLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('hd-knowledge-card', {
        body: { action: 'get', category, value: rawValue },
      });
      if (error) throw new Error(error.message || '讀取 Notion 資訊卡失敗');
      if (!data?.ok) throw new Error(data?.error || '讀取 Notion 資訊卡失敗');

      const notionContent = (data.content || '').trim();
      // 若 Notion 抓到內容優先用 Notion；若 Notion 空白但元宇宙字典有寫（非 Cross 或 Cross 亦無 LYHD），則套用字典內容
      const finalContent = notionContent || dictEntry?.content || '';
      const finalTitle =
        notionContent && data.title
          ? data.title
          : dictEntry?.title || data.title || rawValue;

      setCardCache((prev) => ({
        ...prev,
        [cacheKey]: {
          found: Boolean(data.found || finalContent),
          source: 'notion',
          needsConnection: Boolean(data.needsConnection),
          errorHint: finalContent ? '' : data.errorHint || '',
          title: finalTitle,
          tagline: data.tagline || dictEntry?.tagline || '',
          properties: Array.isArray(data.properties) ? data.properties : [],
          content: finalContent,
          pageId: data.pageId || '',
          toggleBlockId: data.toggleBlockId || '',
        },
      }));
    } catch (err) {
      // 若 Notion 失敗但已有字典版，就靜默保留字典內容；否則顯示錯誤
      if (!dictEntry) {
        setPopoverError(err instanceof Error ? err.message : '讀取 Notion 資訊卡失敗');
      } else if (category === 'Incarnation Cross') {
        setCardCache((prev) => ({
          ...prev,
          [cacheKey]: {
            found: true,
            source: 'dictionary',
            title: dictEntry.title,
            tagline: '',
            content: dictEntry.content,
            pageId: '',
            toggleBlockId: '',
          },
        }));
      }
    } finally {
      setPopoverLoading(false);
    }
  };

  // 依據目前這張設計圖的星曆，找出定義指定閘門的所有星體、關鍵字與上升／下降狀態
  const collectGatePlanets = (rawGateText: string): GatePlanetContextItem[] => {
    if (!ephem) return [];
    const m = rawGateText.match(/(\d+)/);
    if (!m) return [];
    const gateNum = Number(m[1]);
    const bodies = [
      ...PLANET_ORDER_CORE,
      ...(showChiron ? (['Chiron'] as const) : []),
      ...(showLilith ? (['Lilith'] as const) : []),
    ];
    const list: GatePlanetContextItem[] = [];
    for (const side of ['design', 'personality'] as const) {
      const table = side === 'design' ? ephem.design : ephem.personality;
      for (const body of bodies) {
        const act = table[body];
        if (!act || act.gate !== gateNum) continue;
        const meta = PLANET_KEYWORDS[body];
        list.push({
          side,
          body,
          zhName: meta?.zhName || body,
          keyword: meta?.keyword || '',
          gate: act.gate,
          line: act.line,
          fixing: getPlanetLineFixing(body, act.gate, act.line),
        });
      }
    }
    return list;
  };

  const openFullscreenChartCard = async (
    item: ChartElementClick,
    historyMode: 'reset' | 'push' | 'replace' = 'reset'
  ) => {
    const topBar = document.querySelector('.top-bar');
    const headerBottom = topBar ? Math.max(0, Math.round(topBar.getBoundingClientRect().bottom)) : 0;
    const zeroRect = { top: headerBottom, left: 0, width: 0, height: 0, bottom: headerBottom, right: 0 };

    if (historyMode === 'push' && activePopover) {
      setPopoverHistory((prev) => [...prev, activePopover]);
    } else if (historyMode === 'reset') {
      setPopoverHistory([]);
    }

    const gatePlanets = item.category === 'Gate' ? collectGatePlanets(item.value) : undefined;

    setActivePopover({
      mode: 'fullscreen',
      category: item.category,
      value: item.value,
      displayValue: item.displayValue,
      siblingChannels: item.siblingChannels,
      gatePlanets,
      rect: zeroRect,
      valRect: zeroRect,
      headerBottom,
    });
    setPopoverError('');

    const cacheKey = `${item.category}::${item.value}`;
    if (cardCache[cacheKey]?.source === 'notion') {
      setPopoverLoading(false);
      return;
    }

    if (!IS_SUPABASE_CONFIGURED || !supabase) {
      setPopoverLoading(false);
      setPopoverError('本機模擬模式無法連線至雲端 Notion 資料庫');
      return;
    }

    setPopoverLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('hd-knowledge-card', {
        body: { action: 'get', category: item.category, value: item.value },
      });
      if (error) throw new Error(error.message || '讀取 Notion 資訊卡失敗');
      if (!data?.ok) throw new Error(data?.error || '讀取 Notion 資訊卡失敗');

      setCardCache((prev) => ({
        ...prev,
        [cacheKey]: {
          found: Boolean(data.found),
          source: 'notion',
          needsConnection: Boolean(data.needsConnection),
          errorHint: (data.content || '').trim() ? '' : data.errorHint || '',
          title: data.title || item.displayValue,
          tagline: data.tagline || '',
          properties: Array.isArray(data.properties) ? data.properties : [],
          content: (data.content || '').trim(),
          pageId: data.pageId || '',
          toggleBlockId: data.toggleBlockId || '',
        },
      }));
    } catch (err) {
      setPopoverError(err instanceof Error ? err.message : '讀取 Notion 資訊卡失敗');
    } finally {
      setPopoverLoading(false);
    }
  };

  const handleNavigateRelation = (targetCategory: string, title: string) => {
    const validCat = (
      [
        'Center',
        'Channel',
        'Gate',
        'Planet',
        'Variables',
        'Circuit',
        'Incarnation Cross',
        'Quadrant',
        'AminoAcid',
        'GKSphere',
      ] as const
    ).includes(targetCategory as never)
      ? (targetCategory as ChartElementClick['category'])
      : 'Gate';
    openFullscreenChartCard(
      {
        category: validCat,
        value: title,
        displayValue: title,
      },
      'push'
    );
  };

  // 整合通道頁籤原地切換（保留原本返回歷程與同閘門三條頁籤池）
  const handleSwitchSiblingChannel = (channelCode: string) => {
    openFullscreenChartCard(
      {
        category: 'Channel',
        value: channelCode,
        displayValue: `Channel ${channelCode}`,
        siblingChannels: activePopover?.siblingChannels,
      },
      'replace'
    );
  };

  const handleGoBackCard = () => {
    setPopoverHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setActivePopover(last);
      setPopoverError('');
      return prev.slice(0, -1);
    });
  };

  const handleSaveJournal = async (journalText: string) => {
    if (!activePopover) return;
    if (!IS_SUPABASE_CONFIGURED || !supabase) {
      throw new Error('本機模擬模式無法寫入 Notion');
    }
    const cacheKey = `${activePopover.category}::${activePopover.value}`;
    const existing = cardCache[cacheKey];
    if (!existing?.pageId) {
      throw new Error('此卡片尚未對應到 Notion 頁面');
    }
    const { data, error } = await supabase.functions.invoke('hd-knowledge-card', {
      body: {
        action: 'save-journal',
        pageId: existing.pageId,
        journalText,
      },
    });
    if (error) throw new Error(error.message || '寫入 Notion 失敗');
    if (!data?.ok) throw new Error(data?.error || '寫入 Notion 失敗');
  };

  const handleSaveProperty = async (propKey: string, propType: string, newValue: string) => {
    if (!activePopover) return;
    if (!IS_SUPABASE_CONFIGURED || !supabase) {
      throw new Error('本機模擬模式無法回存 Notion 屬性');
    }
    const cacheKey = `${activePopover.category}::${activePopover.value}`;
    const existing = cardCache[cacheKey];
    if (!existing?.pageId) {
      throw new Error('尚未取得對應的 Notion 頁面 ID');
    }

    const { data, error } = await supabase.functions.invoke('hd-knowledge-card', {
      body: {
        action: 'save-property',
        pageId: existing.pageId,
        propKey,
        propType,
        propValue: newValue,
      },
    });
    if (error) throw new Error(error.message || '屬性回存失敗');
    if (!data?.ok) throw new Error(data?.error || '屬性回存失敗');

    setCardCache((prev) => {
      const cur = prev[cacheKey];
      if (!cur) return prev;
      const updatedProps = (cur.properties || []).map((p) =>
        p.key === propKey ? { ...p, value: newValue.trim() } : p
      );
      return {
        ...prev,
        [cacheKey]: { ...cur, properties: updatedProps },
      };
    });
  };

  const handleSaveKnowledgeCard = async (newContent: string) => {
    if (!activePopover) return;
    if (!IS_SUPABASE_CONFIGURED || !supabase) {
      throw new Error('本機模擬模式無法寫回 Notion');
    }
    const cacheKey = `${activePopover.category}::${activePopover.value}`;
    const existing = cardCache[cacheKey];

    const { data, error } = await supabase.functions.invoke('hd-knowledge-card', {
      body: {
        action: 'save',
        category: activePopover.category,
        value: activePopover.value,
        pageId: existing?.pageId || '',
        toggleBlockId: existing?.toggleBlockId || '',
        content: newContent,
      },
    });

    if (error) throw new Error(error.message || '寫回 Notion 失敗');
    if (!data?.ok) throw new Error(data?.error || '寫回 Notion 失敗');

    const mergedContent = existing?.content
      ? `${existing.content}\n\n${newContent}`
      : newContent;

    setCardCache((prev) => ({
      ...prev,
      [cacheKey]: {
        found: true,
        title: existing?.title || activePopover.value,
        tagline: existing?.tagline || '',
        content: mergedContent,
        pageId: data.pageId || existing?.pageId || '',
        toggleBlockId: data.toggleBlockId || existing?.toggleBlockId || '',
      },
    }));
  };

  const handleNoteChange = (val: string) => {
    setNotes(val);
    try {
      localStorage.setItem(noteStorageKey, val);
    } catch {
      // 忽略瀏覽器儲存空間例外
    }
  };

  const handleSaveToNotion = async (forceFullImage = false) => {
    if (!derived || !ephem) return;
    if (!IS_SUPABASE_CONFIGURED || !supabase) {
      setSaveStatus('本機模擬模式無法呼叫雲端 Notion 存檔');
      return;
    }

    const isNotesOnlyUpdate = notionSavedState.saved && !forceFullImage;
    setSavingNotion(true);
    setSaveStatus(
      isNotesOnlyUpdate
        ? '正在更新 Notion 解讀筆記與屬性…'
        : '正在合成含星體列表的 2D 圖檔並存檔至 Notion…'
    );
    try {
      let bodygraphPng = '';
      let mandalaPng = '';

      if (!isNotesOnlyUpdate) {
        if (bodygraphSvgRef.current && leftColPlanets && rightColPlanets) {
          const leftKeys = [
            ...PLANET_ORDER_CORE,
            ...(showChiron ? (['Chiron'] as const) : []),
            ...(showLilith ? (['Lilith'] as const) : []),
          ];
          const rightKeys = [
            ...PLANET_ORDER_CORE,
            ...(showChiron ? (['Chiron'] as const) : []),
            ...(showLilith ? (['Lilith'] as const) : []),
            ...(showAngles ? ANGLE_KEYS : []),
          ];
          const buildExportRows = (
            keys: ReadonlyArray<keyof typeof leftColPlanets>,
            table: typeof leftColPlanets
          ): ExportPlanetRow[] =>
            keys.map((k) => {
              const a = table[k];
              const isAngle = ANGLE_KEYS.includes(k as never);
              const glyph = PLANET_GLYPH_PATHS[k];
              return {
                label: String(k),
                gateLine: `${a.gate}.${a.line}`,
                fixSym: isAngle ? '' : fixingSymbol(getPlanetLineFixing(k, a.gate, a.line)),
                glyphD: glyph?.d,
                glyphDot: glyph?.dot,
                isAngle,
                muted: !showNodes && (k === 'North Node' || k === 'South Node'),
              };
            });

          const bgBlob = await compositeBodygraphWithPlanetsToPngBlob(
            bodygraphSvgRef.current,
            leftColTitle,
            buildExportRows(leftKeys, leftColPlanets),
            rightColTitle,
            buildExportRows(rightKeys, rightColPlanets),
            { width: 1160, bg: '#fffaf5' }
          );
          bodygraphPng = await blobToDataUrl(bgBlob);
        }
        if (mandalaSvgRef.current) {
          const mBlob = await compositeMandalaToPngBlob(
            mandalaSvgRef.current,
            mandalaCoreSvgRef.current,
            1100
          );
          mandalaPng = await blobToDataUrl(mBlob);
        }
      }

      const planetaryCycle = computeCurrentPlanetaryCycle(booking.birthInfo.birthDate);
      const properties = {
        Type: derived.Type,
        Profile: derived.Profile,
        Authority: derived.Authority,
        Definition: derived.Definition,
        'Incarnation Cross': derived.CrossChinese || derived.CrossEnglish,
        Variables: formatVariablesString(derived),
        'Zen HD Mode': derived.Mode,
        星體週期: planetaryCycle?.display || '',
      };

      const activeFullTime = formatOffsetInTz(
        windowStartInfo.utcDate,
        scrubMinutes,
        ianaTz,
        spanDays === 1 ? 'hhmm' : 'full'
      );
      const timeTagLine = isTimeCalibrated
        ? `【出生時間狀態：時間校準 ${activeFullTime}（初始輸入：${formatMinutesToHHMM(initialMinutes)}｜${ianaTz}）】`
        : `【出生時間狀態：初始輸入 ${activeFullTime}（${ianaTz}）】`;
      const finalNotes = notes.trim() ? `${timeTagLine}\n\n${notes.trim()}` : timeTagLine;

      const { data, error } = await supabase.functions.invoke('save-chart-notion', {
        body: {
          bookingId: booking.id,
          mode: isNotesOnlyUpdate ? 'update-notes' : 'initial',
          notesColumnId: notionSavedState.notesColumnId || undefined,
          properties,
          notes: finalNotes,
          ...(isNotesOnlyUpdate ? {} : { bodygraphPng, mandalaPng }),
        },
      });

      if (error) throw new Error(error.message || '呼叫存檔函式失敗');
      if (!data?.ok) throw new Error(data?.error || 'Notion 存檔失敗');

      const nextSaved = {
        saved: true,
        notesColumnId: data.notesColumnId || notionSavedState.notesColumnId,
      };
      setNotionSavedState(nextSaved);
      try {
        localStorage.setItem(notionSavedStorageKey, JSON.stringify(nextSaved));
      } catch {
        // ignore
      }

      setSaveStatus(
        isNotesOnlyUpdate
          ? '✔ 已更新 Notion 解讀筆記與屬性（保留原圖檔不重複上傳）'
          : '✔ 已成功存檔至 Notion（屬性＋含星體列表 2D 圖檔＋筆記）'
      );
    } catch (err) {
      setSaveStatus(`✘ ${err instanceof Error ? err.message : '存檔失敗'}`);
    } finally {
      setSavingNotion(false);
    }
  };

  return (
    <div className="wb-panel">
      {/* 出生城市推算時區與 UTC 校驗列（可手動微調） */}
      <div className="wb-geo-bar">
        <div className="wb-geo-meta">
          <span>
            推算地點：{geoInit.record.name}
            {geoInit.matched ? '' : '（未命中，預設台北）'} · {utcInfo.offsetLabel}
          </span>
          <small className="muted">UTC：{utcInfo.utcDate.toISOString().replace('T', ' ').slice(0, 16)}</small>
        </div>
        <select
          className="select-input wb-tz-select"
          value={ianaTz}
          onChange={(e) => setIanaTz(e.target.value)}
          aria-label="選擇出生時區"
        >
          {COMMON_IANA_TIMEZONES.map((z) => (
            <option key={z.tz} value={z.tz}>
              {z.label}
            </option>
          ))}
        </select>
      </div>

      {loading && <div className="empty-box">載入 NASA JPL DE442s 星曆並計算中…</div>}
      {calcErr && <div className="alert-error">{calcErr}</div>}

      {!loading && ephem && derived && displayDerived && displayEphem && leftColPlanets && rightColPlanets && (
        <>
          {/* Phase B 模式列：本命 ／ 回歸盤（太陽回歸＋三大回歸） ／ 雙人合盤 */}
          <PhaseBControlBar
            chartMode={chartMode}
            onChangeChartMode={(m) => {
              setChartMode(m);
              if (m === 'return') {
                setReturnPassIdx(0);
                setOverlaySlice('overlay');
              } else if (m === 'composite') {
                setOverlaySlice(partnerEphem ? 'overlay' : 'natal');
              }
            }}
            overlaySlice={overlaySlice}
            onChangeOverlaySlice={setOverlaySlice}
            returnKind={returnKind}
            onChangeReturnKind={(k) => {
              setReturnKind(k);
              setReturnPassIdx(0);
            }}
            solarYear={solarYear}
            onChangeSolarYear={(y) => {
              setSolarYear(y);
              setReturnPassIdx(0);
            }}
            lunarMonth={lunarMonth}
            onChangeLunarMonth={(next) => {
              setLunarMonth(next);
              setReturnPassIdx(0);
            }}
            onOpenReturnCycleCard={(label) =>
              openFullscreenChartCard({
                category: 'ReturnCycle',
                value: label,
                displayValue: label,
              })
            }
            returnSolution={returnSolution}
            returnLoading={returnLoading}
            onSelectReturnPass={setReturnPassIdx}
            ianaTz={ianaTz}
            partnerInput={partnerInput}
            onChangePartnerInput={setPartnerInput}
            onComputePartner={() => computePartnerChart(partnerInput)}
            partnerLoading={partnerLoading}
            partnerErr={partnerErr}
            partnerReady={Boolean(partnerEphem)}
            otherBookings={otherBookings}
            onPickBookingAsPartner={(b) => {
              const bGeo = resolveCityGeo(b.birthInfo.birthCity);
              const next: PartnerInputState = {
                name: b.nickname,
                birthDate: b.birthInfo.birthDate,
                birthTime: b.birthInfo.birthTime || '12:00',
                birthCity: b.birthInfo.birthCity || '台北',
                ianaTz: bGeo.record.tz,
              };
              setPartnerInput(next);
              computePartnerChart(next);
            }}
          />

          {/* 雙視圖切換：2D 本命圖 / 2D 基礎曼陀羅 */}
          <div className="seg-row" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={`seg-btn seg-btn--sm ${tab === 'bodygraph' ? 'seg-btn--active' : ''}`}
              onClick={() => setTab('bodygraph')}
            >
              2D 本命圖
            </button>
            <button
              type="button"
              className={`seg-btn seg-btn--sm ${tab === 'mandala' ? 'seg-btn--active' : ''}`}
              onClick={() => setTab('mandala')}
            >
              2D 基礎曼陀羅
            </button>
          </div>

          {/* 圖表區（兩張圖皆保留於 DOM，確保按「Notion 存檔」可一次輸出兩張高清 PNG） */}
          <div className="wb-stage">
            <div className={tab === 'bodygraph' ? 'wb-pane--show' : 'wb-pane--hidden'}>
              <div className={`wb-bodygraph-grid ${isOverlayView ? 'wb-bodygraph-grid--composite' : ''}`}>
                {/* 左欄：合盤模式顯示 A 合併卡（設計｜星｜個性）；個盤顯示無意識/設計 */}
                {isOverlayView ? (
                  renderMergedPersonCol('a', booking.nickname || '本命', ephem)
                ) : (
                <div className="wb-planet-col wb-planet-col--design">
                  <button
                    type="button"
                    className="wb-planet-head wb-planet-head--btn"
                    onClick={() =>
                      openFullscreenChartCard({
                        category: 'Concept',
                        value: '無意識/設計',
                        displayValue: '無意識 / 設計（Design）',
                      })
                    }
                    title="點擊檢視「無意識/設計」說明卡片"
                  >
                    {leftColTitle}
                  </button>
                  {[
                    ...PLANET_ORDER_CORE,
                    ...(showChiron ? (['Chiron'] as const) : []),
                    ...(showLilith ? (['Lilith'] as const) : []),
                  ].map((k) => {
                    const a = leftColPlanets[k];
                    const fixSym = fixingSymbol(getPlanetLineFixing(k, a.gate, a.line));
                    const isMutedNode = !showNodes && (k === 'North Node' || k === 'South Node');
                    const isHl = highlightedPlanetGates.has(a.gate);
                    const hlColor = highlightedPlanetGateColors?.[a.gate] || highlightedPlanetFallbackColor;
                    return (
                      <div
                        key={`d-${k}`}
                        className={`wb-planet-row ${isMutedNode ? 'wb-planet-row--muted' : ''} ${isHl ? 'wb-planet-row--hl' : ''}`}
                        style={
                          isHl && hlColor
                            ? { boxShadow: `inset 0 0 0 1.6px ${hlColor}` }
                            : undefined
                        }
                        {...makePlanetRowHandlers(a.gate, 'design', k)}
                      >
                        <button
                          type="button"
                          className="wb-planet-sym wb-planet-hit"
                          onClick={() => {
                            if (planetLongPressFiredRef.current) {
                              planetLongPressFiredRef.current = false;
                              return;
                            }
                            openFullscreenChartCard({
                              category: 'Planet',
                              value: `Design::${k}`,
                              displayValue: `無意識/設計 · ${k}`,
                            });
                          }}
                          title={`檢視無意識星體 ${k} 資訊卡`}
                        >
                          <PlanetGlyphIcon body={k} size={13} strokeWidth={1.35} />
                        </button>
                        <button
                          type="button"
                          className="wb-planet-val wb-planet-hit"
                          onClick={() => {
                            if (planetLongPressFiredRef.current) {
                              planetLongPressFiredRef.current = false;
                              return;
                            }
                            openFullscreenChartCard({
                              category: 'Gate',
                              value: `Gate ${a.gate}`,
                              displayValue: `Gate ${a.gate}（${a.gate} 號閘門）`,
                            });
                          }}
                          title={`檢視 Gate ${a.gate} 資訊卡`}
                        >
                          {a.gate}.{a.line}
                        </button>
                        <span className="wb-planet-fix" aria-hidden={!fixSym}>
                          {fixSym}
                        </span>
                      </div>
                    );
                  })}
                </div>
                )}

                {/* 中央：2D 本命人體圖（含放大 1.5x 四箭頭＋CTB 數值，與左右星體列表雙向 hover／長按連動） */}
                <div className="wb-bodygraph-center">
                  <BodyGraph2DChart
                    derived={displayDerived}
                    isComposite={isOverlayView}
                    showArrows={!isOverlayView}
                    showArrowValues={!isOverlayView}
                    showNodeArrows={showNodes}
                    channelCardMode={channelCardMode}
                    centerHoverMode={centerHoverMode}
                    activeSpecialCircuit={activeSpecialCircuit}
                    arrowSourceGates={
                      isOverlayView
                        ? undefined
                        : {
                            tl: [displayEphem.design.Sun.gate, displayEphem.design.Earth.gate],
                            bl: showNodes
                              ? [displayEphem.design['North Node'].gate, displayEphem.design['South Node'].gate]
                              : [],
                            tr: [displayEphem.personality.Sun.gate, displayEphem.personality.Earth.gate],
                            br: showNodes
                              ? [displayEphem.personality['North Node'].gate, displayEphem.personality['South Node'].gate]
                              : [],
                          }
                    }
                    svgRef={bodygraphSvgRef}
                    onElementClick={openFullscreenChartCard}
                    externalHighlight={compHoverHl || planetHoverHl || toolbarPresetHl}
                    onHighlightChange={setChartHoverHl}
                  />
                </div>

                {/* 右欄：合盤模式顯示 B 合併卡（設計｜星｜個性）；個盤顯示意識/個性 */}
                {isOverlayView && secondaryEphem ? (
                  renderMergedPersonCol('b', secondaryLabel, secondaryEphem)
                ) : (
                <div className="wb-planet-col wb-planet-col--personality">
                  <button
                    type="button"
                    className="wb-planet-head wb-planet-head--btn"
                    onClick={() =>
                      openFullscreenChartCard({
                        category: 'Concept',
                        value: '意識/個性',
                        displayValue: '意識 / 個性（Personality）',
                      })
                    }
                    title="點擊檢視「意識/個性」說明卡片"
                  >
                    {rightColTitle}
                  </button>
                  {[
                    ...PLANET_ORDER_CORE,
                    ...(showChiron ? (['Chiron'] as const) : []),
                    ...(showLilith ? (['Lilith'] as const) : []),
                    ...(showAngles ? ANGLE_KEYS : []),
                  ].map((k) => {
                    const a = rightColPlanets[k];
                    const isAngle = ANGLE_KEYS.includes(k);
                    const fixSym = isAngle ? '' : fixingSymbol(getPlanetLineFixing(k, a.gate, a.line));
                    const isMutedNode = !showNodes && (k === 'North Node' || k === 'South Node');
                    const isHl = highlightedPlanetGates.has(a.gate);
                    const hlColor = highlightedPlanetGateColors?.[a.gate] || highlightedPlanetFallbackColor;
                    return (
                      <div
                        key={`p-${k}`}
                        className={`wb-planet-row ${isMutedNode ? 'wb-planet-row--muted' : ''} ${isHl ? 'wb-planet-row--hl' : ''}`}
                        style={
                          isHl && hlColor
                            ? { boxShadow: `inset 0 0 0 1.6px ${hlColor}` }
                            : undefined
                        }
                        {...makePlanetRowHandlers(a.gate, 'personality', k)}
                      >
                        <span className="wb-planet-fix" aria-hidden={!fixSym}>
                          {fixSym}
                        </span>
                        <button
                          type="button"
                          className="wb-planet-val wb-planet-hit"
                          onClick={() => {
                            if (planetLongPressFiredRef.current) {
                              planetLongPressFiredRef.current = false;
                              return;
                            }
                            openFullscreenChartCard({
                              category: 'Gate',
                              value: `Gate ${a.gate}`,
                              displayValue: `Gate ${a.gate}（${a.gate} 號閘門）`,
                            });
                          }}
                          title={`檢視 Gate ${a.gate} 資訊卡`}
                        >
                          {a.gate}.{a.line}
                        </button>
                        {isAngle ? (
                          <span className="wb-planet-sym wb-planet-angle-tag" title={`四大尖軸 ${k}`}>
                            {k}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="wb-planet-sym wb-planet-hit"
                            onClick={() => {
                              if (planetLongPressFiredRef.current) {
                                planetLongPressFiredRef.current = false;
                                return;
                              }
                              openFullscreenChartCard({
                                category: 'Planet',
                                value: `Personality::${k}`,
                                displayValue: `意識/個性 · ${k}`,
                              });
                            }}
                            title={`檢視意識星體 ${k} 資訊卡`}
                          >
                            <PlanetGlyphIcon body={k} size={13} strokeWidth={1.35} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            </div>

            <div className={tab === 'mandala' ? 'wb-pane--show' : 'wb-pane--hidden'}>
              <BasicMandala2DChart
                derived={displayDerived}
                design={displayEphem.design}
                personality={displayEphem.personality}
                compositeData={compositeMandalaData}
                mandalaDisplayMode={mandalaDisplayMode}
                showNodes={showNodes}
                showChiron={showChiron}
                showLilith={showLilith}
                showAngles={showAngles}
                channelCardMode={channelCardMode}
                centerHoverMode={centerHoverMode}
                activeSpecialCircuit={activeSpecialCircuit}
                forcedHighlight={compHoverHl || planetHoverHl || toolbarPresetHl}
                mandalaSvgRef={mandalaSvgRef}
                coreSvgRef={mandalaCoreSvgRef}
                onElementClick={openFullscreenChartCard}
              />
            </div>
          </div>

          {/* 合盤模式白框底下一行：曼陀羅顯示人體圖／全星體切換 ＋ 老師本機合盤配色盤 */}
          {isOverlayView && (
            <div className="wb-mandala-mode-bar">
              {tab === 'mandala' && (
                <>
                  <button
                    type="button"
                    className={`wb-layer-chip ${mandalaDisplayMode === 'bodygraph' ? 'wb-layer-chip--active' : ''}`}
                    onClick={() => setMandalaDisplayMode('bodygraph')}
                    title="顯示中央人體圖，單閘門超過 4 顆星體時折疊為最外 1 顆＋黑色 ..."
                  >
                    顯示人體圖
                  </button>
                  <button
                    type="button"
                    className={`wb-layer-chip ${mandalaDisplayMode === 'allPlanets' ? 'wb-layer-chip--active' : ''}`}
                    onClick={() => setMandalaDisplayMode('allPlanets')}
                    title="隱藏中央人體圖與白色漸層圈，完整展開所有星體"
                  >
                    顯示全星體
                  </button>
                </>
              )}
              <CompositePaletteControl />
            </div>
          )}

          {/* 合盤互動摘要卡（雙人合盤顯示關係主題＋通道互動；本命＋回歸合盤僅顯示通道互動） */}
          {activeComposite && (
            <CompositeSummaryCard
              analysis={activeComposite}
              labelA={booking.nickname || '本命'}
              labelB={secondaryLabel}
              hideRelationshipTheme={chartMode === 'return'}
              onHoverHighlight={setCompHoverHl}
              onOpenChannelCard={openFullscreenChartCard}
            />
          )}

          {/* 跑圖下方圖層總開關列：齒輪固定最左不動，置中顯示提示語，點擊展開下方完整五組圖層 */}
          <div className={`wb-toolbar ${toolbarOpen ? 'wb-toolbar--open' : ''}`}>
            <button
              type="button"
              className={`wb-toolbar__btn wb-toolbar__gear ${toolbarOpen ? 'wb-toolbar__btn--active' : ''}`}
              onClick={() => setToolbarOpen((v) => !v)}
              aria-expanded={toolbarOpen}
              aria-label="展開或收合圖層面板"
              title="點擊展開／收合跑圖圖層開關"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3.2" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>

            <div className="wb-toolbar__slot">
              <span className="wb-toolbar__hint">點擊/長按圖表有驚喜哦</span>
            </div>
          </div>

          {toolbarOpen && (
            <div className="wb-layer-drawer">
              {accOrder.map((accKey) => {
                const isAccDragOver = dragOverAcc === accKey && draggingAcc !== accKey;
                const accSectionDropProps = {
                  onDragOver: (e: React.DragEvent) => {
                    if (!draggingAcc) return;
                    e.preventDefault();
                    if (draggingAcc !== accKey) setDragOverAcc(accKey);
                  },
                  onDrop: (e: React.DragEvent) => {
                    if (!draggingAcc) return;
                    e.preventDefault();
                    const from = (draggingAcc || e.dataTransfer.getData('text/plain')) as AccordionKey;
                    if (from && DEFAULT_ACC_ORDER.includes(from)) {
                      handleReorderAcc(from, accKey);
                    }
                    setDraggingAcc(null);
                    setDragOverAcc(null);
                  },
                };
                const accHeaderDragProps = {
                  draggable: true,
                  title: '點擊展開／收合；按住標題拖曳可調整手風琴順序',
                  onDragStart: (e: React.DragEvent) => {
                    e.stopPropagation();
                    setDraggingAcc(accKey);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', accKey);
                  },
                  onDragEnd: () => {
                    setDraggingAcc(null);
                    setDragOverAcc(null);
                  },
                };

                if (accKey === 'timeline') {
                  return (
                    <div
                      key={accKey}
                      className={`wb-acc-section ${isAccDragOver ? 'wb-acc-section--dragover' : ''}`}
                      {...accSectionDropProps}
                    >
                      <button
                        type="button"
                        className={`wb-acc-header wb-acc-header--drag ${timelineAccOpen ? 'wb-acc-header--open' : ''}`}
                        onClick={() => setTimelineAccOpen((v) => !v)}
                        aria-expanded={timelineAccOpen}
                        {...accHeaderDragProps}
                      >
                        <span className="wb-acc-title">時空旅行</span>
                        <span className="wb-acc-caret" aria-hidden="true">
                          {timelineAccOpen ? '▾' : '▸'}
                        </span>
                      </button>
                      {timelineAccOpen && (
                        <div className="wb-acc-body">
                          <DayScrubber24h
                            windowStartUtc={windowStartInfo.utcDate}
                            ianaTz={ianaTz}
                            offsetMinutes={scrubMinutes}
                            initialMinutes={initialMinutes}
                            spanCount={spanCount}
                            spanUnit={spanUnit}
                            spanDays={spanDays}
                            scan={day24hScan}
                            onChangeOffsetMinutes={setScrubMinutes}
                            onChangeSpan={(nextCount, nextUnit) => {
                              setSpanCount(nextCount);
                              setSpanUnit(nextUnit);
                              const nextTotalMin = computeSpanTotalDays(nextCount, nextUnit) * 1440 - 1;
                              setScrubMinutes((cur) => Math.max(0, Math.min(nextTotalMin, cur)));
                            }}
                            onReset={() => {
                              setSpanCount(1);
                              setSpanUnit('day');
                              setScrubMinutes(initialMinutes);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                }

                if (accKey === 'methods') {
                  return (
                    <div
                      key={accKey}
                      className={`wb-acc-section ${isAccDragOver ? 'wb-acc-section--dragover' : ''}`}
                      {...accSectionDropProps}
                    >
                      <button
                        type="button"
                        className={`wb-acc-header wb-acc-header--drag ${methodsAccOpen ? 'wb-acc-header--open' : ''}`}
                        onClick={() => setMethodsAccOpen((v) => !v)}
                        aria-expanded={methodsAccOpen}
                        {...accHeaderDragProps}
                      >
                        <span className="wb-acc-title">1001 種觀看人類設計的方法</span>
                        <span className="wb-acc-caret" aria-hidden="true">
                          {methodsAccOpen ? '▾' : '▸'}
                        </span>
                      </button>
                      {methodsAccOpen && (
                        <div className="wb-acc-body wb-acc-body--groups">
                    {layerGroupOrder.map((groupKey) => {
                      const isDragOver = dragOverLayerGroup === groupKey && draggingLayerGroup !== groupKey;
                      const dragProps = {
                        draggable: true,
                        onDragStart: (e: React.DragEvent) => {
                          setDraggingLayerGroup(groupKey);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', groupKey);
                        },
                        onDragEnd: () => {
                          setDraggingLayerGroup(null);
                          setDragOverLayerGroup(null);
                        },
                      };
                      const rowDropProps = {
                        onDragOver: (e: React.DragEvent) => {
                          e.preventDefault();
                          if (draggingLayerGroup && draggingLayerGroup !== groupKey) {
                            setDragOverLayerGroup(groupKey);
                          }
                        },
                        onDrop: (e: React.DragEvent) => {
                          e.preventDefault();
                          const from = (draggingLayerGroup ||
                            e.dataTransfer.getData('text/plain')) as LayerGroupKey;
                          if (from && DEFAULT_LAYER_GROUP_ORDER.includes(from)) {
                            handleReorderLayerGroup(from, groupKey);
                          }
                          setDraggingLayerGroup(null);
                          setDragOverLayerGroup(null);
                        },
                      };

                      if (groupKey === 'view') {
                        const isCrossOn = activeLayerPreset?.id === 'incarnation-cross';
                        return (
                          <div
                            key={groupKey}
                            className={`wb-layer-group ${isDragOver ? 'wb-layer-group--dragover' : ''}`}
                            {...rowDropProps}
                          >
                            <span
                              className="wb-layer-group__label wb-layer-group__label--drag"
                              title="拖曳標題可調整圖層順序"
                              {...dragProps}
                            >
                              視角切換
                            </span>
                            <div className="wb-layer-chips">
                              <button
                                type="button"
                                className={`wb-layer-chip ${showNodes ? 'wb-layer-chip--active' : ''}`}
                                onClick={() => setShowNodes((v) => !v)}
                                title="切換南北交點（即時重算跑圖屬性）"
                              >
                                南北交
                              </button>
                              <button
                                type="button"
                                className={`wb-layer-chip wb-layer-chip--glyph ${showChiron ? 'wb-layer-chip--active' : ''}`}
                                onClick={() => {
                                  chironAutoOpenedRef.current = false;
                                  setShowChiron((v) => !v);
                                }}
                                title="切換凱龍（計入人體圖與曼陀羅，即時重算跑圖屬性）"
                              >
                                <PlanetGlyphIcon body="Chiron" size={13} strokeWidth={1.5} />
                              </button>
                              <button
                                type="button"
                                className={`wb-layer-chip wb-layer-chip--glyph ${showLilith ? 'wb-layer-chip--active' : ''}`}
                                onClick={() => setShowLilith((v) => !v)}
                                title="切換莉莉絲（僅顯示符號與 6 爻，不計入人體圖）"
                              >
                                <PlanetGlyphIcon body="Lilith" size={13} strokeWidth={1.5} />
                              </button>
                              <button
                                type="button"
                                className={`wb-layer-chip ${showAngles ? 'wb-layer-chip--active' : ''}`}
                                onClick={() => setShowAngles((v) => !v)}
                                title="切換四大尖軸（ASC / DSC / MC / IC，即時重算跑圖屬性）"
                              >
                                四大尖軸
                              </button>
                              <button
                                type="button"
                                className={`wb-layer-chip ${isCrossOn ? 'wb-layer-chip--active' : ''}`}
                                onMouseEnter={() =>
                                  setHoverLayerPreset({ id: 'incarnation-cross', color: pickRandomGlowColor() })
                                }
                                onMouseLeave={() => setHoverLayerPreset(null)}
                                onClick={() => {
                                  setActiveAminoCodon(null);
                                  setActiveLayerPreset((cur) =>
                                    cur?.id === 'incarnation-cross'
                                      ? null
                                      : { id: 'incarnation-cross', color: hoverLayerPreset?.color || pickRandomGlowColor() }
                                  );
                                }}
                                title="意識與無意識太陽／地球四個閘門"
                              >
                                人生主題
                              </button>
                            </div>
                          </div>
                        );
                      }

                      if (groupKey === 'channelCard') {
                        return (
                          <div
                            key={groupKey}
                            className={`wb-layer-group ${isDragOver ? 'wb-layer-group--dragover' : ''}`}
                            {...rowDropProps}
                          >
                            <span
                              className="wb-layer-group__label wb-layer-group__label--drag"
                              title="拖曳標題可調整圖層順序"
                              {...dragProps}
                            >
                              通道卡片
                            </span>
                            <div className="wb-layer-chips">
                              {(
                                [
                                  { id: 'channel', label: '通道' },
                                  { id: 'subcircuit', label: '電路' },
                                  { id: 'circuit', label: '迴路' },
                                ] as const
                              ).map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  className={`wb-layer-chip ${
                                    !activeLayerPreset && !activeAminoCodon && channelCardMode === m.id
                                      ? 'wb-layer-chip--active'
                                      : ''
                                  }`}
                                  onClick={() => {
                                    setActiveLayerPreset(null);
                                    setActiveAminoCodon(null);
                                    setChannelCardMode(m.id);
                                  }}
                                  title={`切換通道高亮與點擊展開「${m.label}」卡片`}
                                >
                                  {m.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      }

                      if (groupKey === 'centerHover') {
                        return (
                          <div
                            key={groupKey}
                            className={`wb-layer-group ${isDragOver ? 'wb-layer-group--dragover' : ''}`}
                            {...rowDropProps}
                          >
                            <span
                              className="wb-layer-group__label wb-layer-group__label--drag"
                              title="拖曳標題可調整圖層順序"
                              {...dragProps}
                            >
                              中心強調
                            </span>
                            <div className="wb-layer-chips">
                              {(
                                [
                                  { id: 'centerOnly', label: '僅中心', title: 'Hover 能量中心時僅描邊中心本身（曼陀羅仍連動該中心全部閘門）' },
                                  { id: 'centerWithGates', label: '中心＋閘門管', title: 'Hover 能量中心時同時描邊中心與所有連出閘門管子' },
                                ] as const
                              ).map((cm) => (
                                <button
                                  key={cm.id}
                                  type="button"
                                  className={`wb-layer-chip ${centerHoverMode === cm.id ? 'wb-layer-chip--active' : ''}`}
                                  onClick={() => setCenterHoverMode(cm.id)}
                                  title={cm.title}
                                >
                                  {cm.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      }

                      if (groupKey === 'career') {
                        return (
                          <div
                            key={groupKey}
                            className={`wb-layer-group ${isDragOver ? 'wb-layer-group--dragover' : ''}`}
                            {...rowDropProps}
                          >
                            <span
                              className="wb-layer-group__label wb-layer-group__label--drag"
                              title="拖曳標題可調整圖層順序"
                              {...dragProps}
                            >
                              職涯適性
                            </span>
                            <div className="wb-layer-chips">
                              {CAREER_APTITUDE_GROUPS.map((grp) => {
                                const chipKey = `career:${grp.id}`;
                                const isOn = activeAminoCodon?.key === chipKey;
                                return (
                                  <button
                                    key={grp.id}
                                    type="button"
                                    className={`wb-layer-chip ${isOn ? 'wb-layer-chip--active' : ''}`}
                                    onMouseEnter={() =>
                                      setHoverAminoCodon({
                                        key: chipKey,
                                        gates: grp.gates,
                                        color: pickRandomGlowColor(),
                                      })
                                    }
                                    onMouseLeave={() => setHoverAminoCodon(null)}
                                    onClick={() => {
                                      setActiveLayerPreset(null);
                                      setActiveAminoCodon((cur) =>
                                        cur?.key === chipKey
                                          ? null
                                          : {
                                              key: chipKey,
                                              gates: grp.gates,
                                              color: hoverAminoCodon?.color || pickRandomGlowColor(),
                                            }
                                      );
                                    }}
                                    title={`${grp.label}（${grp.subtitle}）：${grp.description}｜閘門 ${grp.gates.join('、')}`}
                                  >
                                    {grp.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      if (groupKey === 'physiology') {
                        return (
                          <div
                            key={groupKey}
                            className={`wb-layer-group ${isDragOver ? 'wb-layer-group--dragover' : ''}`}
                            {...rowDropProps}
                          >
                            <button
                              type="button"
                              className="wb-layer-group__label wb-layer-group__label--drag wb-layer-group__label--toggle"
                              title="點擊或長按可展開／收合全部人體系統；拖曳可調整圖層順序"
                              {...dragProps}
                              onDragStart={(e) => {
                                if (physLongPressTimerRef.current !== null) {
                                  window.clearTimeout(physLongPressTimerRef.current);
                                  physLongPressTimerRef.current = null;
                                }
                                dragProps.onDragStart(e);
                              }}
                              onPointerDown={() => {
                                physLongPressFiredRef.current = false;
                                if (physLongPressTimerRef.current !== null) {
                                  window.clearTimeout(physLongPressTimerRef.current);
                                }
                                physLongPressTimerRef.current = window.setTimeout(() => {
                                  physLongPressFiredRef.current = true;
                                  physLongPressTimerRef.current = null;
                                  setPhysiologyCollapsed((v) => !v);
                                }, 380);
                              }}
                              onPointerUp={() => {
                                if (physLongPressTimerRef.current !== null) {
                                  window.clearTimeout(physLongPressTimerRef.current);
                                  physLongPressTimerRef.current = null;
                                }
                              }}
                              onPointerLeave={() => {
                                if (physLongPressTimerRef.current !== null) {
                                  window.clearTimeout(physLongPressTimerRef.current);
                                  physLongPressTimerRef.current = null;
                                }
                              }}
                              onContextMenu={(e) => e.preventDefault()}
                              onClick={() => {
                                if (physLongPressFiredRef.current) {
                                  physLongPressFiredRef.current = false;
                                  return;
                                }
                                setPhysiologyCollapsed((v) => !v);
                              }}
                            >
                              生理對應
                            </button>
                            <div className="wb-layer-chips">
                              {(physiologyCollapsed ? BODY_SYSTEM_GROUPS.slice(0, 2) : BODY_SYSTEM_GROUPS).map((sys) => {
                                const chipKey = `phys:${sys.id}`;
                                const isOn = activeAminoCodon?.key === chipKey;
                                return (
                                  <button
                                    key={sys.id}
                                    type="button"
                                    className={`wb-layer-chip ${isOn ? 'wb-layer-chip--active' : ''}`}
                                    onMouseEnter={() =>
                                      setHoverAminoCodon({
                                        key: chipKey,
                                        gates: sys.gates,
                                        color: pickRandomGlowColor(),
                                      })
                                    }
                                    onMouseLeave={() => setHoverAminoCodon(null)}
                                    onClick={() => {
                                      setActiveLayerPreset(null);
                                      setActiveAminoCodon((cur) =>
                                        cur?.key === chipKey
                                          ? null
                                          : {
                                              key: chipKey,
                                              gates: sys.gates,
                                              color: hoverAminoCodon?.color || pickRandomGlowColor(),
                                            }
                                      );
                                    }}
                                    title={`${sys.label}：${sys.description}（閘門 ${sys.gates.join('、')}）`}
                                  >
                                    {sys.label}
                                  </button>
                                );
                              })}
                              {physiologyCollapsed && (
                                <button
                                  type="button"
                                  className="wb-layer-chip wb-layer-chip--more"
                                  onClick={() => setPhysiologyCollapsed(false)}
                                  title={`點擊展開全部 ${BODY_SYSTEM_GROUPS.length} 個人體系統（點擊左側標題可再折疊）`}
                                >
                                  …
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      }

                      if (groupKey === 'aminoCodon') {
                        return (
                          <div
                            key={groupKey}
                            className={`wb-layer-group ${isDragOver ? 'wb-layer-group--dragover' : ''}`}
                            {...rowDropProps}
                          >
                            <button
                              type="button"
                              className="wb-layer-group__label wb-layer-group__label--drag wb-layer-group__label--toggle"
                              title="單點切換「胺基酸／密碼子環」；長按收合或展開為單行；拖曳調整順序"
                              {...dragProps}
                              onDragStart={(e) => {
                                if (aminoLongPressTimerRef.current !== null) {
                                  window.clearTimeout(aminoLongPressTimerRef.current);
                                  aminoLongPressTimerRef.current = null;
                                }
                                dragProps.onDragStart(e);
                              }}
                              onPointerDown={() => {
                                aminoLongPressFiredRef.current = false;
                                if (aminoLongPressTimerRef.current !== null) {
                                  window.clearTimeout(aminoLongPressTimerRef.current);
                                }
                                aminoLongPressTimerRef.current = window.setTimeout(() => {
                                  aminoLongPressFiredRef.current = true;
                                  aminoLongPressTimerRef.current = null;
                                  setAminoCodonCollapsed((v) => !v);
                                }, 380);
                              }}
                              onPointerUp={() => {
                                if (aminoLongPressTimerRef.current !== null) {
                                  window.clearTimeout(aminoLongPressTimerRef.current);
                                  aminoLongPressTimerRef.current = null;
                                }
                              }}
                              onPointerLeave={() => {
                                if (aminoLongPressTimerRef.current !== null) {
                                  window.clearTimeout(aminoLongPressTimerRef.current);
                                  aminoLongPressTimerRef.current = null;
                                }
                              }}
                              onContextMenu={(e) => e.preventDefault()}
                              onClick={() => {
                                if (aminoLongPressFiredRef.current) {
                                  aminoLongPressFiredRef.current = false;
                                  return;
                                }
                                setAminoCodonMode((m) => (m === 'amino' ? 'codon' : 'amino'));
                              }}
                            >
                              {aminoCodonMode === 'amino' ? '胺基酸' : '密碼子環'}
                            </button>
                            <div className="wb-layer-chips">
                              {(aminoCodonCollapsed ? AMINO_CODON_CHIPS.slice(0, 2) : AMINO_CODON_CHIPS).map((item) => {
                                const isOn = activeAminoCodon?.key === item.key;
                                return (
                                  <button
                                    key={item.key}
                                    type="button"
                                    className={`wb-layer-chip ${isOn ? 'wb-layer-chip--active' : ''}`}
                                    onMouseEnter={() =>
                                      setHoverAminoCodon({
                                        key: item.key,
                                        gates: item.gates,
                                        color: pickRandomGlowColor(),
                                      })
                                    }
                                    onMouseLeave={() => setHoverAminoCodon(null)}
                                    onClick={() => {
                                      setActiveLayerPreset(null);
                                      setActiveAminoCodon((cur) =>
                                        cur?.key === item.key
                                          ? null
                                          : {
                                              key: item.key,
                                              gates: item.gates,
                                              color: hoverAminoCodon?.color || pickRandomGlowColor(),
                                            }
                                      );
                                    }}
                                    title={item.description}
                                  >
                                    {aminoCodonMode === 'amino' ? item.aminoLabel : item.codonLabel}
                                  </button>
                                );
                              })}
                              {aminoCodonCollapsed && (
                                <button
                                  type="button"
                                  className="wb-layer-chip wb-layer-chip--more"
                                  onClick={() => setAminoCodonCollapsed(false)}
                                  title="點擊展開全部 22 組（長按左側標題可再折疊）"
                                >
                                  …
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      }

                      const titleMap: Record<LayerPresetCategory, string> = {
                        special: '特殊電路',
                        channelType: '通道類型',
                        gateTheme: '閘門主題',
                        gkSiddhi: 'GK 悉地',
                      };
                      const items = LAYER_PRESETS.filter((p) => p.category === groupKey);
                      return (
                        <div
                          key={groupKey}
                          className={`wb-layer-group ${isDragOver ? 'wb-layer-group--dragover' : ''}`}
                          {...rowDropProps}
                        >
                          <span
                            className="wb-layer-group__label wb-layer-group__label--drag"
                            title="拖曳標題可調整圖層順序"
                            {...dragProps}
                          >
                            {titleMap[groupKey]}
                          </span>
                          <div className="wb-layer-chips">
                            {items.map((item) => {
                              const isOn = activeLayerPreset?.id === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  className={`wb-layer-chip ${isOn ? 'wb-layer-chip--active' : ''}`}
                                  onMouseEnter={() =>
                                    setHoverLayerPreset({ id: item.id, color: pickRandomGlowColor() })
                                  }
                                  onMouseLeave={() => setHoverLayerPreset(null)}
                                  onClick={() => {
                                    setActiveAminoCodon(null);
                                    setActiveLayerPreset((cur) =>
                                      cur?.id === item.id
                                        ? null
                                        : { id: item.id, color: hoverLayerPreset?.color || pickRandomGlowColor() }
                                    );
                                  }}
                                  title={item.description}
                                >
                                  {item.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                        </div>
                      )}
                    </div>
                  );
                }

                if (accKey === 'health') {
                  return (
                    <div
                      key={accKey}
                      className={`wb-acc-section ${isAccDragOver ? 'wb-acc-section--dragover' : ''}`}
                      {...accSectionDropProps}
                    >
                      <button
                        type="button"
                        className={`wb-acc-header wb-acc-header--drag ${healthAccOpen ? 'wb-acc-header--open' : ''}`}
                        onClick={() => setHealthAccOpen((v) => !v)}
                        aria-expanded={healthAccOpen}
                        {...accHeaderDragProps}
                      >
                        <span className="wb-acc-title">健康弱點</span>
                        <span className="wb-acc-caret" aria-hidden="true">
                          {healthAccOpen ? '▾' : '▸'}
                        </span>
                      </button>
                      {healthAccOpen && healthAnalysis && (
                        <div className="wb-acc-body">
                          {healthAnalysis.top3.length > 0 && (
                            <div className="wb-health-top3" aria-label="健康弱點前三多系統統計">
                              {healthAnalysis.top3.map((stat, idx) => {
                                const chipKey = `phys:${stat.system.id}`;
                                const isOn = activeAminoCodon?.key === chipKey;
                                return (
                                  <span key={stat.system.id} className="wb-health-top3-seg">
                                    {idx > 0 && <span className="wb-health-gt">&gt;</span>}
                                    <button
                                      type="button"
                                      className={`wb-layer-chip ${isOn ? 'wb-layer-chip--active' : ''}`}
                                      onMouseEnter={() =>
                                        setHoverAminoCodon({
                                          key: chipKey,
                                          gates: stat.system.gates,
                                          color: pickRandomGlowColor(),
                                        })
                                      }
                                      onMouseLeave={() => setHoverAminoCodon(null)}
                                      onClick={() => {
                                        setActiveLayerPreset(null);
                                        setActiveAminoCodon((cur) =>
                                          cur?.key === chipKey
                                            ? null
                                            : {
                                                key: chipKey,
                                                gates: stat.system.gates,
                                                color: hoverAminoCodon?.color || pickRandomGlowColor(),
                                              }
                                        );
                                      }}
                                      title={`${stat.system.label}（本盤無意識側出現 ${stat.count} 次）：${stat.system.description}`}
                                    >
                                      {stat.system.label}({stat.count})
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          <div className="wb-health-table-wrap">
                            <table className="wb-health-table">
                              <thead>
                                <tr>
                                  <th>編號</th>
                                  <th>黑/紅</th>
                                  <th>星體</th>
                                  <th>閘門</th>
                                  <th>健康弱點</th>
                                </tr>
                              </thead>
                              <tbody>
                                {healthAnalysis.rows.map((row) => (
                                  <tr
                                    key={row.index}
                                    onMouseEnter={() =>
                                      setPlanetHoverHl({
                                        gates: [row.gate],
                                        centers: [],
                                        color: pickRandomGlowColor(),
                                        linkedGates: [row.gate],
                                      })
                                    }
                                    onMouseLeave={() => setPlanetHoverHl(null)}
                                  >
                                    <td className="wb-health-idx">{row.index}</td>
                                    <td className="wb-health-side-cell">
                                      <span className="wb-health-side-red">{row.sideLabel}</span>
                                    </td>
                                    <td className="wb-health-planet">{row.planetZh}</td>
                                    <td>
                                      <button
                                        type="button"
                                        className="wb-health-gate-btn"
                                        onClick={() =>
                                          openFullscreenChartCard({
                                            category: 'Gate',
                                            value: String(row.gate),
                                            displayValue: `閘門 ${row.gate}（${GATE_BY_NUMBER[row.gate]?.hdTitle || ''}）`,
                                          })
                                        }
                                        title={`點擊檢視閘門 ${row.gate}.${row.line} 知識卡`}
                                      >
                                        {row.gate}.{row.line}
                                      </button>
                                    </td>
                                    <td className="wb-health-phys">{row.physiology}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                if (accKey === 'career') {
                  return (
                    <div
                      key={accKey}
                      className={`wb-acc-section ${isAccDragOver ? 'wb-acc-section--dragover' : ''}`}
                      {...accSectionDropProps}
                    >
                      <button
                        type="button"
                        className={`wb-acc-header wb-acc-header--drag ${careerAccOpen ? 'wb-acc-header--open' : ''}`}
                        onClick={() => setCareerAccOpen((v) => !v)}
                        aria-expanded={careerAccOpen}
                        {...accHeaderDragProps}
                      >
                        <span className="wb-acc-title">職涯適性表</span>
                        <span className="wb-acc-caret" aria-hidden="true">
                          {careerAccOpen ? '▾' : '▸'}
                        </span>
                      </button>
                      {careerAccOpen && careerAnalysis.length > 0 && (
                        <div className="wb-acc-body">
                          <div className="wb-health-table-wrap">
                            <table className="wb-health-table wb-career-table">
                              <thead>
                                <tr>
                                  <th>分組</th>
                                  <th className="wb-career-num">總計</th>
                                  <th className="wb-career-num">特徵數</th>
                                  <th className="wb-career-num">
                                    <button
                                      type="button"
                                      className="wb-career-th-btn"
                                      onClick={() =>
                                        openFullscreenChartCard({
                                          category: 'CareerAptitude',
                                          value: '適性',
                                          displayValue: '適性（Total %）',
                                        })
                                      }
                                      title="點擊檢視「適性（Total %）」說明卡"
                                    >
                                      適性
                                    </button>
                                  </th>
                                  <th className="wb-career-num">
                                    <button
                                      type="button"
                                      className="wb-career-th-btn"
                                      onClick={() =>
                                        openFullscreenChartCard({
                                          category: 'CareerAptitude',
                                          value: '投入程度',
                                          displayValue: '投入程度（Active %）',
                                        })
                                      }
                                      title="點擊檢視「投入程度（Active %）」說明卡"
                                    >
                                      投入度
                                    </button>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {careerAnalysis.map((row) => (
                                  <tr
                                    key={row.group.id}
                                    onMouseEnter={() =>
                                      setPlanetHoverHl({
                                        gates: row.group.gates,
                                        centers: [],
                                        color: pickRandomGlowColor(),
                                        linkedGates: row.group.gates,
                                      })
                                    }
                                    onMouseLeave={() => setPlanetHoverHl(null)}
                                  >
                                    <td className="wb-career-group-cell">
                                      <button
                                        type="button"
                                        className="wb-career-group-btn"
                                        style={{ borderLeftColor: row.group.accentColor }}
                                        onClick={() =>
                                          openFullscreenChartCard({
                                            category: 'CareerAptitude',
                                            value: row.group.label,
                                            displayValue: `${row.group.label}（${row.group.subtitle}）`,
                                          })
                                        }
                                        title={`點擊檢視「${row.group.label}」職涯適性說明卡（${row.group.departments}）`}
                                      >
                                        <span className="wb-career-group-name">{row.group.label}</span>
                                        <span className="wb-career-group-sub">{row.group.subtitle}</span>
                                      </button>
                                    </td>
                                    <td className="wb-career-num">{row.actCount}</td>
                                    <td className="wb-career-num">{row.traitsCount}</td>
                                    <td className="wb-career-num wb-career-pct">{row.aptitudePct}%</td>
                                    <td className="wb-career-num">{row.engagementPct}%</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={accKey}
                    className={`wb-acc-section ${isAccDragOver ? 'wb-acc-section--dragover' : ''}`}
                    {...accSectionDropProps}
                  >
                    <button
                      type="button"
                      className={`wb-acc-header wb-acc-header--drag ${propsAccOpen ? 'wb-acc-header--open' : ''}`}
                      onClick={() => setPropsAccOpen((v) => !v)}
                      aria-expanded={propsAccOpen}
                      {...accHeaderDragProps}
                    >
                      <span className="wb-acc-title">屬性</span>
                      <span className="wb-acc-caret" aria-hidden="true">
                        {propsAccOpen ? '▾' : '▸'}
                      </span>
                    </button>
                    {propsAccOpen && (
                      <div className="wb-acc-body">
                    <ul className="confirm-summary__list wb-props-list" style={{ marginTop: 0 }}>
                      {(() => {
                        const planetaryCycle = computeCurrentPlanetaryCycle(booking.birthInfo.birthDate);
                        const propMap: Record<
                          string,
                          {
                            category: string;
                            raw: string;
                            display: string;
                            planetCardKey?: string | null;
                            planetCardTitle?: string;
                            multiValues?: Array<{ raw: string; display: string }>;
                          }
                        > = {
                          Type: { category: 'Type', raw: derived.Type, display: spaceZhEn(derived.Type) },
                          Profile: {
                            category: 'Profile',
                            raw: derived.Profile,
                            display: spaceZhEn(formatProfileDisplay(derived.Profile)),
                          },
                          Authority: {
                            category: 'Authority',
                            raw: derived.Authority,
                            display: spaceZhEn(derived.Authority),
                          },
                          Definition: {
                            category: 'Definition',
                            raw: derived.Definition,
                            display: spaceZhEn(derived.Definition),
                          },
                          'Incarnation Cross': {
                            category: 'Incarnation Cross',
                            raw: derived.CrossChinese || derived.CrossEnglish,
                            display: spaceZhEn(derived.CrossChinese || derived.CrossEnglish),
                          },
                          Variables: {
                            category: 'Variables',
                            raw: '',
                            display: '',
                            multiValues: getVariablesRows(derived),
                          },
                          'Zen HD Mode': {
                            category: 'Zen HD Mode',
                            raw: derived.Mode,
                            display: spaceZhEn(derived.Mode),
                          },
                          ...(planetaryCycle
                            ? {
                                星體週期: {
                                  category: '星體週期',
                                  raw: planetaryCycle.agentLabel,
                                  display: planetaryCycle.display,
                                  planetCardKey: planetaryCycle.planetKey,
                                  planetCardTitle: `${planetaryCycle.agentLabel}（星體週期）`,
                                },
                              }
                            : {}),
                        };
                        return propOrder.map((cat) => propMap[cat]).filter(Boolean);
                      })().map((item) => {
                        const hasLabelCard = Boolean(lookupHdLabelDictionary(item.category));
                        const isPropDragOver = dragOverProp === item.category && draggingProp !== item.category;
                        const labelDragProps = {
                          draggable: true,
                          onDragStart: (e: React.DragEvent) => {
                            setDraggingProp(item.category);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', item.category);
                          },
                          onDragEnd: () => {
                            setDraggingProp(null);
                            setDragOverProp(null);
                          },
                        };
                        return (
                          <li
                            key={item.category}
                            className={`wb-prop-item ${isPropDragOver ? 'wb-prop-item--dragover' : ''}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (draggingProp && draggingProp !== item.category) {
                                setDragOverProp(item.category);
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const from = draggingProp || e.dataTransfer.getData('text/plain');
                              if (from && (DEFAULT_PROP_ORDER as readonly string[]).includes(from)) {
                                handleReorderProp(from, item.category);
                              }
                              setDraggingProp(null);
                              setDragOverProp(null);
                            }}
                          >
                            {hasLabelCard ? (
                              <button
                                type="button"
                                className="wb-prop-label-btn wb-prop-label--drag"
                                onClick={(e) => openLabelDictionaryCard(item.category, e.currentTarget)}
                                title={`點擊檢視「${item.category}」概念說明／拖曳調整順序`}
                                {...labelDragProps}
                              >
                                {item.category}
                              </button>
                            ) : (
                              <span
                                className="wb-prop-label--drag"
                                title="拖曳標題可調整屬性順序"
                                {...labelDragProps}
                              >
                                {item.category}
                              </span>
                            )}
                            {item.multiValues ? (
                              <div className="wb-prop-multi">
                                {item.multiValues.map((mv) => (
                                  <button
                                    key={mv.raw}
                                    type="button"
                                    className="wb-prop-trigger"
                                    onClick={(e) =>
                                      openKnowledgeCard(
                                        item.category,
                                        mv.raw,
                                        mv.display,
                                        e.currentTarget
                                      )
                                    }
                                    title={`點擊檢視「${mv.display}」Notion 資訊卡`}
                                  >
                                    <strong>{mv.display}</strong>
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="wb-prop-trigger"
                                onClick={(e) => {
                                  if (item.planetCardKey) {
                                    openFullscreenChartCard({
                                      category: 'Planet',
                                      value: `Personality::${item.planetCardKey}`,
                                      displayValue: item.planetCardTitle || item.display,
                                    });
                                    return;
                                  }
                                  openKnowledgeCard(
                                    item.category,
                                    item.raw,
                                    item.display,
                                    e.currentTarget
                                  );
                                }}
                                title={`點擊檢視「${item.category}」Notion 資訊卡`}
                              >
                                <strong>{item.display}</strong>
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activePopover && (
            <KnowledgeCardPopover
              bookingId={booking.id}
              target={activePopover}
              data={cardCache[`${activePopover.category}::${activePopover.value}`] || null}
              loading={popoverLoading}
              error={popoverError}
              canGoBack={popoverHistory.length > 0}
              onGoBack={handleGoBackCard}
              onClose={() => {
                setActivePopover(null);
                setPopoverHistory([]);
              }}
              onSaveContent={handleSaveKnowledgeCard}
              onSaveProperty={handleSaveProperty}
              onSaveJournal={handleSaveJournal}
              onNavigateRelation={handleNavigateRelation}
              onSwitchSiblingChannel={handleSwitchSiblingChannel}
            />
          )}

          {/* 老師現場解讀筆記（支援 Ctrl+Z/Y 與行動端復原重做；首次存圖，後續僅更新文字區） */}
          <label className="field" style={{ marginTop: 14 }}>
            <span>老師現場解讀筆記（存回 Notion 供復盤）</span>
            <UndoableTextarea
              rows={4}
              resetKey={booking.id}
              placeholder="記錄本次解讀重點、客戶卡點與觀察…"
              value={notes}
              onValueChange={handleNoteChange}
            />
          </label>

          {saveStatus && (
            <div className={saveStatus.startsWith('✘') ? 'alert-error' : 'notice'} style={{ marginTop: 10 }}>
              {saveStatus}
            </div>
          )}

          <div className="wb-notion-actions" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn--primary btn--lg"
              disabled={savingNotion}
              onClick={() => handleSaveToNotion(false)}
            >
              {savingNotion
                ? notionSavedState.saved
                  ? '更新中…'
                  : '存檔中…'
                : notionSavedState.saved
                ? '編輯更新筆記'
                : 'Notion 存檔'}
            </button>
            {notionSavedState.saved && (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={savingNotion}
                onClick={() => handleSaveToNotion(true)}
                title="若已校正出生時間，可點此重新產生並補存新圖檔"
              >
                重新存圖
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
