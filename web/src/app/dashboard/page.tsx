import Link from "next/link";
import { RateBarChart, StackedBarChart, type Bar, type RateBar } from "@/components/charts";
import { Header, NotStaff } from "@/components/header";
import { BLOCKS, addDays, formatDateTime, todayInTimeZone, userLabel, weekdayLabel } from "@/lib/activity";
import { fetchBlocks, fetchExercisesRange, fetchUsers, requireStaff } from "@/lib/data";
import {
  DEFAULT_PERIOD,
  PERIOD_OPTIONS,
  averageByBlock,
  averageByWeekday,
  dateRange,
  facilityDays,
  summarizeUsers,
  toUserDays,
  type PeriodDays,
} from "@/lib/stats";

// 開くたびに最新のデータを読む（作り置きしない）。
export const dynamic = "force-dynamic";

/** 曜日の並び（月曜はじまり。アプリのビンゴ・週の表示と同じ）。0 = 日曜。 */
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];

/**
 * 施設全体のダッシュボード: 選んだ期間の全員の傾向を見る。
 *
 * ?days=7|28|90 で期間を切り替える（今日を含めて過去 N 日）。
 */
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const query = await searchParams;
  const { supabase, isStaff, staffName } = await requireStaff();
  if (!isStaff) return <NotStaff />;

  const requested = Number(query.days);
  const period: PeriodDays = (PERIOD_OPTIONS as readonly number[]).includes(requested)
    ? (requested as PeriodDays)
    : DEFAULT_PERIOD;
  const today = todayInTimeZone();
  const from = addDays(today, -(period - 1));

  const [users, blocks, exercises] = await Promise.all([
    fetchUsers(supabase),
    fetchBlocks(supabase, from, today),
    fetchExercisesRange(supabase, from, today),
  ]);

  const userDays = toUserDays(users, blocks, exercises);
  const summaries = summarizeUsers(users, userDays, exercises);
  const dates = dateRange(from, period);
  const daily = facilityDays(dates, userDays);
  // 消された利用者の行は数えない（toUserDays と同じ扱いにする）。
  const knownIds = new Set(users.map((u) => u.id));
  const byBlock = averageByBlock(blocks.filter((b) => knownIds.has(b.user_id)), userDays.length);
  const byWeekday = averageByWeekday(userDays);

  const activeUsers = summaries.filter((s) => s.recordedDays > 0).length;
  const achievedDays = userDays.filter((d) => d.achieved).length;
  const averageRate = userDays.length ? achievedDays / userDays.length : 0;
  const averageSteps = userDays.length ? userDays.reduce((s, d) => s + d.steps, 0) / userDays.length : 0;
  const totalExercises = exercises.filter((e) => knownIds.has(e.user_id)).reduce((s, e) => s + e.exercises, 0);

  const rateBars: RateBar[] = daily.map((d) => {
    const [, m, day] = d.date.split("-").map(Number);
    return {
      label: `${m}/${day}`,
      sub: weekdayLabel(d.date),
      value: d.rate,
      title:
        d.rate === null
          ? `${m}/${day}（${weekdayLabel(d.date)}） 記録なし`
          : `${m}/${day}（${weekdayLabel(d.date)}） ${Math.round(d.rate * 100)}%（${d.achievedUsers}/${d.recordedUsers}人）`,
    };
  });

  const blockBars: Bar[] = BLOCKS.map((b) => ({
    label: b.label,
    sub: b.range,
    walk: Math.round(byBlock[b.key].walk),
    life: Math.round(byBlock[b.key].life),
  }));

  const weekdayBars: Bar[] = WEEKDAY_ORDER.map((w) => {
    const row = byWeekday[w];
    return {
      label: WEEKDAY_NAMES[w],
      sub: `${row.count}件`,
      walk: Math.round(row.walk),
      life: Math.round(row.life),
    };
  });

  return (
    <>
      <Header staffName={staffName} current="dashboard" />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">施設全体のダッシュボード</h1>
            <p className="text-sm text-muted">
              {from}（{weekdayLabel(from)}）〜 {today}（{weekdayLabel(today)}）の {period} 日間・
              {formatDateTime(new Date().toISOString())} 時点
            </p>
          </div>
          <nav aria-label="期間" className="flex gap-1 rounded-xl border border-border bg-surface p-1 text-sm">
            {PERIOD_OPTIONS.map((days) => {
              const active = days === period;
              return (
                <Link
                  key={days}
                  href={`/dashboard?days=${days}`}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 ${active ? "bg-primary font-bold text-white" : "hover:bg-primary-soft"}`}
                >
                  {active && "✓ "}
                  {days}日
                </Link>
              );
            })}
          </nav>
        </div>

        <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="記録のあった利用者" value={`${activeUsers}`} unit={`/ ${users.length} 人`} />
          <Kpi
            label="平均達成率"
            value={`${Math.round(averageRate * 100)}`}
            unit="%"
            note={`達成 ${achievedDays} / 記録 ${userDays.length}（人・日）`}
          />
          <Kpi label="1日あたりの平均歩数" value={Math.round(averageSteps).toLocaleString()} unit="歩" note="記録のあった日の平均" />
          <Kpi label="体操の延べ回数" value={totalExercises.toLocaleString()} unit="回" />
        </section>

        {userDays.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center text-muted">
            この期間の記録はまだありません。
          </div>
        ) : (
          <>
            <Card title="日ごとの目標達成率" note="その日に記録のあった人のうち、目標を達成した人の割合（目標は各利用者の現在の設定値）">
              <RateBarChart bars={rateBars} />
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="時間帯ごとの平均" note="1人1日あたりの活動pt（記録のあった日だけで平均）">
                <StackedBarChart bars={blockBars} />
              </Card>
              <Card title="曜日ごとの平均" note="1人1日あたりの活動pt。「件」はその曜日の記録の数（人・日）">
                <StackedBarChart bars={weekdayBars} />
              </Card>
            </div>

            <Card title="利用者ごとのまとめ" note="平均活動pt の高い順。名前を押すと詳細を表示します">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr>
                      <Th align="right">順位</Th>
                      <Th>利用者</Th>
                      <Th align="right">記録日数</Th>
                      <Th align="right">平均活動pt</Th>
                      <Th align="right">目標</Th>
                      <Th align="right">平均歩数</Th>
                      <Th align="right">達成日数</Th>
                      <Th align="right">体操</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaries.map((s, i) => {
                      const noData = s.recordedDays === 0;
                      return (
                        <tr key={s.user.id} className="border-t border-border hover:bg-primary-soft/40">
                          <Td align="right" className="tabular-nums text-muted">{noData ? "—" : i + 1}</Td>
                          <Td>
                            <Link href={`/users/${s.user.id}`} className="font-bold text-primary hover:underline">
                              {userLabel(s.user)}
                            </Link>
                          </Td>
                          <Td align="right" className="tabular-nums">
                            {s.recordedDays} / {period}日
                          </Td>
                          <Td align="right" className="text-base font-bold tabular-nums">
                            {noData ? "記録なし" : Math.round(s.averageTotal).toLocaleString()}
                          </Td>
                          <Td align="right" className="tabular-nums text-muted">{s.user.daily_goal.toLocaleString()}</Td>
                          <Td align="right" className="tabular-nums">{noData ? "—" : Math.round(s.averageSteps).toLocaleString()}</Td>
                          <Td align="right" className="tabular-nums">
                            {s.achievedDays}日{s.achievedDays > 0 && <span className="text-vermilion"> ★</span>}
                          </Td>
                          <Td align="right" className="tabular-nums">{s.exercises}回</Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
        <p className="mt-3 text-xs text-muted">
          記録のあった日 = 端末から時間帯ごとの記録が届いた日。目標の履歴は残していないため、過去の日も現在の目標で達成を判定しています。
        </p>
      </main>
    </>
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

function Kpi({ label, value, unit, note }: { label: string; value: string; unit: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="text-3xl font-bold tabular-nums">{value}</span>
        <span className="text-sm text-muted">{unit}</span>
      </div>
      {note && <div className="mt-1 text-[11px] text-muted">{note}</div>}
    </div>
  );
}

function Th({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <th scope="col" className={`whitespace-nowrap px-3 py-2 font-medium ${align === "right" ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

function Td({
  children,
  align = "left",
  className = "",
}: {
  children: React.ReactNode;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <td className={`whitespace-nowrap px-3 py-2.5 align-middle ${align === "right" ? "text-right" : ""} ${className}`}>
      {children}
    </td>
  );
}
