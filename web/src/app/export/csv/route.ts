import { NextResponse, type NextRequest } from "next/server";
import { todayInTimeZone, userLabel } from "@/lib/activity";
import { MAX_EXPORT_DAYS, buildCsv } from "@/lib/csv";
import { fetchBlocks, fetchExercisesRange, fetchUsers, requireStaff } from "@/lib/data";
import { dateRange, toUserDays } from "@/lib/stats";

/** "2026-12-01" の形か。 */
const isDate = (v: string | null): v is string => v !== null && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/**
 * CSV のダウンロード。?from=YYYY-MM-DD&to=YYYY-MM-DD&user=<利用者ID または all>
 *
 * スタッフでなければ 403 を返す（データは決まり（RLS）でどのみち読めないが、空の CSV を渡して誤解させないため）。
 */
export async function GET(request: NextRequest) {
  const { supabase, isStaff } = await requireStaff();
  if (!isStaff) return new NextResponse("スタッフとして登録されていません", { status: 403 });

  const params = request.nextUrl.searchParams;
  const today = todayInTimeZone();
  const from = params.get("from");
  let to = params.get("to");
  if (!isDate(from) || !isDate(to)) return new NextResponse("期間の指定が正しくありません", { status: 400 });
  if (to > today) to = today;
  if (from > to) return new NextResponse("開始日が終了日より後になっています", { status: 400 });
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (days > MAX_EXPORT_DAYS) {
    return new NextResponse(`一度に書き出せるのは ${MAX_EXPORT_DAYS} 日までです`, { status: 400 });
  }

  const userParam = params.get("user");
  const userId = userParam && userParam !== "all" ? userParam : undefined;
  const allUsers = await fetchUsers(supabase);
  const users = userId ? allUsers.filter((u) => u.id === userId) : allUsers;
  if (userId && users.length === 0) return new NextResponse("利用者が見つかりません", { status: 404 });

  const [blocks, exercises] = await Promise.all([
    fetchBlocks(supabase, from, to, userId),
    fetchExercisesRange(supabase, from, to, userId),
  ]);
  const userDays = toUserDays(users, blocks, exercises);
  const exerciseOf = new Map(exercises.map((e) => [`${e.user_id}|${e.date}`, e.exercises]));
  const csv = buildCsv(users, dateRange(from, days), userDays, exerciseOf);

  const who = userId ? userLabel(users[0]) : "全員";
  const fileName = `temari_${who}_${from.replaceAll("-", "")}-${to.replaceAll("-", "")}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      // 日本語のファイル名は filename* に入れる（filename には英数字だけの予備の名前）。
      "Content-Disposition": `attachment; filename="temari_${from}_${to}.csv"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "no-store",
    },
  });
}
