import { addNote, deleteNote, saveProfile } from "@/app/actions";
import { WEEKDAY_NAMES, formatDateTime, formatVisitDays, type AppUser } from "@/lib/activity";
import type { StaffNote } from "@/lib/data";

/** 曜日のチェックの並び（月曜はじまり）。 */
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const inputClass = "mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2";

/**
 * 利用者の情報（スタッフ用の表示名・来所する曜日・利用終了）の表示と編集。
 * 編集の欄はふだん閉じておき、「編集する」を押したときだけ開く（誤って書き換えないように）。
 */
export function ProfilePanel({ user }: { user: AppUser }) {
  const p = user.profile;
  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <h2 className="text-lg font-bold">利用者の情報（スタッフ用）</h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted">表示名</dt>
        <dd>{p?.display_name || <span className="text-muted">未登録（アプリの呼び名「{user.nickname || "なし"}」を表示）</span>}</dd>
        <dt className="text-muted">アプリの呼び名</dt>
        <dd>{user.nickname || "（なし）"}</dd>
        <dt className="text-muted">来所する曜日</dt>
        <dd>{formatVisitDays(p?.visit_weekdays ?? [])}</dd>
        <dt className="text-muted">利用の状態</dt>
        <dd>
          {p?.ended ? (
            <span className="font-bold text-vermilion">■ 利用終了{p.ended_on && `（${p.ended_on}）`}</span>
          ) : (
            "利用中"
          )}
        </dd>
        {p && (
          <>
            <dt className="text-muted">最終更新</dt>
            <dd className="text-muted">{formatDateTime(p.updated_at)}</dd>
          </>
        )}
      </dl>

      <details className="mt-4 rounded-xl border border-border p-3">
        <summary className="cursor-pointer text-sm font-bold text-primary">✎ 編集する</summary>
        <form action={saveProfile} className="mt-3 grid gap-4 text-sm">
          <input type="hidden" name="user_id" value={user.id} />
          <label>
            表示名（本名など。空ならアプリの呼び名を表示）
            <input name="display_name" maxLength={40} defaultValue={p?.display_name ?? ""} className={inputClass} />
          </label>
          <fieldset>
            <legend>来所する曜日</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {WEEKDAY_ORDER.map((w) => (
                <label key={w} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 has-checked:border-primary has-checked:bg-primary-soft has-checked:font-bold">
                  <input type="checkbox" name="visit_weekdays" value={w} defaultChecked={p?.visit_weekdays.includes(w)} />
                  {WEEKDAY_NAMES[w]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="ended" defaultChecked={p?.ended} />
              利用終了（一覧から隠す。記録は消えません）
            </label>
            <label>
              終了日
              <input type="date" name="ended_on" defaultValue={p?.ended_on ?? ""} className={inputClass} />
            </label>
          </div>
          <div>
            <button type="submit" className="rounded-xl bg-primary px-5 py-2 font-bold text-white hover:opacity-90">
              保存する
            </button>
          </div>
        </form>
      </details>
    </section>
  );
}

/**
 * スタッフのメモ・申し送り。新しい日付の順に並べ、上に書く欄を置く。
 * 消せるのは自分が書いたメモだけ（データベースの決まりでも防いでいる）。
 */
export function NotesPanel({ user, notes, today, myUid }: { user: AppUser; notes: StaffNote[]; today: string; myUid: string }) {
  return (
    <section id="notes" className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <h2 className="text-lg font-bold">メモ・申し送り</h2>
      <p className="text-xs text-muted">スタッフ全員が読めます。利用者のアプリには表示されません。</p>

      <form action={addNote} className="mt-3 grid gap-3 text-sm">
        <input type="hidden" name="user_id" value={user.id} />
        <div className="flex flex-wrap items-end gap-3">
          <label>
            日付
            <input type="date" name="note_date" defaultValue={today} max={today} required className={inputClass} />
          </label>
        </div>
        <label>
          内容
          <textarea name="body" required maxLength={2000} rows={3} placeholder="例: 午前に転倒の不安ありと話していた。歩行は短めに。"
            className={inputClass} />
        </label>
        <div>
          <button type="submit" className="rounded-xl bg-primary px-5 py-2 font-bold text-white hover:opacity-90">
            ＋ メモを残す
          </button>
        </div>
      </form>

      {notes.length === 0 ? (
        <p className="mt-4 text-sm text-muted">まだメモはありません。</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {notes.map((note) => (
            <li key={note.id} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted">
                <span>
                  <span className="text-sm font-bold text-foreground">{note.note_date}</span>
                  <span className="ml-2">{note.author_name || "（名前なし）"}</span>
                  <span className="ml-2">記入 {formatDateTime(note.created_at)}</span>
                </span>
                {note.author_uid === myUid && (
                  // 押してすぐ消えないよう、2段階にする（ブラウザの確認ダイアログは使わない）。
                  <details className="text-right">
                    <summary className="cursor-pointer text-vermilion">削除…</summary>
                    <form action={deleteNote} className="mt-1">
                      <input type="hidden" name="id" value={note.id} />
                      <button type="submit" className="rounded-lg bg-vermilion px-3 py-1 font-bold text-white">
                        このメモを削除する
                      </button>
                    </form>
                  </details>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm">{note.body}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
