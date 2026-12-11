/**
 * CSV の書き出し（日ごと・利用者ごとの1行）。
 *
 * Excel で開いたときに文字化けしないよう、先頭に BOM（UTF-8 の印）を付け、改行は CRLF にする。
 */
import { weekdayLabel, type AppUser } from "@/lib/activity";
import type { UserDay } from "@/lib/stats";

/** CSV の見出し。 */
export const CSV_HEADER = [
  "日付",
  "曜日",
  "利用者ID",
  "表示名",
  "呼び名",
  "記録",
  "歩数",
  "歩行pt",
  "生活活動pt",
  "活動pt",
  "目標pt",
  "達成",
  "体操の回数",
] as const;

/** 一度に書き出せる最大の日数（大きすぎてサーバーが止まらないように）。 */
export const MAX_EXPORT_DAYS = 366;

/**
 * 1つの値を CSV のマスに入れる形にする。
 * カンマ・引用符・改行を含むときは引用符で囲み、中の引用符は 2 つ重ねる（CSV の決まり）。
 * 先頭が = + - @ のときは、Excel が数式として実行しないよう先頭に ' を付ける（呼び名は利用者が自由に入れられるため）。
 */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 日付・利用者の組ごとに1行。記録の無い日も「なし」として行を出す（来ていない日も分かるように）。 */
export function buildCsv(users: AppUser[], dates: string[], days: UserDay[], exercises: Map<string, number>): string {
  const byKey = new Map(days.map((d) => [`${d.userId}|${d.date}`, d]));
  const lines = [CSV_HEADER.join(",")];
  for (const user of users) {
    for (const date of dates) {
      const key = `${user.id}|${date}`;
      const day = byKey.get(key);
      const exerciseCount = exercises.get(key) ?? 0;
      const cells: (string | number)[] = day
        ? [date, weekdayLabel(date), user.id, user.profile?.display_name ?? "", user.nickname, "あり", day.steps, day.walk, day.life, day.total, day.goal,
            day.achieved ? "達成" : "", exerciseCount]
        : [date, weekdayLabel(date), user.id, user.profile?.display_name ?? "", user.nickname, "なし", "", "", "", "", user.daily_goal, "", exerciseCount];
      lines.push(cells.map(csvCell).join(","));
    }
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}
