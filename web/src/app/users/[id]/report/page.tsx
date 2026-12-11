import Link from "next/link";
import { notFound } from "next/navigation";
import { Header, NotStaff } from "@/components/header";
import { PrintButton } from "@/components/print-button";
import { formatDateTime, todayInTimeZone, userLabel } from "@/lib/activity";
import { fetchBlocks, fetchExercisesRange, fetchUser, requireStaff } from "@/lib/data";
import { addMonths, dateRange, isMonth, monthBounds, periodTotals, toUserDays, type PeriodTotals, type UserDay } from "@/lib/stats";

export const dynamic = "force-dynamic";

/** カレンダーの曜日の見出し（月曜はじまり。アプリの週の表示と同じ）。 */
const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"];

/**
 * 利用者の月のレポート: 月のカレンダー・月の合計と平均・先月との比較。
 *
 * ?month=YYYY-MM で月を選ぶ（省くと今月）。印刷すると A4 縦 1 枚に収まるようにしている
 * （家族への報告やケア記録に添えるため）。
 */
export default async function ReportPage({ params, searchParams }: PageProps<"/users/[id]/report">) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, isStaff, staffName } = await requireStaff();
  if (!isStaff) return <NotStaff />;

  const today = todayInTimeZone();
  const thisMonth = today.slice(0, 7);
  const month = isMonth(query.month) && query.month <= thisMonth ? query.month : thisMonth;
  const prevMonth = addMonths(month, -1);
  const cur = monthBounds(month);
  const prev = monthBounds(prevMonth);

  const user = await fetchUser(supabase, id);
  if (!user) notFound();
  // 先月の初日から今月の最終日までをまとめて読み、あとで月ごとに分ける。
  const [blocks, exercises] = await Promise.all([
    fetchBlocks(supabase, prev.first, cur.last, id),
    fetchExercisesRange(supabase, prev.first, cur.last, id),
  ]);
  const allDays = toUserDays([user], blocks, exercises);
  const inMonth = (date: string, b: { first: string; last: string }) => date >= b.first && date <= b.last;
  const curDays = allDays.filter((d) => inMonth(d.date, cur));
  const prevDays = allDays.filter((d) => inMonth(d.date, prev));
  const curTotals = periodTotals(curDays, exercises.filter((e) => inMonth(e.date, cur)));
  const prevTotals = periodTotals(prevDays, exercises.filter((e) => inMonth(e.date, prev)));
  const exerciseOf = new Map(exercises.map((e) => [e.date, e.exercises]));

  const [y, m] = month.split("-").map(Number);
  const name = userLabel(user);

  return (
    <>
      <Header staffName={staffName} current="users" />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 print:max-w-none print:p-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/users/${id}`} className="text-sm text-primary hover:underline">
            ← {name} の詳細
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link href={`/users/${id}/report?month=${prevMonth}`} className="rounded-full border border-border px-3 py-1.5 hover:bg-primary-soft">
              ← 前の月
            </Link>
            {month < thisMonth ? (
              <Link href={`/users/${id}/report?month=${addMonths(month, 1)}`} className="rounded-full border border-border px-3 py-1.5 hover:bg-primary-soft">
                次の月 →
              </Link>
            ) : (
              <span className="rounded-full border border-border px-3 py-1.5 text-muted">次の月 →</span>
            )}
            <a href={`/export/csv?from=${cur.first}&to=${cur.last > today ? today : cur.last}&user=${id}`}
              className="rounded-full border border-border px-3 py-1.5 hover:bg-primary-soft">
              CSV
            </a>
            <PrintButton />
          </div>
        </div>

        <article className="rounded-2xl border border-border bg-surface p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <header className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-primary pb-3">
            <div>
              <p className="text-xs text-muted">てまりフィットネス 月間活動レポート</p>
              <h1 className="text-2xl font-bold">
                {name} さん　{y}年{m}月
              </h1>
            </div>
            <p className="text-xs text-muted">1日の目標 {user.daily_goal.toLocaleString()}pt</p>
          </header>

          <ComparisonTable cur={curTotals} prev={prevTotals} curLabel={`${m}月`} prevLabel={`${Number(prevMonth.slice(5))}月`} />

          <h2 className="mt-5 mb-2 text-sm font-bold">日ごとの活動（★ = 目標達成）</h2>
          <Calendar
            month={month}
            days={cur.days}
            today={today}
            byDate={new Map(curDays.map((d) => [d.date, d]))}
            exerciseOf={exerciseOf}
          />

          <footer className="mt-4 flex flex-wrap justify-between gap-2 text-[11px] text-muted">
            <span>活動pt = 歩行pt（歩数 ÷ 10）+ 生活活動pt（家事などの動き 20 秒 = 1pt）。平均は記録のあった日で計算。</span>
            <span>出力 {formatDateTime(new Date().toISOString())}</span>
          </footer>
        </article>
      </main>
    </>
  );
}

/** 今月と先月の比較の表。差は記号（▲▼）と文字でも示す（色だけに頼らない）。 */
function ComparisonTable({ cur, prev, curLabel, prevLabel }: {
  cur: PeriodTotals; prev: PeriodTotals; curLabel: string; prevLabel: string;
}) {
  const rows: { label: string; key: keyof PeriodTotals; unit: string }[] = [
    { label: "記録のあった日", key: "recordedDays", unit: "日" },
    { label: "目標達成の日", key: "achievedDays", unit: "日" },
    { label: "活動pt 合計", key: "totalPoints", unit: "pt" },
    { label: "活動pt 1日平均", key: "averagePoints", unit: "pt" },
    { label: "歩数 合計", key: "totalSteps", unit: "歩" },
    { label: "歩数 1日平均", key: "averageSteps", unit: "歩" },
    { label: "体操", key: "exercises", unit: "回" },
  ];
  return (
    <table className="mt-4 w-full text-sm">
      <thead className="text-xs text-muted">
        <tr className="border-b border-border">
          <th scope="col" className="py-1.5 text-left font-medium">項目</th>
          <th scope="col" className="py-1.5 text-right font-medium">{curLabel}</th>
          <th scope="col" className="py-1.5 text-right font-medium">{prevLabel}</th>
          <th scope="col" className="py-1.5 text-right font-medium">前月との差</th>
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {rows.map((row) => {
          const a = Math.round(cur[row.key]);
          const b = Math.round(prev[row.key]);
          const diff = a - b;
          return (
            <tr key={row.key} className="border-b border-border last:border-0">
              <th scope="row" className="py-1.5 text-left font-normal">{row.label}</th>
              <td className="py-1.5 text-right text-base font-bold">{a.toLocaleString()}<span className="ml-0.5 text-xs font-normal text-muted">{row.unit}</span></td>
              <td className="py-1.5 text-right text-muted">{b.toLocaleString()}{row.unit}</td>
              <td className={`py-1.5 text-right ${diff > 0 ? "font-bold text-green" : "text-muted"}`}>
                {diff > 0 ? `▲ +${diff.toLocaleString()}` : diff < 0 ? `▼ ${diff.toLocaleString()}` : "± 0"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** 月のカレンダー。記録のある日は pt と歩数、達成した日は ★、記録の無い日は「—」。 */
function Calendar({ month, days, today, byDate, exerciseOf }: {
  month: string; days: number; today: string; byDate: Map<string, UserDay>; exerciseOf: Map<string, number>;
}) {
  const first = `${month}-01`;
  // 月曜はじまりで、1日が何列目か（0 = 月曜）。
  const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const dates = dateRange(first, days);
  const cells: (string | null)[] = [...Array(offset).fill(null), ...dates];
  while (cells.length % 7) cells.push(null);
  return (
    <div className="grid grid-cols-7 border-l border-t border-border text-xs">
      {WEEKDAYS.map((w) => (
        <div key={w} className="border-b border-r border-border bg-background py-1 text-center font-bold">{w}</div>
      ))}
      {cells.map((date, i) => {
        if (!date) return <div key={`empty-${i}`} className="min-h-16 border-b border-r border-border bg-background/50" />;
        const day = byDate.get(date);
        const future = date > today;
        const exercises = exerciseOf.get(date) ?? 0;
        return (
          <div key={date}
            className={`min-h-16 border-b border-r border-border p-1 ${day?.achieved ? "bg-yellow/15" : ""} ${date === today ? "outline-2 -outline-offset-2 outline-primary" : ""}`}>
            <div className="flex items-baseline justify-between">
              <span className="font-bold">{Number(date.slice(8))}</span>
              {day?.achieved && <span className="font-bold text-vermilion">★達成</span>}
            </div>
            {day ? (
              <div className="mt-0.5 leading-tight tabular-nums">
                <div className="text-sm font-bold">{day.total.toLocaleString()}<span className="text-[10px] font-normal">pt</span></div>
                <div className="text-muted">{day.steps.toLocaleString()}歩</div>
              </div>
            ) : (
              <div className="mt-1 text-muted">{future ? "" : "—"}</div>
            )}
            {exercises > 0 && <div className="text-[10px] text-green">体操 {exercises}回</div>}
          </div>
        );
      })}
    </div>
  );
}
