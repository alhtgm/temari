import { LIFE_ENMO_THRESHOLD_MG, TIME_ZONE, type Epoch } from "@/lib/activity";

/**
 * グラフはアプリと同じ考え方で、外部のライブラリを使わず SVG で描く。
 * 「家のこと」は色だけでなく斜線の模様でも区別する（色の見分けにくい人のため）。
 */

/** 積み上げ棒の1本。 */
export type Bar = {
  label: string;
  sub?: string;
  walk: number;
  life: number;
  /** 目標をたっせいした日なら true（棒の上に ★）。 */
  achieved?: boolean;
};

const CHART_HEIGHT = 180;

/** 歩いた（藍の塗り）と家のこと（若竹の斜線）を積み上げた棒グラフ。 */
export function StackedBarChart({ bars, goal }: { bars: Bar[]; goal?: number }) {
  const max = Math.max(1, goal ?? 0, ...bars.map((b) => b.walk + b.life));
  const width = 100 / bars.length;
  const goalY = goal ? CHART_HEIGHT - (goal / max) * CHART_HEIGHT : null;
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 100 ${CHART_HEIGHT + 24}`} preserveAspectRatio="none" className="h-56 w-full" role="img"
        aria-label={bars.map((b) => `${b.label} 歩行${b.walk}pt 生活活動${b.life}pt`).join("、")}>
        <defs>
          <pattern id="hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="3" height="3" className="fill-green-soft" />
            <line x1="0" y1="0" x2="0" y2="3" className="stroke-green" strokeWidth="1.4" />
          </pattern>
        </defs>
        {bars.map((bar, i) => {
          const x = i * width + width * 0.18;
          const w = width * 0.64;
          const walkH = (bar.walk / max) * CHART_HEIGHT;
          const lifeH = (bar.life / max) * CHART_HEIGHT;
          return (
            <g key={bar.label}>
              <rect x={x} y={CHART_HEIGHT - walkH} width={w} height={walkH} className="fill-primary" rx="0.8" />
              <rect x={x} y={CHART_HEIGHT - walkH - lifeH} width={w} height={lifeH} fill="url(#hatch)" rx="0.8" />
            </g>
          );
        })}
        {goalY !== null && (
          <line x1="0" x2="100" y1={goalY} y2={goalY} className="stroke-vermilion" strokeWidth="0.6"
            strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />
        )}
        <line x1="0" x2="100" y1={CHART_HEIGHT} y2={CHART_HEIGHT} className="stroke-muted" strokeWidth="0.4" />
      </svg>
      {/* 文字は SVG の外に出す（SVG を横に伸ばしても文字がつぶれないように）。 */}
      <div className="-mt-6 grid text-center text-xs" style={{ gridTemplateColumns: `repeat(${bars.length}, 1fr)` }}>
        {bars.map((bar) => (
          <div key={bar.label}>
            <div className="font-bold">
              {bar.achieved && <span className="text-vermilion">★ </span>}
              {bar.label}
            </div>
            <div className="text-muted">{bar.walk + bar.life}pt</div>
            {bar.sub && <div className="text-muted">{bar.sub}</div>}
          </div>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
        <Legend swatch={<rect width="14" height="14" className="fill-primary" rx="3" />} text="歩行" />
        <Legend
          swatch={
            <>
              <defs>
                <pattern id="hatch-legend" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="4" height="4" className="fill-green-soft" />
                  <line x1="0" y1="0" x2="0" y2="4" className="stroke-green" strokeWidth="1.6" />
                </pattern>
              </defs>
              <rect width="14" height="14" fill="url(#hatch-legend)" rx="3" />
            </>
          }
          text="生活活動（斜線）"
        />
        {goal && (
          <Legend
            swatch={<line x1="0" x2="14" y1="7" y2="7" className="stroke-vermilion" strokeWidth="2" strokeDasharray="3 2" />}
            text={`目標 ${goal}pt`}
          />
        )}
      </figcaption>
    </figure>
  );
}

/** 割合の棒の1本。value が null の日は「記録なし」として棒を描かない。 */
export type RateBar = { label: string; sub?: string; value: number | null; title: string };

/**
 * 割合（0〜100%）の棒グラフ。日ごとの目標達成率に使う。
 * 50% と 100% に補助線を引く。棒の数が多いときは、文字を間引いて重ならないようにする。
 */
export function RateBarChart({ bars }: { bars: RateBar[] }) {
  const H = 160;
  const width = 100 / bars.length;
  // 28 本を超えると文字が重なるので、7 本ごと（週ごと）に1つだけ出す。
  const labelEvery = bars.length > 31 ? 7 : 1;
  return (
    <figure className="w-full">
      <div className="relative">
        <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="h-44 w-full" role="img"
          aria-label={bars.map((b) => b.title).join("、")}>
          {[0.5, 1].map((v) => (
            <line key={v} x1="0" x2="100" y1={H - v * H} y2={H - v * H} className="stroke-border" strokeWidth="1"
              strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          ))}
          {bars.map((bar, i) => {
            if (bar.value === null) return null;
            const h = Math.max(bar.value * H, bar.value > 0 ? 1 : 0);
            return (
              <rect key={i} x={i * width + width * 0.15} y={H - h} width={width * 0.7} height={h}
                className="fill-primary" rx="0.5">
                <title>{bar.title}</title>
              </rect>
            );
          })}
          <line x1="0" x2="100" y1={H} y2={H} className="stroke-muted" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="absolute -top-2 right-0 text-[10px] text-muted">100%</span>
        <span className="absolute right-0 text-[10px] text-muted" style={{ top: `calc(50% - 8px)` }}>50%</span>
      </div>
      <div className="mt-1 grid text-center text-[11px] leading-tight" style={{ gridTemplateColumns: `repeat(${bars.length}, 1fr)` }}>
        {bars.map((bar, i) => (
          <div key={i} className="overflow-hidden">
            {i % labelEvery === 0 && (
              <>
                <div className="font-bold">{bar.label}</div>
                {bar.sub && <div className="text-muted">{bar.sub}</div>}
                {labelEvery === 1 && (
                  <div className="text-muted">{bar.value === null ? "—" : `${Math.round(bar.value * 100)}`}</div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <figcaption className="mt-2 text-xs text-muted">
        数字は達成率（%）。「—」はその日に記録のあった人がいない日（棒なし）。棒にカーソルを合わせると人数を表示します。
      </figcaption>
    </figure>
  );
}

function Legend({ swatch, text }: { swatch: React.ReactNode; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="14" height="14" aria-hidden>
        {swatch}
      </svg>
      {text}
    </span>
  );
}

/**
 * 10 秒ごとの揺れ（ENMO）のグラフ。横は 0〜24 時、縦は揺れの強さ（mg）。
 *
 * 歩いた区切りは藍、家のことの区切りは若竹、どちらでもない区切りは灰色の点。
 * 「家のこと」のしきい値に朱色の線を引く。しきい値をいくつにするか決めるのに使う。
 */
export function EnmoChart({ epochs }: { epochs: Epoch[] }) {
  if (epochs.length === 0) {
    return <p className="py-10 text-center text-sm text-muted">この日の 10 秒ごとの記録はありません（未受信、または 30 日経過で削除済み）</p>;
  }
  const W = 960;
  const H = 220;
  // 揺れの大きな値に引っぱられて小さな値が見えなくならないよう、上限を決めてそれ以上は上の端に描く。
  const yMax = Math.max(LIFE_ENMO_THRESHOLD_MG * 4, Math.min(400, Math.max(...epochs.map((e) => e.enmo_mg))));
  const hourOf = (iso: string) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).formatToParts(new Date(iso));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    return get("hour") + get("minute") / 60 + get("second") / 3600;
  };
  const y = (v: number) => H - (Math.min(v, yMax) / yMax) * H;
  const thresholdY = y(LIFE_ENMO_THRESHOLD_MG);
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full" role="img"
        aria-label={`10秒ごとの揺れのグラフ。${epochs.length}件。しきい値 ${LIFE_ENMO_THRESHOLD_MG}mg`}>
        {[0, 6, 12, 18, 24].map((h) => (
          <g key={h}>
            <line x1={(h / 24) * W} x2={(h / 24) * W} y1="0" y2={H} className="stroke-border" strokeWidth="1" />
            <text x={(h / 24) * W} y={H + 16} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}
              className="fill-muted text-[12px]">
              {h}時
            </text>
          </g>
        ))}
        {epochs.map((e) => (
          <circle key={e.recorded_at} cx={(hourOf(e.recorded_at) / 24) * W} cy={y(e.enmo_mg)} r="1.8"
            className={e.walking ? "fill-primary" : e.life_seconds > 0 ? "fill-green" : "fill-muted"}
            opacity={e.walking || e.life_seconds > 0 ? 0.9 : 0.4} />
        ))}
        <line x1="0" x2={W} y1={thresholdY} y2={thresholdY} className="stroke-vermilion" strokeWidth="1.5" strokeDasharray="6 4" />
        <text x={W - 4} y={thresholdY - 4} textAnchor="end" className="fill-vermilion text-[12px] font-bold">
          しきい値 {LIFE_ENMO_THRESHOLD_MG}mg
        </text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <span>● <span className="text-primary">藍</span> = 歩行</span>
        <span>● <span className="text-green">緑</span> = 生活活動</span>
        <span>● 灰 = 静止</span>
        <span>縦軸上端 = {Math.round(yMax)}mg 以上</span>
      </figcaption>
    </figure>
  );
}

/**
 * 揺れの強さの分布（歩いていない 10 秒の区切りが、どの強さに何件あったか）。
 *
 * 静かにしている区切り（0〜数 mg）がとても多く、そのまま描くと他が見えなくなるので、
 * 縦の上限を「5mg 以上の箱のうち最も多い数」に合わせ、はみ出した箱は上の端で切って件数を書く。
 * しきい値より右（家のことになる側）は若竹の斜線、左は灰色。今のしきい値は朱の点線、試算の値は藍の実線。
 */
export function EnmoHistogram({ bins, current, simulated }: { bins: { bin: number; epochs: number }[]; current: number; simulated: number }) {
  const total = bins.reduce((s, b) => s + b.epochs, 0);
  if (total === 0) {
    return <p className="py-10 text-center text-sm text-muted">この期間の 10 秒ごとの記録はありません</p>;
  }
  const W = 960;
  const H = 200;
  const BINS = 201; // 0〜200mg（200 は 200mg 以上）
  const counts = Array.from({ length: BINS }, (_, i) => bins.find((b) => b.bin === i)?.epochs ?? 0);
  const yMax = Math.max(1, ...counts.slice(5)) * 1.1;
  const bw = W / BINS;
  const x = (mg: number) => (mg / BINS) * W;
  const clipped = counts.map((c, i) => ({ c, i })).filter(({ c }) => c > yMax);
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="h-60 w-full" role="img"
        aria-label={`揺れの強さの分布。全 ${total} 件。今のしきい値 ${current}mg、試算のしきい値 ${simulated}mg`}>
        <defs>
          <pattern id="hatch-hist" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" className="fill-green-soft" />
            <line x1="0" y1="0" x2="0" y2="4" className="stroke-green" strokeWidth="1.6" />
          </pattern>
        </defs>
        {counts.map((c, i) => {
          if (c === 0) return null;
          const h = Math.min(H, (c / yMax) * H);
          return (
            <rect key={i} x={i * bw} y={H - h} width={Math.max(bw - 0.5, 0.5)} height={h}
              fill={i >= simulated ? "url(#hatch-hist)" : undefined} className={i >= simulated ? "" : "fill-muted/40"}>
              <title>{i === 200 ? "200mg 以上" : `${i}〜${i + 1}mg`}: {c.toLocaleString()}件</title>
            </rect>
          );
        })}
        {clipped.slice(0, 3).map(({ c, i }) => (
          <text key={`clip-${i}`} x={i * bw + bw + 2} y={10 + (i % 3) * 11} className="fill-muted text-[10px]">
            ↑{i}mg: {c.toLocaleString()}件
          </text>
        ))}
        <line x1={x(current)} x2={x(current)} y1="0" y2={H} className="stroke-vermilion" strokeWidth="2" strokeDasharray="5 4" />
        {simulated !== current && (
          <line x1={x(simulated)} x2={x(simulated)} y1="0" y2={H} className="stroke-primary" strokeWidth="2" />
        )}
        <line x1="0" x2={W} y1={H} y2={H} className="stroke-muted" strokeWidth="1" />
        {[0, 25, 50, 75, 100, 125, 150, 175, 200].map((mg) => (
          <text key={mg} x={x(mg) + (mg === 0 ? 0 : -6)} y={H + 16} className="fill-muted text-[11px]">
            {mg === 200 ? "200+" : mg}
          </text>
        ))}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <span>横: 揺れの強さ（mg）・縦: 区切りの数（全 {total.toLocaleString()} 件）</span>
        <Legend swatch={<rect width="14" height="14" fill="url(#hatch-hist)" rx="3" />} text="家のことになる側（斜線）" />
        <Legend swatch={<line x1="0" x2="14" y1="7" y2="7" className="stroke-vermilion" strokeWidth="2" strokeDasharray="3 2" />} text={`今のしきい値 ${current}mg（点線）`} />
        {simulated !== current && (
          <Legend swatch={<line x1="0" x2="14" y1="7" y2="7" className="stroke-primary" strokeWidth="2" />} text={`試算のしきい値 ${simulated}mg（実線）`} />
        )}
      </figcaption>
    </figure>
  );
}
