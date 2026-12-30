import { CelestialBodyKey } from '../engine/hdCalculator';
import { LINE_FIXINGS } from './fixings';

export interface PlanetMetaInfo {
  zhName: string;
  keyword: string;
}

/** 同步自 Victor Notion「十、星體 Imprinting Agent」資料庫關鍵字 */
export const PLANET_KEYWORDS: Record<CelestialBodyKey, PlanetMetaInfo> = {
  Sun: { zhName: '太陽', keyword: '此生要成為的目標（眼睛總是看著這裡）' },
  Earth: { zhName: '地球', keyword: '生命的起點（生而為人降生在地球母親上）' },
  'North Node': { zhName: '北交點', keyword: '生命目標所在的舞台' },
  'South Node': { zhName: '南交點', keyword: '生命起點所在的舞台' },
  Moon: { zhName: '月亮', keyword: '0~7 歲、內在驅動力' },
  Mercury: { zhName: '水星', keyword: '7~14 歲、心智、覺察、溝通、想法' },
  Venus: { zhName: '金星', keyword: '14~21 歲、理解世界的模式、美學、價值觀、社會、關係' },
  Mars: { zhName: '火星', keyword: '21~28 歲、未成熟的能量、慾望、氣勢' },
  Jupiter: { zhName: '木星', keyword: '28~35 歲、擴張、機會、保護' },
  Saturn: { zhName: '土星', keyword: '35~42 歲、校準、紀律' },
  Uranus: { zhName: '天王星', keyword: '42~49 歲、創新、反常、革命' },
  Neptune: { zhName: '海王星', keyword: '49~56 歲、神秘、幻想、靈性' },
  Pluto: { zhName: '冥王星', keyword: '56~63 歲、天真、真實' },
  Chiron: { zhName: '凱龍星', keyword: '生命的傷痕、療癒主題' },
  Lilith: { zhName: '莉莉絲', keyword: '反映內在深層陰影，與獨立、反叛的慾望' },
  ASC: { zhName: '上升點', keyword: '外在展現的入口' },
  DSC: { zhName: '下降點', keyword: '關係互動的鏡像' },
  MC: { zhName: '天頂', keyword: '社會定位與天職方向' },
  IC: { zhName: '天底', keyword: '內在根基與家族歸屬' },
};

export type FixingStatus = 'exalted' | 'detriment' | 'both' | null;

/**
 * 檢查某星體在指定 Gate.Line 上是否觸發上升（▲ Exaltation）或下降（▼ Detriment）
 */
export function getPlanetLineFixing(
  body: CelestialBodyKey,
  gate: number,
  line: number
): FixingStatus {
  const rule = LINE_FIXINGS[`${gate}.${line}`];
  if (!rule) return null;
  const isEx = rule.exalted === body;
  const isDet = rule.detriment === body;
  if (isEx && isDet) return 'both';
  if (isEx) return 'exalted';
  if (isDet) return 'detriment';
  return null;
}

export function fixingSymbol(status: FixingStatus): string {
  if (status === 'exalted') return '▲';
  if (status === 'detriment') return '▼';
  if (status === 'both') return '▲▼';
  return '';
}

export function fixingLabel(status: FixingStatus): string {
  if (status === 'exalted') return '▲ 上升';
  if (status === 'detriment') return '▼ 下降';
  if (status === 'both') return '▲▼ 並列';
  return '';
}
