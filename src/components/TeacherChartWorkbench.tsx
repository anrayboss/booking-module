import { useEffect, useMemo, useRef, useState } from 'react';
import { BookingRecord } from '../types/booking';
import {
  COMMON_IANA_TIMEZONES,
  resolveCityGeo,
  resolveLocalDateTimeToUtc,
} from '../data/cityTimezones';
import { computeEphemeris30Direct, Ephemeris30Result } from '../engine/ephemerisCore';
import {
  analyzeBodygraph,
  DerivedBodygraphProps,
  PLANET_ORDER_CORE,
} from '../engine/hdCalculator';
import { BodyGraph2DChart } from './BodyGraph2DChart';
import { BasicMandala2DChart } from './BasicMandala2DChart';
import { PlanetGlyphIcon } from './PlanetGlyph';
import { compositeMandalaToPngBlob, svgElementToPngBlob } from '../utils/svgToPng';
import { IS_SUPABASE_CONFIGURED, supabase } from '../services/supabaseClient';

type ChartTab = 'bodygraph' | 'mandala';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function formatVariablesString(derived: DerivedBodygraphProps): string {
  const byPos = Object.fromEntries(derived.variables.map((v) => [v.position, v]));
  const tl = byPos.tl;
  const bl = byPos.bl;
  const tr = byPos.tr;
  const br = byPos.br;
  if (!tl || !bl || !tr || !br) return '';
  const code = `P${tr.isLeft ? 'L' : 'R'}${br.isLeft ? 'L' : 'R'} D${tl.isLeft ? 'L' : 'R'}${bl.isLeft ? 'L' : 'R'}`;
  const vals = [tl, bl, tr, br].map((v) => `${v.label}${v.isLeft ? 'L' : 'R'} ${v.color}.${v.tone}.${v.base}`).join(' / ');
  return `${code}｜${vals}`;
}

export function TeacherChartWorkbench({ booking }: { booking: BookingRecord }) {
  const geoInit = useMemo(() => resolveCityGeo(booking.birthInfo.birthCity), [booking.birthInfo.birthCity]);
  const [ianaTz, setIanaTz] = useState<string>(geoInit.record.tz);
  const [tab, setTab] = useState<ChartTab>('bodygraph');
  const [showChiron, setShowChiron] = useState(false);
  const [showLilith, setShowLilith] = useState(false);
  const [loading, setLoading] = useState(true);
  const [calcErr, setCalcErr] = useState('');
  const [ephem, setEphem] = useState<Ephemeris30Result | null>(null);

  const noteStorageKey = `hd_teacher_note_${booking.id}`;
  const [notes, setNotes] = useState<string>(() => {
    try {
      return localStorage.getItem(noteStorageKey) || '';
    } catch {
      return '';
    }
  });
  const [savingNotion, setSavingNotion] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');

  const bodygraphSvgRef = useRef<SVGSVGElement | null>(null);
  const mandalaSvgRef = useRef<SVGSVGElement | null>(null);
  const mandalaCoreSvgRef = useRef<SVGSVGElement | null>(null);

  const utcInfo = useMemo(
    () => resolveLocalDateTimeToUtc(booking.birthInfo.birthDate, booking.birthInfo.birthTime || '12:00', ianaTz),
    [booking.birthInfo.birthDate, booking.birthInfo.birthTime, ianaTz]
  );

  useEffect(() => {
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

  // 凱龍開啟時計入人體圖定義與曼陀羅放射填色；莉莉絲不計入人體圖
  const derived = useMemo(() => {
    if (!ephem) return null;
    return analyzeBodygraph(ephem.design, ephem.personality, 1, {
      nodes: true,
      chiron: showChiron,
      lilith: false,
      angles: false,
    });
  }, [ephem, showChiron]);

  const handleNoteChange = (val: string) => {
    setNotes(val);
    try {
      localStorage.setItem(noteStorageKey, val);
    } catch {
      // 忽略瀏覽器儲存空間例外
    }
  };

  const handleSaveToNotion = async () => {
    if (!derived) return;
    if (!IS_SUPABASE_CONFIGURED || !supabase) {
      setSaveStatus('本機模擬模式無法呼叫雲端 Notion 存檔');
      return;
    }

    setSavingNotion(true);
    setSaveStatus('正在產生 2D 圖檔並同步至 Notion…');
    try {
      let bodygraphPng = '';
      let mandalaPng = '';

      if (bodygraphSvgRef.current) {
        const bgBlob = await svgElementToPngBlob(bodygraphSvgRef.current, { width: 800, bg: '#fffaf5' });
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

      const properties = {
        Type: derived.Type,
        Profile: derived.Profile,
        Authority: derived.Authority,
        Definition: derived.Definition,
        'Incarnation Cross': derived.CrossChinese || derived.CrossEnglish,
        Variables: formatVariablesString(derived),
        'Zen HD Mode': derived.Mode,
      };

      const { data, error } = await supabase.functions.invoke('save-chart-notion', {
        body: {
          bookingId: booking.id,
          properties,
          notes,
          bodygraphPng,
          mandalaPng,
        },
      });

      if (error) throw new Error(error.message || '呼叫存檔函式失敗');
      if (!data?.ok) throw new Error(data?.error || 'Notion 存檔失敗');

      setSaveStatus('✔ 已成功存檔至 Notion（屬性＋2D 圖檔＋筆記）');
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

      {!loading && ephem && derived && (
        <>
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
              <div className="wb-bodygraph-grid">
                {/* 左欄：無意識/設計 13 星體 ＋ 虛線凱龍／莉莉絲獨立開關 */}
                <div className="wb-planet-col wb-planet-col--design">
                  <div className="wb-planet-head">無意識/設計</div>
                  {PLANET_ORDER_CORE.map((k) => {
                    const a = ephem.design[k];
                    return (
                      <div key={`d-${k}`} className="wb-planet-row">
                        <span className="wb-planet-sym">
                          <PlanetGlyphIcon body={k} size={13} strokeWidth={1.35} />
                        </span>
                        <span className="wb-planet-val">
                          {a.gate}.{a.line}
                        </span>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    className={`wb-extra-planet-btn ${showChiron ? 'wb-extra-planet-btn--on' : ''}`}
                    onClick={() => setShowChiron((v) => !v)}
                    title="切換顯示凱龍（兩側連動並計入人體圖）"
                  >
                    <span className="wb-planet-sym">
                      <PlanetGlyphIcon body="Chiron" size={12} strokeWidth={1.35} />
                    </span>
                    <span className="wb-planet-val">
                      {showChiron ? `${ephem.design.Chiron.gate}.${ephem.design.Chiron.line}` : '凱龍'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`wb-extra-planet-btn ${showLilith ? 'wb-extra-planet-btn--on' : ''}`}
                    onClick={() => setShowLilith((v) => !v)}
                    title="切換顯示莉莉絲（兩側連動，僅顯示符號與爻線）"
                  >
                    <span className="wb-planet-sym">
                      <PlanetGlyphIcon body="Lilith" size={12} strokeWidth={1.35} />
                    </span>
                    <span className="wb-planet-val">
                      {showLilith ? `${ephem.design.Lilith.gate}.${ephem.design.Lilith.line}` : '莉莉絲'}
                    </span>
                  </button>
                </div>

                {/* 中央：2D 本命人體圖（含放大 1.5x 四箭頭＋CTB 數值） */}
                <div className="wb-bodygraph-center">
                  <BodyGraph2DChart derived={derived} showArrows showArrowValues svgRef={bodygraphSvgRef} />
                </div>

                {/* 右欄：意識/個性 13 星體 ＋ 虛線凱龍／莉莉絲獨立開關 */}
                <div className="wb-planet-col wb-planet-col--personality">
                  <div className="wb-planet-head">意識/個性</div>
                  {PLANET_ORDER_CORE.map((k) => {
                    const a = ephem.personality[k];
                    return (
                      <div key={`p-${k}`} className="wb-planet-row">
                        <span className="wb-planet-val">
                          {a.gate}.{a.line}
                        </span>
                        <span className="wb-planet-sym">
                          <PlanetGlyphIcon body={k} size={13} strokeWidth={1.35} />
                        </span>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    className={`wb-extra-planet-btn ${showChiron ? 'wb-extra-planet-btn--on' : ''}`}
                    onClick={() => setShowChiron((v) => !v)}
                    title="切換顯示凱龍（兩側連動並計入人體圖）"
                  >
                    <span className="wb-planet-val">
                      {showChiron ? `${ephem.personality.Chiron.gate}.${ephem.personality.Chiron.line}` : '凱龍'}
                    </span>
                    <span className="wb-planet-sym">
                      <PlanetGlyphIcon body="Chiron" size={12} strokeWidth={1.35} />
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`wb-extra-planet-btn ${showLilith ? 'wb-extra-planet-btn--on' : ''}`}
                    onClick={() => setShowLilith((v) => !v)}
                    title="切換顯示莉莉絲（兩側連動，僅顯示符號與爻線）"
                  >
                    <span className="wb-planet-val">
                      {showLilith ? `${ephem.personality.Lilith.gate}.${ephem.personality.Lilith.line}` : '莉莉絲'}
                    </span>
                    <span className="wb-planet-sym">
                      <PlanetGlyphIcon body="Lilith" size={12} strokeWidth={1.35} />
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className={tab === 'mandala' ? 'wb-pane--show' : 'wb-pane--hidden'}>
              <BasicMandala2DChart
                derived={derived}
                design={ephem.design}
                personality={ephem.personality}
                showChiron={showChiron}
                showLilith={showLilith}
                mandalaSvgRef={mandalaSvgRef}
                coreSvgRef={mandalaCoreSvgRef}
              />
              {/* 曼陀羅頁籤專屬虛線凱龍／莉莉絲開關（與本命圖同步連動） */}
              <div className="wb-mandala-toggles">
                <button
                  type="button"
                  className={`wb-extra-planet-btn wb-extra-planet-btn--pill ${showChiron ? 'wb-extra-planet-btn--on' : ''}`}
                  onClick={() => setShowChiron((v) => !v)}
                >
                  <PlanetGlyphIcon body="Chiron" size={12} strokeWidth={1.35} />
                  <span>凱龍{showChiron ? '（已開啟）' : ''}</span>
                </button>
                <button
                  type="button"
                  className={`wb-extra-planet-btn wb-extra-planet-btn--pill ${showLilith ? 'wb-extra-planet-btn--on' : ''}`}
                  onClick={() => setShowLilith((v) => !v)}
                >
                  <PlanetGlyphIcon body="Lilith" size={12} strokeWidth={1.35} />
                  <span>莉莉絲{showLilith ? '（已開啟）' : ''}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 英文原名人類設計屬性摘要（同步寫回 Notion HD 設計 List View） */}
          <ul className="confirm-summary__list wb-props-list">
            <li>
              <span>Type</span>
              <strong>{derived.Type}</strong>
            </li>
            <li>
              <span>Profile</span>
              <strong>{derived.Profile}</strong>
            </li>
            <li>
              <span>Authority</span>
              <strong>{derived.Authority}</strong>
            </li>
            <li>
              <span>Definition</span>
              <strong>{derived.Definition}</strong>
            </li>
            <li>
              <span>Incarnation Cross</span>
              <strong>{derived.CrossChinese || derived.CrossEnglish}</strong>
            </li>
            <li>
              <span>Variables</span>
              <strong>{formatVariablesString(derived)}</strong>
            </li>
            <li>
              <span>Zen HD Mode</span>
              <strong>{derived.Mode}</strong>
            </li>
          </ul>

          {/* 老師現場解讀筆記（供復盤用）與「Notion 存檔」按鈕 */}
          <label className="field" style={{ marginTop: 14 }}>
            <span>老師現場解讀筆記（存回 Notion 供復盤）</span>
            <textarea
              rows={4}
              placeholder="記錄本次解讀重點、客戶卡點與觀察…"
              value={notes}
              onChange={(e) => handleNoteChange(e.target.value)}
            />
          </label>

          {saveStatus && (
            <div className={saveStatus.startsWith('✘') ? 'alert-error' : 'notice'} style={{ marginTop: 10 }}>
              {saveStatus}
            </div>
          )}

          <button
            type="button"
            className="btn btn--primary btn--lg"
            disabled={savingNotion}
            onClick={handleSaveToNotion}
            style={{ marginTop: 12 }}
          >
            {savingNotion ? '存檔中…' : 'Notion 存檔'}
          </button>
        </>
      )}
    </div>
  );
}
