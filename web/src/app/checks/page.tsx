import Link from "next/link";
import { EnmoHistogram } from "@/components/charts";
import { Header, NotStaff } from "@/components/header";
import {
  LIFE_ENMO_THRESHOLD_MG,
  LIFE_SECONDS_PER_POINT,
  STALE_MINUTES,
  addDays,
  ago,
  formatDateTime,
  todayInTimeZone,
  weekdayLabel,
} from "@/lib/activity";
import {
  CHECK_PERIODS,
  DEFAULT_CHECK_PERIOD,
  EXPECTED_EPOCHS_PER_DAY,
  LOW_COVERAGE_RATIO,
  SIMULATION_THRESHOLDS,
  THRESHOLD_MAX,
  THRESHOLD_MIN,
  checkDevices,
  coverageOf,
  simulateThresholds,
  type CheckPeriod,
} from "@/lib/checks";
import { fetchBlocks, fetchEnmoHistogram, fetchEpochDailyCounts, fetchUsers, requireStaff } from "@/lib/data";
import { dateRange } from "@/lib/stats";

export const dynamic = "force-dynamic";

/** "12/8" の形。 */
const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;

/**
 * 記録の点検: 記録や送信が止まっている端末、データの欠けた日、10 秒ごとの記録の届き方を確かめ、
 * 家のことのしきい値を変えたらどうなるかを試算する。
 *
 * ?days=7|14|30 期間、?user=<利用者ID> 分布と試算の対象（省くと全員）、?threshold=<mg> 試算のしきい値。
 */
export default async function ChecksPage({ searchParams }: PageProps<"/checks">) {
  const query = await searchParams;
  const { supabase, isStaff, staffName } = await requireStaff();
  if (!isStaff) return <NotStaff />;

  const requestedDays = Number(query.days);
  const period: CheckPeriod = (CHECK_PERIODS as readonly number[]).includes(requestedDays)
    ? (requestedDays as CheckPeriod)
    : DEFAULT_CHECK_PERIOD;
  const requestedThreshold = Math.round(Number(query.threshold));
  const threshold =
    requestedThreshold >= THRESHOLD_MIN && requestedThreshold <= THRESHOLD_MAX ? requestedThreshold : LIFE_ENMO_THRESHOLD_MG;
  const today = todayInTimeZone();
  const from = addDays(today, -(period - 1));
  const dates = dateRange(from, period);

  const users = await fetchUsers(supabase);
  const selectedUser = typeof query.user === "string" ? users.find((u) => u.id === query.user) : undefined;
  const [blocks, epochCounts, bins] = await Promise.all([
    fetchBlocks(supabase, from, today),
    fetchEpochDailyCounts(supabase, from, today),
    fetchEnmoHistogram(supabase, from, today, selectedUser?.id),
  ]);

  const devices = checkDevices(users, dates, blocks, epochCounts);
  const problemCount = devices.filter((d) => d.issues > 0).length;
  // 試算の「1人1日あたり」の分母: 10 秒ごとの記録が届いた（利用者・日）の数。
  const histogramUserDays = epochCounts.filter((c) => !selectedUser || c.user_id === selectedUser.id).length;
  const simulations = simulateThresholds(bins, [...SIMULATION_THRESHOLDS, threshold], histogramUserDays);
  const countsByKey = new Map(epochCounts.map((c) => [`${c.user_id}|${c.date}`, c]));

  const link = (params: Record<string, string | number | undefined>) => {
    const merged = { days: period, user: selectedUser?.id, threshold: threshold === LIFE_ENMO_THRESHOLD_MG ? undefined : threshold, ...params };
    const search = Object.entries(merged)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join("&");
    return `/checks${search ? `?${search}` : ""}`;
  };

  return (
    <>
      <Header staffName={staffName} current="checks" />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">記録の点検</h1>
            <p className="text-sm text-muted">
              {from}（{weekdayLabel(from)}）〜 {today}（{weekdayLabel(today)}）の {period} 日間・
              {formatDateTime(new Date().toISOString())} 時点
            </p>
          </div>
          <nav aria-label="期間" className="flex gap-1 rounded-xl border border-border bg-surface p-1 text-sm">
            {CHECK_PERIODS.map((days) => {
              const active = days === period;
              return (
                <Link key={days} href={link({ days })} aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 ${active ? "bg-primary font-bold text-white" : "hover:bg-primary-soft"}`}>
                  {active && "✓ "}
                  {days}日
                </Link>
              );
            })}
          </nav>
        </div>

        {/* ── 1. 端末の状態 ── */}
        <Card
          title="端末の状態"
          note={`気になる点のある端末: ${problemCount} / ${users.length} 台。気になる点の多い順に並べています。`}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <Th>利用者</Th>
                  <Th>記録</Th>
                  <Th>送信</Th>
                  <Th align="right">記録のあった日</Th>
                  <Th>記録の無い日</Th>
                  <Th align="right">10秒記録の届き</Th>
                  <Th>届きが少ない日</Th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.user.id} className={`border-t border-border ${d.issues > 0 ? "bg-vermilion-soft/30" : ""}`}>
                    <Td>
                      <Link href={`/users/${d.user.id}`} className="font-bold text-primary hover:underline">
                        {d.user.nickname || "（呼び名なし）"}
                      </Link>
                      <span className="block text-xs text-muted">
                        {d.issues > 0 ? `⚠ 気になる点 ${d.issues}件` : "✓ 問題なし"}
                      </span>
                    </Td>
                    <Td>
                      <Status bad={d.stale} badText="⚠ 停止の可能性" goodText="● 記録中" />
                      <span className="block text-xs text-muted">最終 {formatDateTime(d.user.last_recorded_at)}（{ago(d.user.last_recorded_at)}）</span>
                    </Td>
                    <Td>
                      <Status bad={d.syncLate} badText="⚠ 受信が途切れ" goodText="● 受信中" />
                      <span className="block text-xs text-muted">最終 {formatDateTime(d.user.last_synced_at)}（{ago(d.user.last_synced_at)}）</span>
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {d.recordedDays} / {d.recordedDays + d.missingDates.length}日
                    </Td>
                    <Td className="max-w-64 whitespace-normal text-xs">
                      {d.missingDates.length === 0 ? (
                        <span className="text-muted">なし</span>
                      ) : (
                        <DateList dates={d.missingDates} />
                      )}
                    </Td>
                    <Td align="right" className="tabular-nums">
                      {d.averageCoverage === null ? <span className="text-muted">—</span> : `${Math.round(d.averageCoverage * 100)}%`}
                    </Td>
                    <Td className="max-w-64 whitespace-normal text-xs">
                      {d.lowCoverageDates.length === 0 ? (
                        <span className="text-muted">なし</span>
                      ) : (
                        <DateList dates={d.lowCoverageDates} />
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-muted">
            <li>記録の「停止の可能性」: 記録サービスが止まっている、または最後の記録から {STALE_MINUTES} 分以上。</li>
            <li>送信の「受信が途切れ」: 最後に受け取ってから {STALE_MINUTES} 分以上（端末は約 15 分ごとに送信）。電源・電波・電池の節約の設定を確認してください。</li>
            <li>記録の無い日: 登録した日より前は数えません。来所しない日も含まれます。</li>
            <li>
              10秒記録の届き: 5〜24 時に届くはずの {EXPECTED_EPOCHS_PER_DAY.toLocaleString()} 件のうち届いた割合の平均。
              {Math.round(LOW_COVERAGE_RATIO * 100)}% 未満の日を「届きが少ない日」とします（今日は途中なので除く）。
            </li>
          </ul>
        </Card>

        {/* ── 2. 日ごとの届き方 ── */}
        <Card title="日ごとの 10 秒記録の届き方" note="数字は届いた割合（%）。「—」は 10 秒ごとの記録が 1 件も届いていない日。">
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead className="text-muted">
                <tr>
                  <th scope="col" className="sticky left-0 bg-surface px-2 py-1 text-left font-medium">利用者</th>
                  {dates.map((date) => (
                    <th key={date} scope="col" className="px-1 py-1 text-center font-medium">
                      {shortDate(date)}
                      <span className="block">{weekdayLabel(date)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-border">
                    <th scope="row" className="sticky left-0 whitespace-nowrap bg-surface px-2 py-1 text-left font-bold">
                      {u.nickname || "（呼び名なし）"}
                    </th>
                    {dates.map((date) => {
                      const c = countsByKey.get(`${u.id}|${date}`);
                      const ratio = c ? coverageOf(c.epochs) : null;
                      return (
                        <td key={date}
                          title={c ? `${c.epochs.toLocaleString()}件（歩行 ${c.walking}・家のこと ${c.life}）` : "記録なし"}
                          className="px-1 py-1 text-center"
                          // 色の濃さに加えて数字も書く（色だけに頼らない）。
                          style={ratio !== null ? { backgroundColor: `color-mix(in srgb, var(--primary) ${Math.round(ratio * 45)}%, transparent)` } : undefined}>
                          {ratio === null ? <span className="text-muted">—</span> : `${Math.round(ratio * 100)}`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── 3. 揺れの分布としきい値の試算 ── */}
        <Card
          title="揺れの強さの分布と、家のことのしきい値の試算"
          note={`歩いていない 10 秒の区切り（5〜24 時）が対象。対象: ${selectedUser ? selectedUser.nickname || "（呼び名なし）" : "全員"}。`}
        >
          <form action="/checks" method="get" className="mb-4 flex flex-wrap items-end gap-3 text-sm">
            <input type="hidden" name="days" value={period} />
            <label>
              対象
              <select name="user" defaultValue={selectedUser?.id ?? ""} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2">
                <option value="">全員</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.nickname || "（呼び名なし）"}</option>
                ))}
              </select>
            </label>
            <label>
              試算するしきい値（mg）
              <input type="number" name="threshold" min={THRESHOLD_MIN} max={THRESHOLD_MAX} step={1} defaultValue={threshold}
                className="mt-1 block w-32 rounded-lg border border-border bg-background px-3 py-2" />
            </label>
            <button type="submit" className="rounded-xl bg-primary px-4 py-2 font-bold text-white hover:opacity-90">試算する</button>
            <span className="text-xs text-muted">今のしきい値は {LIFE_ENMO_THRESHOLD_MG}mg（仮）</span>
          </form>

          <EnmoHistogram bins={bins} current={LIFE_ENMO_THRESHOLD_MG} simulated={threshold} />

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <Th align="right">しきい値</Th>
                  <Th align="right">家のことの区切り</Th>
                  <Th align="right">時間にすると</Th>
                  <Th align="right">生活活動pt 合計</Th>
                  <Th align="right">1人1日あたり</Th>
                  <Th align="right">今の値との比</Th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {simulations.map((s) => {
                  const selected = s.threshold === threshold;
                  return (
                    <tr key={s.threshold}
                      className={`border-t border-border ${selected ? "bg-primary-soft font-bold" : ""}`}>
                      <Td align="right">
                        {s.threshold}mg
                        {s.isCurrent && <span className="ml-1 text-xs text-vermilion">（今の値）</span>}
                        {selected && !s.isCurrent && <span className="ml-1 text-xs text-primary">（試算）</span>}
                      </Td>
                      <Td align="right">{s.lifeEpochs.toLocaleString()}件</Td>
                      <Td align="right">{formatMinutes((s.lifeEpochs * 10) / 60)}</Td>
                      <Td align="right">{Math.round(s.lifePoints).toLocaleString()}pt</Td>
                      <Td align="right">{s.perDay.toFixed(1)}pt</Td>
                      <Td align="right">{s.ratioToCurrent === null ? "—" : `${Math.round(s.ratioToCurrent * 100)}%`}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted">
            アプリと同じく「歩いていない区切りで、揺れ ≧ しきい値 なら家のこと（10 秒）」として数え、{LIFE_SECONDS_PER_POINT} 秒 = 1pt で換算。
            実際の pt は時間帯ごとに端数を切り捨てるため、合計は実際より少し多めに出ることがあります。
            1人1日あたりの分母は 10 秒ごとの記録が届いた（人・日）の数（{histogramUserDays}）。
            しきい値を本当に変えるには、アプリの SensingConfig と Web の activity.ts の両方を変えます。
          </p>
        </Card>
      </main>
    </>
  );
}

/** 分を「1時間23分」の形にする。 */
function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m}分`;
  return `${Math.floor(m / 60)}時間${m % 60}分`;
}

/** 日付の一覧。多いときは最初の 8 件と残りの件数。 */
function DateList({ dates }: { dates: string[] }) {
  const shown = dates.slice(0, 8);
  return (
    <span>
      {shown.map((d) => `${shortDate(d)}(${weekdayLabel(d)})`).join("、")}
      {dates.length > shown.length && <span className="text-muted"> ほか{dates.length - shown.length}日</span>}
      <span className="text-muted">（計{dates.length}日）</span>
    </span>
  );
}

function Status({ bad, badText, goodText }: { bad: boolean; badText: string; goodText: string }) {
  return bad ? (
    <span className="inline-flex rounded-full bg-vermilion px-2 py-0.5 text-xs font-bold text-white">{badText}</span>
  ) : (
    <span className="inline-flex rounded-full bg-green-soft px-2 py-0.5 text-xs font-bold text-green">{goodText}</span>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <h2 className="text-lg font-bold">{title}</h2>
      {note && <p className="mb-4 text-xs text-muted">{note}</p>}
      {children}
    </section>
  );
}

function Th({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <th scope="col" className={`whitespace-nowrap px-3 py-2 font-medium ${align === "right" ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

function Td({ children, align = "left", className = "" }: { children: React.ReactNode; align?: "left" | "right"; className?: string }) {
  return (
    <td className={`whitespace-nowrap px-3 py-2.5 align-middle ${align === "right" ? "text-right" : ""} ${className}`}>
      {children}
    </td>
  );
}
