import rawDict from './dictionary.json';

const DICT = rawDict as Record<string, string>;

function stripLeadingBracketTitle(text: string): string {
  // 元宇宙字典首行多為「【...】\n」，資訊卡已有獨立襯線標題，移除重複首行更俐落
  return text.replace(/^【[^】]+】[^\n]*\n+/, '').trim();
}

function extractBracketTitle(text: string): string {
  const m = text.match(/^【([^】]+)】/);
  return m ? m[1].trim() : '';
}

function lookupTypeKey(raw: string): string | null {
  const low = raw.toLowerCase();
  if (low.includes('manifesting generator') || raw.includes('顯化創造') || raw.includes('顯示生產')) {
    return 'Value_Type_顯化創造者';
  }
  if (low.includes('generator') || raw.includes('建造') || raw.includes('生產')) {
    return 'Value_Type_建造者';
  }
  if (low.includes('manifestor') || raw.includes('顯化') || raw.includes('顯示')) {
    return 'Value_Type_顯化者';
  }
  if (low.includes('projector') || raw.includes('引導') || raw.includes('投射')) {
    return 'Value_Type_引導者';
  }
  if (low.includes('reflector') || raw.includes('沉浸') || raw.includes('反映')) {
    return 'Value_Type_沉浸者';
  }
  return null;
}

function lookupAuthorityKey(raw: string): string | null {
  const low = raw.toLowerCase();
  if (low.includes('emotional') || raw.includes('情緒')) return 'Value_Authority_情緒智慧';
  if (low.includes('sacral') || raw.includes('薦骨')) return 'Value_Authority_薦骨智慧';
  if (low.includes('splenic') || raw.includes('脾') || raw.includes('直覺')) return 'Value_Authority_脾臟智慧';
  if (low.includes('ego') || low.includes('heart') || raw.includes('心臟') || raw.includes('意志力')) {
    return 'Value_Authority_心臟智慧';
  }
  if (low.includes('self') || raw.includes('自我')) return 'Value_Authority_自我定位智慧';
  if (low.includes('lunar') || raw.includes('月亮')) return 'Value_Authority_月亮智慧';
  if (low.includes('mental') || low.includes('environment') || low.includes('none') || raw.includes('環境') || raw.includes('無內在')) {
    return 'Value_Authority_環境智慧';
  }
  return null;
}

function lookupProfileKey(raw: string): string | null {
  const m = raw.match(/(\d)\s*\/\s*(\d)/);
  if (!m) return null;
  const key = `Value_Profile_${m[1]} / ${m[2]}`;
  return DICT[key] ? key : null;
}

function lookupDefinitionKey(raw: string): string | null {
  const low = raw.toLowerCase();
  if (low.includes('quadruple') || raw.includes('四')) return 'Value_Definition_四個區塊';
  if (low.includes('triple') || raw.includes('三')) return 'Value_Definition_三個區塊';
  if (low.includes('single') || raw.includes('一') || raw.includes('單一')) return 'Value_Definition_一個區塊';
  if (low.includes('split') || raw.includes('兩') || raw.includes('二')) return 'Value_Definition_兩個區塊';
  if (low.includes('no') || raw.includes('沒有') || raw.includes('無')) return 'Value_Definition_沒有固定區塊';
  return null;
}

function lookupModeKey(raw: string): string | null {
  const low = raw.toLowerCase();
  if (low.includes('to do') || raw.includes('執行')) return 'Value_Mode_執行';
  if (low.includes('to be') || low.includes('wait') || raw.includes('臨在') || raw.includes('等候')) {
    return 'Value_Mode_臨在';
  }
  return null;
}

function lookupCrossKey(raw: string): string | null {
  const direct = `Value_Cross_${raw.trim()}`;
  if (DICT[direct]) return direct;

  // 透過 4 個閘門編號比對，例：(1/2 | 7/13)
  const gm = raw.match(/(\d+)\s*\/\s*(\d+)\s*\|\s*(\d+)\s*\/\s*(\d+)/);
  if (gm) {
    const gateSig = `(${gm[1]}/${gm[2]} | ${gm[3]}/${gm[4]})`;
    const found = Object.keys(DICT).find((k) => k.startsWith('Value_Cross_') && k.includes(gateSig));
    if (found) return found;
  }

  // 名稱模糊比對
  const stripped = raw.replace(/[（(][^）)]*[）)]/g, '').trim();
  if (stripped) {
    const found = Object.keys(DICT).find((k) => k.startsWith('Value_Cross_') && k.includes(stripped));
    if (found) return found;
  }
  return null;
}

export interface DictionaryFallbackEntry {
  title: string;
  tagline: string;
  content: string;
}

export function lookupHdLabelDictionary(category: string): DictionaryFallbackEntry | null {
  if (category === 'Zen HD Mode') {
    const zen = DICT['Label_ZenHD'] ? stripLeadingBracketTitle(DICT['Label_ZenHD']) : '';
    const mode = DICT['Label_Mode'] ? stripLeadingBracketTitle(DICT['Label_Mode']) : '';
    const merged = [zen, mode].filter(Boolean).join('\n\n────────\n\n');
    if (!merged) return null;
    // 移除 HTML a 標籤改純文字網址保持乾淨
    const clean = merged.replace(/<a[^>]*href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a>/gi, '$2（$1）');
    return { title: 'Zen Human Design · Mode 模式', tagline: '', content: clean };
  }

  const labelKeyMap: Record<string, string> = {
    Type: 'Label_Type',
    Profile: 'Label_Profile',
    Authority: 'Label_Authority',
    Definition: 'Label_Definition',
    'Incarnation Cross': 'Label_Cross',
  };
  const key = labelKeyMap[category];
  if (!key || !DICT[key]) return null;
  const full = DICT[key];
  const title = extractBracketTitle(full) || category;
  const content = stripLeadingBracketTitle(full).replace(
    /<a[^>]*href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a>/gi,
    '$2（$1）'
  );
  return { title, tagline: '', content };
}

/**
 * 查詢元宇宙字典檔內已撰寫的人類設計解說
 */
export function lookupHdDictionary(category: string, rawValue: string): DictionaryFallbackEntry | null {
  let key: string | null = null;
  if (category === 'Type') key = lookupTypeKey(rawValue);
  else if (category === 'Authority') key = lookupAuthorityKey(rawValue);
  else if (category === 'Profile') key = lookupProfileKey(rawValue);
  else if (category === 'Definition') key = lookupDefinitionKey(rawValue);
  else if (category === 'Zen HD Mode') key = lookupModeKey(rawValue);
  else if (category === 'Incarnation Cross') key = lookupCrossKey(rawValue);

  if (!key || !DICT[key]) return null;

  const fullText = DICT[key];
  const bracketTitle = extractBracketTitle(fullText);
  const content = stripLeadingBracketTitle(fullText);

  let tagline = '';
  if (category === 'Profile' && bracketTitle) {
    tagline = bracketTitle.replace(/^\d\s*\/\s*\d\s*/, '').trim();
  }

  return {
    title: bracketTitle || rawValue,
    tagline,
    content,
  };
}
