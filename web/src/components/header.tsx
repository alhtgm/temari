import Link from "next/link";
import { signOut } from "@/app/actions";

/** 上の帯のメニュー（画面を足したらここに足す）。 */
const NAV_ITEMS = [
  { key: "users", href: "/", label: "利用者一覧" },
  { key: "dashboard", href: "/dashboard", label: "ダッシュボード" },
  { key: "checks", href: "/checks", label: "記録の点検" },
  { key: "export", href: "/export", label: "CSV書き出し" },
] as const;

export type NavKey = (typeof NAV_ITEMS)[number]["key"];

/**
 * どのページにも出す上の帯（アプリ名・メニュー・スタッフ名・ログアウト）。
 * current に今の画面を渡すと、そのメニューを強調し、読み上げにも「現在のページ」と伝える。
 */
export function Header({ staffName, current }: { staffName: string; current?: NavKey }) {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <span aria-hidden className="text-2xl">
              🧶
            </span>
            <span>てまり スタッフ</span>
          </Link>
          <nav aria-label="メニュー" className="flex flex-wrap gap-1 text-sm">
            {NAV_ITEMS.map((item) => {
              const active = item.key === current;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  // 色だけでなく下線と太字でも今の画面を示す。
                  className={`rounded-lg px-3 py-1.5 ${
                    active ? "bg-primary-soft font-bold text-primary underline underline-offset-4" : "hover:bg-primary-soft/60"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
          {staffName && <span className="text-muted">{staffName} さん</span>}
          <form action={signOut}>
            <button type="submit" className="rounded-full border border-border px-3 py-1.5 hover:bg-primary-soft">
              ログアウト
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

/** スタッフとして登録されていないときの案内。 */
export function NotStaff() {
  return (
    <main className="mx-auto max-w-xl flex-1 px-4 py-16">
      <div className="rounded-3xl border border-border bg-surface p-8">
        <h1 className="text-xl font-bold">スタッフとして登録されていません</h1>
        <p className="mt-2 text-muted">
          このアカウントには閲覧権限がありません。Supabase の管理画面で staff テーブルに登録したうえで、再度ログインしてください。
        </p>
        <form action={signOut} className="mt-6">
          <button type="submit" className="rounded-xl bg-primary px-4 py-2 font-bold text-white">
            ログアウト
          </button>
        </form>
      </div>
    </main>
  );
}
