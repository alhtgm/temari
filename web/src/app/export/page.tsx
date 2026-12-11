import { Header, NotStaff } from "@/components/header";
import { addDays, todayInTimeZone } from "@/lib/activity";
import { CSV_HEADER, MAX_EXPORT_DAYS } from "@/lib/csv";
import { fetchUsers, requireStaff } from "@/lib/data";
import { addMonths, monthBounds } from "@/lib/stats";

export const dynamic = "force-dynamic";

/**
 * CSV の書き出し: 期間と利用者を選んで、日ごとの数値を CSV でダウンロードする。
 * よく使う期間（今月・先月・直近 28 日）はボタン 1 つで書き出せるようにする。
 */
export default async function ExportPage() {
  const { supabase, isStaff, staffName } = await requireStaff();
  if (!isStaff) return <NotStaff />;

  const users = await fetchUsers(supabase);
  const today = todayInTimeZone();
  const thisMonth = monthBounds(today.slice(0, 7));
  const lastMonth = monthBounds(addMonths(today.slice(0, 7), -1));
  const presets = [
    { label: "今月", from: thisMonth.first, to: today },
    { label: "先月", from: lastMonth.first, to: lastMonth.last },
    { label: "直近28日", from: addDays(today, -27), to: today },
  ];
  const inputClass = "mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2";

  return (
    <>
      <Header staffName={staffName} current="export" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        <h1 className="text-2xl font-bold">CSV 書き出し</h1>
        <p className="mt-1 text-sm text-muted">
          日ごとの数値を Excel で開ける CSV（UTF-8・BOM 付き）でダウンロードします。1行 = 1人の1日分です。
        </p>

        <section className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="text-lg font-bold">すぐに書き出す（全員）</h2>
          <div className="mt-3 flex flex-wrap gap-3">
            {presets.map((p) => (
              <a key={p.label} href={`/export/csv?from=${p.from}&to=${p.to}&user=all`}
                className="rounded-xl border border-primary px-4 py-2 font-bold text-primary hover:bg-primary-soft">
                ⬇ {p.label}
                <span className="ml-2 text-xs font-normal text-muted">{p.from} 〜 {p.to}</span>
              </a>
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="text-lg font-bold">期間と利用者を選んで書き出す</h2>
          {/* 送るとファイルのダウンロードが始まり、画面はこのまま残る。 */}
          <form action="/export/csv" method="get" className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="text-sm">
              開始日
              <input type="date" name="from" required defaultValue={thisMonth.first} max={today} className={inputClass} />
            </label>
            <label className="text-sm">
              終了日
              <input type="date" name="to" required defaultValue={today} max={today} className={inputClass} />
            </label>
            <label className="text-sm sm:col-span-2">
              利用者
              <select name="user" defaultValue="all" className={inputClass}>
                <option value="all">全員（{users.length}人）</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nickname || "（呼び名なし）"}
                  </option>
                ))}
              </select>
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-xl bg-primary px-5 py-2.5 font-bold text-white hover:opacity-90">
                ⬇ CSV をダウンロード
              </button>
              <span className="ml-3 text-xs text-muted">一度に {MAX_EXPORT_DAYS} 日まで</span>
            </div>
          </form>
        </section>

        <section className="mt-6 rounded-2xl border border-border bg-surface p-5 text-sm shadow-sm">
          <h2 className="text-lg font-bold">列の内容</h2>
          <p className="mt-1 text-muted">{CSV_HEADER.join("・")}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            <li>「記録」が「なし」の行は、その日に端末から記録が届いていない日です（数値は空欄）。</li>
            <li>「達成」は現在の目標で判定しています（目標の履歴は残していないため）。</li>
            <li>呼び名の先頭が = + - @ のときは、Excel で数式として扱われないよう先頭に {"'"} を付けています。</li>
          </ul>
        </section>
      </main>
    </>
  );
}
