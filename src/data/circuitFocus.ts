import { CenterId, CHANNELS, ChannelInfo } from './mandalaData';

export interface FocusOption {
  id: string;
  label: string;
  gates: number[];
  centers: CenterId[];
}

export interface FocusMenuState {
  sourceGate: number;
  options: FocusOption[];
  activeId: string;
}

const SUB_CIRCUIT_CHANNELS: Record<string, string[]> = {
  '個體-領悟': ['61-24', '43-23', '1-8', '14-2', '60-3', '38-28', '39-55', '22-12', '57-20'],
  '個體-定位': ['51-25', '34-10'],
  '集體-理性': ['63-4', '17-62', '48-16', '7-31', '5-15', '52-9', '58-18'],
  '集體-體驗': ['64-47', '11-56', '36-35', '13-33', '29-46', '53-42', '41-30'],
  '家族-合作': ['21-45', '44-26', '37-40', '49-19', '54-32'],
  '家族-守護': ['59-6', '50-27'],
};

const MAJOR_CIRCUIT_SUBS: Record<string, string[]> = {
  個體迴路: ['個體-領悟', '個體-定位'],
  集體迴路: ['集體-理性', '集體-體驗'],
  家族迴路: ['家族-合作', '家族-守護'],
};

const INTEGRATION_BY_GATE: Record<number, string[]> = {
  10: ['10-20', '34-10', '57-10'],
  20: ['10-20', '34-20', '57-20'],
  34: ['34-10', '34-20', '34-57'],
  57: ['57-10', '57-20', '34-57'],
};

const ALL_INTEGRATION_CHANNELS = ['10-20', '34-10', '57-10', '34-20', '57-20', '34-57'];

function normalizeChannelId(code: string): string {
  const m = code.match(/(\d+)\s*-\s*(\d+)/);
  if (!m) return code;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function findChannelByCode(code: string): ChannelInfo | undefined {
  const target = normalizeChannelId(code);
  return CHANNELS.find((ch) => normalizeChannelId(ch.id) === target);
}

function displayChannelCode(code: string): string {
  const m = code.match(/(\d+)\s*-\s*(\d+)/);
  if (!m) return code;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function collectFromChannelCodes(codes: string[]): { gates: number[]; centers: CenterId[] } {
  const gateSet = new Set<number>();
  const centerSet = new Set<CenterId>();
  for (const code of codes) {
    const ch = findChannelByCode(code);
    if (!ch) continue;
    gateSet.add(ch.gates[0]);
    gateSet.add(ch.gates[1]);
    centerSet.add(ch.centers[0]);
    centerSet.add(ch.centers[1]);
  }
  return { gates: Array.from(gateSet), centers: Array.from(centerSet) };
}

/**
 * 依據長按的閘門管線編號，產出「聚光膠囊列」的層級選項：
 * - 整合四閘門（10/20/34/57）：該閘門出去的 3 條通道 ＋ 全部整合通道
 * - 一般通道：單通道 → 子電路 → 大迴路
 */
export function buildFocusMenuForGate(
  gateNum: number,
  activeChannels: ChannelInfo[]
): FocusMenuState | null {
  // 1. 整合四閘門特例
  if (INTEGRATION_BY_GATE[gateNum]) {
    const codes = INTEGRATION_BY_GATE[gateNum];
    const options: FocusOption[] = codes.map((code) => {
      const { gates, centers } = collectFromChannelCodes([code]);
      const disp = displayChannelCode(code);
      return { id: `ch-${disp}`, label: disp, gates, centers };
    });
    const allInt = collectFromChannelCodes(ALL_INTEGRATION_CHANNELS);
    options.push({
      id: 'integration-all',
      label: '全部整合',
      gates: allInt.gates,
      centers: allInt.centers,
    });

    // 若其中某條為此設計圖已接通的通道，預設高亮那一條；否則高亮第一條
    const activeMatch = activeChannels.find(
      (ch) => ch.gates[0] === gateNum || ch.gates[1] === gateNum
    );
    const defaultId = activeMatch
      ? `ch-${displayChannelCode(activeMatch.id)}`
      : options[0].id;
    const matchedOpt = options.find((o) => o.id === defaultId) || options[0];

    return { sourceGate: gateNum, options, activeId: matchedOpt.id };
  }

  // 2. 一般通道：找出所屬通道 → 子電路 → 大迴路
  const ch =
    activeChannels.find((c) => c.gates[0] === gateNum || c.gates[1] === gateNum) ||
    CHANNELS.find((c) => c.gates[0] === gateNum || c.gates[1] === gateNum);
  if (!ch) return null;

  const normCh = normalizeChannelId(ch.id);
  const disp = displayChannelCode(ch.id);
  const options: FocusOption[] = [
    {
      id: `ch-${disp}`,
      label: `${disp} ${ch.name}`,
      gates: [ch.gates[0], ch.gates[1]],
      centers: [ch.centers[0], ch.centers[1]],
    },
  ];

  // 尋找所屬子電路與大迴路
  let subName = '';
  for (const [sub, list] of Object.entries(SUB_CIRCUIT_CHANNELS)) {
    if (list.some((c) => normalizeChannelId(c) === normCh)) {
      subName = sub;
      const subData = collectFromChannelCodes(list);
      options.push({
        id: `sub-${sub}`,
        label: sub,
        gates: subData.gates,
        centers: subData.centers,
      });
      break;
    }
  }

  if (subName) {
    for (const [major, subs] of Object.entries(MAJOR_CIRCUIT_SUBS)) {
      if (subs.includes(subName)) {
        const allCodes = subs.flatMap((s) => SUB_CIRCUIT_CHANNELS[s] || []);
        const majorData = collectFromChannelCodes(allCodes);
        options.push({
          id: `major-${major}`,
          label: major,
          gates: majorData.gates,
          centers: majorData.centers,
        });
        break;
      }
    }
  }

  return { sourceGate: gateNum, options, activeId: options[0].id };
}
