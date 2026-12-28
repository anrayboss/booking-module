/**
 * 全球主要城市經緯度與 IANA 法定時區資料庫（零依賴、商用安全）
 * 結合瀏覽器原生 Intl.DateTimeFormat，自動精準還原 1900–2100 歷史日光節約時間（含台灣 1945–1979 DST）為 UTC。
 */

export interface CityGeoRecord {
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  tz: string; // IANA tzdb identifier, e.g. 'Asia/Taipei'
}

export const CITY_GEO_DB: readonly CityGeoRecord[] = [
  // 台灣全縣市
  { name: '台北', aliases: ['臺北', '台北市', '臺北市', 'taipei', 'tpe', '板橋', '新北', '新北市', '中和', '永和', '新店', '三重', '淡水'], lat: 25.033, lng: 121.5654, tz: 'Asia/Taipei' },
  { name: '基隆', aliases: ['基隆市', 'keelung'], lat: 25.1276, lng: 121.7392, tz: 'Asia/Taipei' },
  { name: '桃園', aliases: ['桃園市', '中壢', 'taoyuan'], lat: 24.9936, lng: 121.301, tz: 'Asia/Taipei' },
  { name: '新竹', aliases: ['新竹市', '新竹縣', '竹北', 'hsinchu'], lat: 24.8138, lng: 120.9675, tz: 'Asia/Taipei' },
  { name: '苗栗', aliases: ['苗栗縣', '苗栗市', 'miaoli'], lat: 24.5602, lng: 120.8214, tz: 'Asia/Taipei' },
  { name: '台中', aliases: ['臺中', '台中市', '臺中市', '豐原', 'taichung'], lat: 24.1477, lng: 120.6736, tz: 'Asia/Taipei' },
  { name: '彰化', aliases: ['彰化縣', '彰化市', '員林', 'changhua'], lat: 24.0518, lng: 120.5161, tz: 'Asia/Taipei' },
  { name: '南投', aliases: ['南投縣', '南投市', '埔里', 'nantou'], lat: 23.961, lng: 120.9719, tz: 'Asia/Taipei' },
  { name: '雲林', aliases: ['雲林縣', '斗六', '虎尾', 'yunlin'], lat: 23.7092, lng: 120.4313, tz: 'Asia/Taipei' },
  { name: '嘉義', aliases: ['嘉義市', '嘉義縣', 'chiayi'], lat: 23.4801, lng: 120.4491, tz: 'Asia/Taipei' },
  { name: '台南', aliases: ['臺南', '台南市', '臺南市', '新營', 'tainan'], lat: 22.9997, lng: 120.227, tz: 'Asia/Taipei' },
  { name: '高雄', aliases: ['高雄市', '鳳山', '左營', 'kaohsiung'], lat: 22.6273, lng: 120.3014, tz: 'Asia/Taipei' },
  { name: '屏東', aliases: ['屏東縣', '屏東市', 'pingtung'], lat: 22.5519, lng: 120.5488, tz: 'Asia/Taipei' },
  { name: '宜蘭', aliases: ['宜蘭縣', '宜蘭市', '羅東', 'yilan'], lat: 24.757, lng: 121.753, tz: 'Asia/Taipei' },
  { name: '花蓮', aliases: ['花蓮縣', '花蓮市', 'hualien'], lat: 23.9872, lng: 121.6016, tz: 'Asia/Taipei' },
  { name: '台東', aliases: ['臺東', '台東縣', '臺東縣', '台東市', 'taitung'], lat: 22.7583, lng: 121.1444, tz: 'Asia/Taipei' },
  { name: '澎湖', aliases: ['澎湖縣', '馬公', 'penghu'], lat: 23.5712, lng: 119.5793, tz: 'Asia/Taipei' },
  { name: '金門', aliases: ['金門縣', 'kinmen'], lat: 24.4493, lng: 118.3767, tz: 'Asia/Taipei' },
  { name: '馬祖', aliases: ['連江', '連江縣', '南竿', 'matsu'], lat: 26.1505, lng: 119.9499, tz: 'Asia/Taipei' },
  { name: '台灣', aliases: ['臺灣', 'taiwan'], lat: 25.033, lng: 121.5654, tz: 'Asia/Taipei' },

  // 港澳・星馬・東亞・東南亞
  { name: '香港', aliases: ['hong kong', 'hk', '九龍', '新界'], lat: 22.3193, lng: 114.1694, tz: 'Asia/Hong_Kong' },
  { name: '澳門', aliases: ['macau', 'macao'], lat: 22.1987, lng: 113.5439, tz: 'Asia/Macau' },
  { name: '新加坡', aliases: ['singapore', 'sg'], lat: 1.3521, lng: 103.8198, tz: 'Asia/Singapore' },
  { name: '吉隆坡', aliases: ['馬來西亞', 'kuala lumpur', 'kl', 'malaysia', '檳城', '新山', 'penang'], lat: 3.139, lng: 101.6869, tz: 'Asia/Kuala_Lumpur' },
  { name: '東京', aliases: ['tokyo', '日本', '橫濱', '千葉', '埼玉'], lat: 35.6762, lng: 139.6503, tz: 'Asia/Tokyo' },
  { name: '大阪', aliases: ['osaka', '京都', '神戶', 'kyoto'], lat: 34.6937, lng: 135.5023, tz: 'Asia/Tokyo' },
  { name: '名古屋', aliases: ['nagoya'], lat: 35.1815, lng: 136.9066, tz: 'Asia/Tokyo' },
  { name: '札幌', aliases: ['北海道', 'sapporo'], lat: 43.0618, lng: 141.3545, tz: 'Asia/Tokyo' },
  { name: '福岡', aliases: ['fukuoka'], lat: 33.5902, lng: 130.4017, tz: 'Asia/Tokyo' },
  { name: '沖繩', aliases: ['那霸', 'okinawa'], lat: 26.2124, lng: 127.6809, tz: 'Asia/Tokyo' },
  { name: '首爾', aliases: ['漢城', '韓國', 'seoul', 'korea', '釜山', 'busan'], lat: 37.5665, lng: 126.978, tz: 'Asia/Seoul' },
  { name: '曼谷', aliases: ['泰國', 'bangkok', 'thailand'], lat: 13.7563, lng: 100.5018, tz: 'Asia/Bangkok' },
  { name: '胡志明市', aliases: ['越南', '河內', 'ho chi minh', 'hanoi', 'vietnam'], lat: 10.8231, lng: 106.6297, tz: 'Asia/Ho_Chi_Minh' },
  { name: '馬尼拉', aliases: ['菲律賓', 'manila', 'philippines'], lat: 14.5995, lng: 120.9842, tz: 'Asia/Manila' },
  { name: '雅加達', aliases: ['印尼', 'jakarta', 'indonesia'], lat: -6.2088, lng: 106.8456, tz: 'Asia/Jakarta' },
  { name: '上海', aliases: ['shanghai', '蘇州', '杭州', '南京'], lat: 31.2304, lng: 121.4737, tz: 'Asia/Shanghai' },
  { name: '北京', aliases: ['beijing', '天津', '河北'], lat: 39.9042, lng: 116.4074, tz: 'Asia/Shanghai' },
  { name: '廣州', aliases: ['深圳', '廈門', '福州', 'guangzhou', 'shenzhen', 'xiamen'], lat: 23.1291, lng: 113.2644, tz: 'Asia/Shanghai' },
  { name: '成都', aliases: ['重慶', 'chengdu', 'chongqing'], lat: 30.5728, lng: 104.0668, tz: 'Asia/Shanghai' },

  // 紐澳
  { name: '雪梨', aliases: ['悉尼', 'sydney', '澳洲', 'australia'], lat: -33.8688, lng: 151.2093, tz: 'Australia/Sydney' },
  { name: '墨爾本', aliases: ['melbourne'], lat: -37.8136, lng: 144.9631, tz: 'Australia/Melbourne' },
  { name: '布里斯本', aliases: ['brisbane'], lat: -27.4698, lng: 153.0251, tz: 'Australia/Brisbane' },
  { name: '奧克蘭', aliases: ['紐西蘭', 'auckland', 'new zealand'], lat: -36.8485, lng: 174.7633, tz: 'Pacific/Auckland' },

  // 北美
  { name: '紐約', aliases: ['new york', 'nyc', 'ny', '波士頓', 'boston', '華盛頓'], lat: 40.7128, lng: -74.006, tz: 'America/New_York' },
  { name: '洛杉磯', aliases: ['los angeles', 'la', '加州', '舊金山', 'san francisco', 'sf', '聖荷西', '西雅圖', 'seattle'], lat: 34.0522, lng: -118.2437, tz: 'America/Los_Angeles' },
  { name: '芝加哥', aliases: ['chicago', '休士頓', 'houston', '達拉斯'], lat: 41.8781, lng: -87.6298, tz: 'America/Chicago' },
  { name: '丹佛', aliases: ['denver'], lat: 39.7392, lng: -104.9903, tz: 'America/Denver' },
  { name: '溫哥華', aliases: ['vancouver'], lat: 49.2827, lng: -123.1207, tz: 'America/Vancouver' },
  { name: '多倫多', aliases: ['toronto', '加拿大', 'canada'], lat: 43.6532, lng: -79.3832, tz: 'America/Toronto' },
  { name: '檀香山', aliases: ['夏威夷', 'honolulu', 'hawaii'], lat: 21.3069, lng: -157.8583, tz: 'Pacific/Honolulu' },

  // 歐洲
  { name: '倫敦', aliases: ['英國', 'london', 'uk'], lat: 51.5074, lng: -0.1278, tz: 'Europe/London' },
  { name: '巴黎', aliases: ['法國', 'paris', 'france'], lat: 48.8566, lng: 2.3522, tz: 'Europe/Paris' },
  { name: '柏林', aliases: ['德國', '慕尼黑', '法蘭克福', 'berlin', 'munich', 'frankfurt', 'germany'], lat: 52.52, lng: 13.405, tz: 'Europe/Berlin' },
  { name: '阿姆斯特丹', aliases: ['荷蘭', 'amsterdam', 'netherlands'], lat: 52.3676, lng: 4.9041, tz: 'Europe/Amsterdam' },
  { name: '蘇黎世', aliases: ['瑞士', 'zurich', 'switzerland'], lat: 47.3769, lng: 8.5417, tz: 'Europe/Zurich' },
  { name: '維也納', aliases: ['奧地利', 'vienna', 'austria'], lat: 48.2082, lng: 16.3738, tz: 'Europe/Vienna' },
  { name: '羅馬', aliases: ['義大利', '米蘭', 'rome', 'milan', 'italy'], lat: 41.9028, lng: 12.4964, tz: 'Europe/Rome' },
  { name: '馬德里', aliases: ['西班牙', '巴塞隆納', 'madrid', 'barcelona', 'spain'], lat: 40.4168, lng: -3.7038, tz: 'Europe/Madrid' },
];

export const COMMON_IANA_TIMEZONES: ReadonlyArray<{ label: string; tz: string }> = [
  { label: '台北 / 台灣 (Asia/Taipei)', tz: 'Asia/Taipei' },
  { label: '香港 (Asia/Hong_Kong)', tz: 'Asia/Hong_Kong' },
  { label: '新加坡 (Asia/Singapore)', tz: 'Asia/Singapore' },
  { label: '馬來西亞 (Asia/Kuala_Lumpur)', tz: 'Asia/Kuala_Lumpur' },
  { label: '日本 (Asia/Tokyo)', tz: 'Asia/Tokyo' },
  { label: '韓國 (Asia/Seoul)', tz: 'Asia/Seoul' },
  { label: '中國標準 (Asia/Shanghai)', tz: 'Asia/Shanghai' },
  { label: '泰國 / 曼谷 (Asia/Bangkok)', tz: 'Asia/Bangkok' },
  { label: '雪梨 (Australia/Sydney)', tz: 'Australia/Sydney' },
  { label: '奧克蘭 (Pacific/Auckland)', tz: 'Pacific/Auckland' },
  { label: '美東 / 紐約 (America/New_York)', tz: 'America/New_York' },
  { label: '美西 / 洛杉磯 (America/Los_Angeles)', tz: 'America/Los_Angeles' },
  { label: '美中 / 芝加哥 (America/Chicago)', tz: 'America/Chicago' },
  { label: '溫哥華 (America/Vancouver)', tz: 'America/Vancouver' },
  { label: '多倫多 (America/Toronto)', tz: 'America/Toronto' },
  { label: '英國 / 倫敦 (Europe/London)', tz: 'Europe/London' },
  { label: '中歐 / 柏林巴黎 (Europe/Berlin)', tz: 'Europe/Berlin' },
  { label: 'UTC 標準時間 (UTC)', tz: 'UTC' },
];

/** 依自由輸入的出生城市名稱解析經緯度與 IANA 時區（未命中時預設台北，並標記 matched=false） */
export function resolveCityGeo(rawCity: string): {
  record: CityGeoRecord;
  matched: boolean;
} {
  const q = rawCity.trim().toLowerCase();
  if (!q) {
    return { record: CITY_GEO_DB[0], matched: false };
  }
  for (const item of CITY_GEO_DB) {
    if (item.name.toLowerCase() === q || item.aliases.some((a) => a.toLowerCase() === q)) {
      return { record: item, matched: true };
    }
  }
  for (const item of CITY_GEO_DB) {
    if (
      q.includes(item.name.toLowerCase()) ||
      item.aliases.some((a) => q.includes(a.toLowerCase()))
    ) {
      return { record: item, matched: true };
    }
  }
  return { record: CITY_GEO_DB[0], matched: false };
}

/**
 * 計算指定 IANA 時區於某歷史當地時間的真實 UTC 偏移（分鐘）與 UTC Date
 * 自動處理台灣 1945–1979 日光節約時間（DST）與各國歷史時區變動！
 */
export function resolveLocalDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  ianaTz: string
): {
  utcDate: Date;
  offsetMinutes: number;
  offsetLabel: string;
} {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '12:00').split(':').map(Number);
  const targetLocalAsUtcMs = Date.UTC(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);

  // 用兩次迭代收斂求出該歷史時刻的精確 IANA offset（支援夏令時間邊界）
  const getZoneWallMs = (utcMs: number): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: ianaTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(utcMs));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    return Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second);
  };

  let guessUtc = targetLocalAsUtcMs;
  for (let i = 0; i < 3; i++) {
    const wallMs = getZoneWallMs(guessUtc);
    const diff = targetLocalAsUtcMs - wallMs;
    if (diff === 0) break;
    guessUtc += diff;
  }

  const offsetMinutes = Math.round((targetLocalAsUtcMs - guessUtc) / 60000);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMinutes);
  const oh = Math.floor(absMin / 60);
  const om = absMin % 60;
  const offsetLabel = `UTC${sign}${oh}${om ? `:${String(om).padStart(2, '0')}` : ''}`;

  return {
    utcDate: new Date(guessUtc),
    offsetMinutes,
    offsetLabel,
  };
}
