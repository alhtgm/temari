import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppUser, BlockRecord, Epoch } from "@/lib/activity";

/** 利用者を読むときの列。スタッフ用の情報（user_profiles）も一緒に読む（1人1行なので profile は1つの値で返る）。 */
const USER_COLUMNS = "*, profile:user_profiles(*)";

/** 1回の問い合わせで読む最大の行数（Supabase は既定で 1,000 行までしか返さないため、それに合わせて分けて読む）。 */
const PAGE_SIZE = 1000;

/**
 * ログインしていて、スタッフとして登録されているかを確かめる。
 *
 * ログインしていなければログイン画面へ送る。スタッフでなければ isStaff = false を返す
 * （データは決まり（RLS）でどのみち読めないが、画面で理由を伝えるため）。
 */
export async function requireStaff() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login");
  const { data: staff } = await supabase.from("staff").select("name").eq("auth_uid", userId).maybeSingle();
  return { supabase, userId, isStaff: Boolean(staff), staffName: (staff?.name as string | undefined) ?? "" };
}

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * 読んだ利用者の形をそろえる。
 * 1対1のつながりなので profile は1つの値で返るはずだが、配列で返ってきても扱えるようにしておく。
 */
function normalizeUser(row: Record<string, unknown>): AppUser {
  const profile = Array.isArray(row.profile) ? (row.profile[0] ?? null) : (row.profile ?? null);
  return { ...(row as AppUser), profile: profile as AppUser["profile"] };
}

/** 全利用者（新しく登録した順）。 */
export async function fetchUsers(supabase: Client): Promise<AppUser[]> {
  const { data, error } = await supabase.from("app_users").select(USER_COLUMNS).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeUser);
}

/** 1人の利用者。見つからなければ null。 */
export async function fetchUser(supabase: Client, id: string): Promise<AppUser | null> {
  const { data, error } = await supabase.from("app_users").select(USER_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? normalizeUser(data) : null;
}

/**
 * [from]〜[to] の日の時間帯ごとの記録。userId を指定すればその人だけ。
 * 長い期間（90 日 × 全員）だと 1,000 行を超えるので、分けて読む。
 */
export async function fetchBlocks(
  supabase: Client,
  from: string,
  to: string,
  userId?: string,
): Promise<BlockRecord[]> {
  const rows: BlockRecord[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    let query = supabase
      .from("block_records")
      .select("user_id,date,block,steps,life_seconds")
      .gte("date", from)
      .lte("date", to);
    if (userId) query = query.eq("user_id", userId);
    // 分けて読むときに行が抜けたり重なったりしないよう、主キーの順で並べる。
    const { data, error } = await query
      .order("user_id")
      .order("date")
      .order("block")
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data as BlockRecord[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** 体操の回数の1行（利用者・日付ごと）。 */
export type ExerciseRecord = { user_id: string; date: string; exercises: number };

/** [from]〜[to] の日の体操の回数。userId を指定すればその人だけ（省くと全員分）。 */
export async function fetchExercisesRange(
  supabase: Client,
  from: string,
  to: string,
  userId?: string,
): Promise<ExerciseRecord[]> {
  const rows: ExerciseRecord[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    let query = supabase.from("daily_extras").select("user_id,date,exercises").gte("date", from).lte("date", to);
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query
      .order("user_id")
      .order("date")
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data as ExerciseRecord[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** 1人の、[fromIso] から [toIso] までの 10 秒ごとの記録（時刻の順）。多いので 1,000 行ずつ分けて読む。 */
export async function fetchEpochs(supabase: Client, userId: string, fromIso: string, toIso: string): Promise<Epoch[]> {
  const rows: Epoch[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("epochs")
      .select("recorded_at,steps,life_seconds,enmo_mg,walking")
      .eq("user_id", userId)
      .gte("recorded_at", fromIso)
      .lt("recorded_at", toIso)
      .order("recorded_at")
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data as Epoch[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** [date] の体操の回数（userId ごと）。 */
export async function fetchExercises(supabase: Client, date: string): Promise<Map<string, number>> {
  const { data, error } = await supabase.from("daily_extras").select("user_id,exercises").eq("date", date);
  if (error) throw error;
  return new Map((data ?? []).map((row) => [row.user_id as string, row.exercises as number]));
}

/** 10 秒ごとの記録の数（利用者・日ごと）。データベースの関数 epoch_daily_counts の結果。 */
export type EpochDailyCount = { user_id: string; date: string; epochs: number; walking: number; life: number };

/** [from]〜[to] の日の、10 秒ごとの記録の数（0〜5 時を除く）。数えるのはデータベースの中で行う。 */
export async function fetchEpochDailyCounts(supabase: Client, from: string, to: string): Promise<EpochDailyCount[]> {
  const { data, error } = await supabase.rpc("epoch_daily_counts", { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as EpochDailyCount[];
}

/** 揺れの強さの分布の1つの箱（bin = 切り捨てた mg。200 は 200mg 以上）。 */
export type EnmoBin = { bin: number; epochs: number };

/** [from]〜[to] の日の、歩いていない区切りの揺れの分布。userId を省くと全員分。 */
export async function fetchEnmoHistogram(
  supabase: Client,
  from: string,
  to: string,
  userId?: string,
): Promise<EnmoBin[]> {
  const { data, error } = await supabase.rpc("enmo_histogram", { p_from: from, p_to: to, p_user: userId ?? null });
  if (error) throw error;
  return (data ?? []) as EnmoBin[];
}

/** Supabase の staff_notes 表の1行。 */
export type StaffNote = {
  id: number;
  user_id: string;
  note_date: string;
  body: string;
  author_uid: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
};

/** 1人のメモ（新しい日付の順）。 */
export async function fetchNotes(supabase: Client, userId: string, limit = 50): Promise<StaffNote[]> {
  const { data, error } = await supabase
    .from("staff_notes")
    .select("*")
    .eq("user_id", userId)
    .order("note_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as StaffNote[];
}

/** 全員の最近のメモ（申し送り）。[sinceIso] 以降に書かれたものを新しい順に。 */
export async function fetchRecentNotes(supabase: Client, sinceIso: string, limit = 20): Promise<StaffNote[]> {
  const { data, error } = await supabase
    .from("staff_notes")
    .select("*")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as StaffNote[];
}
