/**
 * 期間の集計（ダッシュボード用）。
 *
 * 画面から切り離した計算だけの関数にしておき、あとで月のレポートや CSV でも使えるようにする。
 */
import { BLOCKS, addDays, blockPoints, sumPoints, type AppUser, type BlockKey, type BlockRecord } from "@/lib/activity";
import type { ExerciseRecord } from "@/lib/data";

/** ダッシュボードで選べる期間（日数）。 */
export const PERIOD_OPTIONS = [7, 28, 90] as const;
export type PeriodDays = (typeof PERIOD_OPTIONS)[number];
/** 期間を指定しなかったときの日数。 */
export const DEFAULT_PERIOD: PeriodDays = 28;

/** 利用者1人の1日分のまとめ。 */
export type UserDay = {
  userId: string;
  date: string;
  walk: number;
  life: number;
  steps: number;
  total: number;
  goal: number;
  achieved: boolean;
  exercises: number;
};

/** 利用者1人の期間のまとめ。 */
export type UserSummary = {
  user: AppUser;
  /** 記録（時間帯の行）があった日数。 */
  recordedDays: number;
  achievedDays: number;
  averageTotal: number;
  averageSteps: number;
  exercises: number;
};

/** 施設全体の1日分のまとめ。 */
export type FacilityDay = {
  date: string;
  /** その日に記録があった人数。 */
  recordedUsers: number;
  achievedUsers: number;
  /** 達成した人の割合（記録があった人が 0 人なら null）。 */
  rate: number | null;
};

/** [from] から [days] 日分の日付の一覧（古い順）。 */
export function dateRange(from: string, days: number): string[] {
  return Array.from({ length: days }, (_, i) => addDays(from, i));
}

/**
 * 時間帯ごとの記録を、利用者・日付ごとの1日分にまとめる。
 * 時間帯の行が1つでもある日を「記録があった日」とする（行が無い日は送られていない＝記録なし）。
 * 達成の判定は今の目標を使う（目標の履歴は残していないため）。
 */
export function toUserDays(users: AppUser[], blocks: BlockRecord[], exercises: ExerciseRecord[]): UserDay[] {
  const goalOf = new Map(users.map((u) => [u.id, u.daily_goal]));
  const exerciseOf = new Map(exercises.map((e) => [`${e.user_id}|${e.date}`, e.exercises]));
  const grouped = new Map<string, BlockRecord[]>();
  for (const b of blocks) {
    if (!goalOf.has(b.user_id)) continue; // 消された利用者の行は数えない
    const key = `${b.user_id}|${b.date}`;
    grouped.set(key, [...(grouped.get(key) ?? []), b]);
  }
  return [...grouped.entries()].map(([key, records]) => {
    const [userId, date] = key.split("|");
    const p = sumPoints(records);
    const total = p.walk + p.life;
    const goal = goalOf.get(userId) ?? 0;
    return {
      userId,
      date,
      walk: p.walk,
      life: p.life,
      steps: p.steps,
      total,
      goal,
      achieved: goal > 0 && total >= goal,
      exercises: exerciseOf.get(key) ?? 0,
    };
  });
}

/** 利用者ごとの期間のまとめ。平均 pt の高い順（記録の無い人は最後）。 */
export function summarizeUsers(users: AppUser[], days: UserDay[], exercises: ExerciseRecord[]): UserSummary[] {
  return users
    .map((user) => {
      const mine = days.filter((d) => d.userId === user.id);
      const n = mine.length;
      return {
        user,
        recordedDays: n,
        achievedDays: mine.filter((d) => d.achieved).length,
        averageTotal: n ? mine.reduce((s, d) => s + d.total, 0) / n : 0,
        averageSteps: n ? mine.reduce((s, d) => s + d.steps, 0) / n : 0,
        // 体操は時間帯の記録が無い日にも数えられることがあるので、体操の表から直接足す。
        exercises: exercises.filter((e) => e.user_id === user.id).reduce((s, e) => s + e.exercises, 0),
      };
    })
    .sort((a, b) => Number(b.recordedDays > 0) - Number(a.recordedDays > 0) || b.averageTotal - a.averageTotal);
}

/** 施設全体の日ごとの達成率。 */
export function facilityDays(dates: string[], days: UserDay[]): FacilityDay[] {
  return dates.map((date) => {
    const today = days.filter((d) => d.date === date);
    const achievedUsers = today.filter((d) => d.achieved).length;
    return {
      date,
      recordedUsers: today.length,
      achievedUsers,
      rate: today.length ? achievedUsers / today.length : null,
    };
  });
}

/** 歩行と生活活動の pt（平均を出すときに使う）。 */
export type WalkLife = { walk: number; life: number };

/**
 * 時間帯ごとの、1人1日あたりの平均 pt。
 * 分母は「記録があった利用者・日」の数（記録の無い日まで 0 として入れると、平均が実際より低く見えるため）。
 */
export function averageByBlock(blocks: BlockRecord[], userDayCount: number): Record<BlockKey, WalkLife> {
  const result = Object.fromEntries(BLOCKS.map((b) => [b.key, { walk: 0, life: 0 }])) as Record<BlockKey, WalkLife>;
  for (const record of blocks) {
    const p = blockPoints(record);
    result[record.block].walk += p.walk;
    result[record.block].life += p.life;
  }
  if (userDayCount > 0) {
    for (const key of Object.keys(result) as BlockKey[]) {
      result[key] = { walk: result[key].walk / userDayCount, life: result[key].life / userDayCount };
    }
  }
  return result;
}

/** 曜日（0 = 日曜）ごとの、1人1日あたりの平均 pt と、その曜日の記録の数。 */
export function averageByWeekday(days: UserDay[]): { weekday: number; walk: number; life: number; count: number }[] {
  return Array.from({ length: 7 }, (_, weekday) => {
    const mine = days.filter((d) => new Date(`${d.date}T00:00:00Z`).getUTCDay() === weekday);
    const n = mine.length;
    return {
      weekday,
      walk: n ? mine.reduce((s, d) => s + d.walk, 0) / n : 0,
      life: n ? mine.reduce((s, d) => s + d.life, 0) / n : 0,
      count: n,
    };
  });
}
