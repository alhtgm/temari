"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

/** ログアウトして、ログイン画面に戻る。 */
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** 表示名の最大の長さ（表の決まりと同じ）。 */
const DISPLAY_NAME_MAX = 40;
/** メモの最大の長さ（表の決まりと同じ）。 */
const NOTE_MAX = 2000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** フォームの値を文字として取り出す（無ければ空）。 */
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/**
 * スタッフであることを確かめる。画面からだけでなく直接呼ばれることもあるので、操作ごとに必ず確かめる
 * （データベースの決まり（RLS）でも防いでいるが、二重に守る）。
 */
async function staffClient() {
  const { supabase, isStaff } = await requireStaff();
  if (!isStaff) throw new Error("スタッフとして登録されていません");
  return supabase;
}

/** 利用者の情報（表示名・来所する曜日・利用終了）を保存する。 */
export async function saveProfile(form: FormData) {
  const userId = text(form, "user_id");
  if (!UUID.test(userId)) throw new Error("利用者の指定が正しくありません");
  const displayName = text(form, "display_name").slice(0, DISPLAY_NAME_MAX);
  // 0〜6 以外の値や重複は捨てる。
  const weekdays = [...new Set(form.getAll("visit_weekdays").map(Number))].filter((w) => Number.isInteger(w) && w >= 0 && w <= 6);
  const ended = form.get("ended") === "on";
  const endedOn = text(form, "ended_on");

  const supabase = await staffClient();
  const { error } = await supabase.from("user_profiles").upsert({
    user_id: userId,
    display_name: displayName,
    visit_weekdays: weekdays.sort(),
    ended,
    // 利用終了でないときは日付を消す。
    ended_on: ended && DATE.test(endedOn) ? endedOn : null,
  });
  if (error) throw new Error(`保存できませんでした: ${error.message}`);
  // 名前や利用終了は一覧・ダッシュボードなどにも出るので、全体を作り直させる。
  revalidatePath("/", "layout");
}

/** メモを書く。 */
export async function addNote(form: FormData) {
  const userId = text(form, "user_id");
  if (!UUID.test(userId)) throw new Error("利用者の指定が正しくありません");
  const body = text(form, "body");
  if (body.length === 0) throw new Error("メモが空です");
  if (body.length > NOTE_MAX) throw new Error(`メモは ${NOTE_MAX} 文字までです`);
  const noteDate = text(form, "note_date");

  const supabase = await staffClient();
  // 書いた人の ID と名前は、データベースが自動で入れる（ここから送っても上書きされる）。
  const { error } = await supabase
    .from("staff_notes")
    .insert({ user_id: userId, body, ...(DATE.test(noteDate) ? { note_date: noteDate } : {}) });
  if (error) throw new Error(`保存できませんでした: ${error.message}`);
  revalidatePath("/", "layout");
}

/** 自分が書いたメモを消す（ほかの人のメモは、データベースの決まりで消せない）。 */
export async function deleteNote(form: FormData) {
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) throw new Error("メモの指定が正しくありません");
  const supabase = await staffClient();
  const { error } = await supabase.from("staff_notes").delete().eq("id", id);
  if (error) throw new Error(`消せませんでした: ${error.message}`);
  revalidatePath("/", "layout");
}
