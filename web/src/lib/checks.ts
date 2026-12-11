/**
 * 記録の点検（端末の状態・データの欠け・10 秒ごとの記録の届き方・しきい値の試算）の計算。
 */
import {
  EPOCH_SECONDS,
  LIFE_ENMO_THRESHOLD_MG,
  LIFE_SECONDS_PER_POINT,
  STALE_MINUTES,
  isStale,
  type AppUser,
  type BlockRecord,
} from "@/lib/activity";
import type { EnmoBin, EpochDailyCount } from "@/lib/data";

/** 点検で選べる期間（日数）。10 秒ごとの記録は 30 日で自動で消えるので、30 日まで。 */
export const CHECK_PERIODS = [7, 14, 30] as const;
export type CheckPeriod = (typeof CHECK_PERIODS)[number];
export const DEFAULT_CHECK_PERIOD: CheckPeriod = 7;

/**
 * 1日に届くはずの 10 秒ごとの記録の数。集計する 5〜24 時の 19 時間分（19 × 3600 ÷ 10 = 6,840）。
 * 端末の電源が切れていた・電池の節約で止められた、などがあると、これより少なくなる。
 */
export const EXPECTED_EPOCHS_PER_DAY = (19 * 3600) / EPOCH_SECONDS;

/** 10 秒ごとの記録がこの割合より少ない日は「届きが少ない」とする（仮の値）。 */
export const LOW_COVERAGE_RATIO = 0.5;

/** 試算の表に並べるしきい値（mg）。今の値と、画面で入れた値も足して並べる。 */
export const SIMULATION_THRESHOLDS = [10, 15, 20, 30, 40, 50];

/** しきい値として入れられる範囲（mg）。分布の箱が 0〜200 なので、それに合わせる。 */
export const THRESHOLD_MIN = 1;
export const THRESHOLD_MAX = 200;

/** 端末の点検の結果（1人分）。 */
export type DeviceCheck = {
  user: AppUser;
  stale: boolean;
  /** 最後に受け取ってから STALE_MINUTES より長くたっている。 */
  syncLate: boolean;
  /** 期間の中で、時間帯の記録が届いた日数。 */
  recordedDays: number;
  /** 期間の中で記録の無い日（利用の登録日より前の日は数えない）。 */
  missingDates: string[];
  /** 記録のあった日の、10 秒ごとの記録の届いた割合の平均（届いた日が無ければ null）。 */
  averageCoverage: number | null;
  /** 10 秒ごとの記録の届きが少なかった日。 */
  lowCoverageDates: string[];
  /** 気にしたほうがよい点の数（多い順に並べるため）。 */
  issues: number;
};

/** その日に 10 秒ごとの記録が届いた割合（0〜1）。 */
export function coverageOf(epochs: number): number {
  return Math.min(1, epochs / EXPECTED_EPOCHS_PER_DAY);
}

/** 日本時間の登録日（"2026-11-13"）。登録より前の日を「記録なし」と数えないために使う。 */
function createdDate(user: AppUser): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date(user.created_at));
}

/** 全員の端末の点検。気にしたほうがよい点の多い人から並べる。 */
export function checkDevices(
  users: AppUser[],
  dates: string[],
  blocks: BlockRecord[],
  epochCounts: EpochDailyCount[],
  now: Date = new Date(),
): DeviceCheck[] {
  return users
    .map((user) => {
      const since = createdDate(user);
      const targetDates = dates.filter((d) => d >= since);
      const recorded = new Set(blocks.filter((b) => b.user_id === user.id).map((b) => b.date));
      const missingDates = targetDates.filter((d) => !recorded.has(d));
      const mine = epochCounts.filter((c) => c.user_id === user.id);
      const averageCoverage = mine.length ? mine.reduce((s, c) => s + coverageOf(c.epochs), 0) / mine.length : null;
      // 今日はまだ途中なので「届きが少ない」には数えない。
      const today = dates[dates.length - 1];
      const lowCoverageDates = mine
        .filter((c) => c.date !== today && coverageOf(c.epochs) < LOW_COVERAGE_RATIO)
        .map((c) => c.date)
        .sort();
      const stale = isStale(user, now);
      const syncLate = now.getTime() - new Date(user.last_synced_at).getTime() > STALE_MINUTES * 60000;
      return {
        user,
        stale,
        syncLate,
        recordedDays: targetDates.length - missingDates.length,
        missingDates,
        averageCoverage,
        lowCoverageDates,
        issues: Number(stale) + Number(syncLate) + Number(missingDates.length > 0) + Number(lowCoverageDates.length > 0),
      };
    })
    .sort((a, b) => b.issues - a.issues || b.missingDates.length - a.missingDates.length);
}

/** しきい値1つ分の試算の結果。 */
export type Simulation = {
  threshold: number;
  /** 「家のこと」になる区切りの数。 */
  lifeEpochs: number;
  /** 生活活動pt の合計（区切りの数 × 10 秒 ÷ 20 秒）。 */
  lifePoints: number;
  /** 1人1日あたりの生活活動pt。 */
  perDay: number;
  /** 今のしきい値と比べた割合（今の値の pt が 0 なら null）。 */
  ratioToCurrent: number | null;
  isCurrent: boolean;
};

/**
 * しきい値を変えたら生活活動pt がどう変わるかの試算。
 *
 * アプリの判定（EpochClassifier）と同じく「歩いていない区切りで、揺れ >= しきい値なら家のこと」で数える。
 * 実際の pt は時間帯ごとに小数を切り捨ててから足すので、ここでの合計は実際より少し多めに出ることがある。
 */
export function simulateThresholds(bins: EnmoBin[], thresholds: number[], userDays: number): Simulation[] {
  const lifeEpochsAt = (t: number) => bins.filter((b) => b.bin >= t).reduce((s, b) => s + b.epochs, 0);
  const toPoints = (epochs: number) => (epochs * EPOCH_SECONDS) / LIFE_SECONDS_PER_POINT;
  const currentPoints = toPoints(lifeEpochsAt(LIFE_ENMO_THRESHOLD_MG));
  const unique = [...new Set([...thresholds, LIFE_ENMO_THRESHOLD_MG])].sort((a, b) => a - b);
  return unique.map((threshold) => {
    const lifeEpochs = lifeEpochsAt(threshold);
    const lifePoints = toPoints(lifeEpochs);
    return {
      threshold,
      lifeEpochs,
      lifePoints,
      perDay: userDays ? lifePoints / userDays : 0,
      ratioToCurrent: currentPoints > 0 ? lifePoints / currentPoints : null,
      isCurrent: threshold === LIFE_ENMO_THRESHOLD_MG,
    };
  });
}
