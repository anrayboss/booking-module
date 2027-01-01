import { CelestialBodyKey, PLANET_ORDER_CORE, PlanetaryActivation } from '../engine/hdCalculator';

export type CareerGroupId =
  | 'management'
  | 'competitiveness'
  | 'direction'
  | 'logic'
  | 'interaction'
  | 'innovation';

export interface CareerAptitudeGroup {
  id: CareerGroupId;
  label: string;
  subtitle: string;
  channel: [number, number];
  gates: number[];
  departments: string;
  accentColor: string;
  description: string;
}

/**
 * BG5 / OC16 大團體力量屬性（六大分組，完整覆蓋 64 閘門：10+4+8+16+16+10 = 64）
 */
export const CAREER_APTITUDE_GROUPS: ReadonlyArray<CareerAptitudeGroup> = [
  {
    id: 'management',
    label: '管理',
    subtitle: '教育/執行者',
    channel: [45, 21],
    gates: [45, 21, 54, 32, 44, 26, 19, 49, 37, 40],
    departments: '業務部、直銷部',
    accentColor: '#e07a5f',
    description: '最高指導單位、教育與執行、野心評估、說服行銷與團體資源統籌（業務部、直銷部）',
  },
  {
    id: 'competitiveness',
    label: '競爭力',
    subtitle: '競爭/能耐',
    channel: [51, 25],
    gates: [51, 25, 10, 34],
    departments: '人事部、稽核部',
    accentColor: '#f2b880',
    description: 'Wa 的靈魂與本質就是競爭、事業成功的核心、天真的魄力與適應性（人事部、稽核部）',
  },
  {
    id: 'direction',
    label: '方向',
    subtitle: '財政/計畫',
    channel: [14, 2],
    gates: [14, 2, 61, 24, 43, 23, 8, 1],
    departments: '總務部、企劃部',
    accentColor: '#eab308',
    description: '該如何花錢、事業發展方向、豐盛靈感、架構與效率、創意自我表達（總務部、企劃部）',
  },
  {
    id: 'logic',
    label: '邏輯',
    subtitle: '認可/安全性',
    channel: [27, 50],
    gates: [27, 50, 63, 4, 17, 62, 48, 16, 18, 58, 9, 52, 5, 15, 7, 31],
    departments: '人事部、法務部、風險管理部',
    accentColor: '#68a691',
    description: '辨識敵我、將 OC16 群聚一起、傳統智能、修正錯誤與內部安全（人事部、法務部、風險管理部）',
  },
  {
    id: 'interaction',
    label: '互動',
    subtitle: '調查/環境',
    channel: [59, 6],
    gates: [59, 6, 64, 47, 11, 56, 35, 36, 30, 41, 53, 42, 29, 46, 13, 33],
    departments: '公關部、廣告部、財務部',
    accentColor: '#7aa2f7',
    description: '交涉互動溝通、產品情感體驗、想像期待、監督內外與分享盈利報償（公關部、廣告部、財務部）',
  },
  {
    id: 'innovation',
    label: '革新',
    subtitle: '改革/結構',
    channel: [3, 60],
    gates: [3, 60, 38, 28, 57, 20, 39, 55, 22, 12],
    departments: '產品研發部、進口部',
    accentColor: '#a78bfa',
    description: '突變壓力、舊架構新改革、創意力量、好還要更好、與未來作戰（產品研發部、進口部）',
  },
];

export interface CareerAptitudeRow {
  group: CareerAptitudeGroup;
  /** # Total：該分組總特徵數（恆常不變） */
  totalGates: number;
  /** # Act（總計）：整張圖特徵啟動總數（含重複啟動） */
  actCount: number;
  /** # Traits（特徵數）：不重複啟動閘門數（同一特徵只計一次） */
  traitsCount: number;
  /** Total %（適性）：整體特徵啟動率 = round(#Act / #Total * 100) */
  aptitudePct: number;
  /** Active %（投入度）：人力資源啟動率 = round(#Traits / #Total * 100) */
  engagementPct: number;
}

/**
 * 依 BG5 / OC16 規則計算職涯適性表：
 * 統計意識＋無意識 26 顆核心星體（Sun→Pluto）於六大分組之啟動次數與不重複閘門數，
 * 並依「適性 (Total %)」由高到低、「投入度 (Active %)」由高到低排序。
 */
export function computeCareerAptitude(
  design: Record<CelestialBodyKey, PlanetaryActivation>,
  personality: Record<CelestialBodyKey, PlanetaryActivation>,
  options?: { includeNodes?: boolean; includeChiron?: boolean }
): CareerAptitudeRow[] {
  const includeNodes = options?.includeNodes ?? true;
  const includeChiron = options?.includeChiron ?? false;
  const activeBodies: CelestialBodyKey[] = PLANET_ORDER_CORE.filter(
    (b) => includeNodes || (b !== 'North Node' && b !== 'South Node')
  );
  if (includeChiron && design.Chiron && personality.Chiron) {
    activeBodies.push('Chiron');
  }

  const gateCounts = new Map<number, number>();
  for (const body of activeBodies) {
    const dg = design[body]?.gate;
    if (dg) gateCounts.set(dg, (gateCounts.get(dg) || 0) + 1);
    const pg = personality[body]?.gate;
    if (pg) gateCounts.set(pg, (gateCounts.get(pg) || 0) + 1);
  }

  const rows: CareerAptitudeRow[] = CAREER_APTITUDE_GROUPS.map((group) => {
    const totalGates = group.gates.length;
    let actCount = 0;
    let traitsCount = 0;
    for (const g of group.gates) {
      const c = gateCounts.get(g) || 0;
      if (c > 0) {
        actCount += c;
        traitsCount += 1;
      }
    }
    const aptitudePct = Math.round((actCount / totalGates) * 100);
    const engagementPct = Math.round((traitsCount / totalGates) * 100);
    return {
      group,
      totalGates,
      actCount,
      traitsCount,
      aptitudePct,
      engagementPct,
    };
  });

  return rows.sort((a, b) => {
    if (b.aptitudePct !== a.aptitudePct) return b.aptitudePct - a.aptitudePct;
    if (b.engagementPct !== a.engagementPct) return b.engagementPct - a.engagementPct;
    if (b.actCount !== a.actCount) return b.actCount - a.actCount;
    return b.traitsCount - a.traitsCount;
  });
}
