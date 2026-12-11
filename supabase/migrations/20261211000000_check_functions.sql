-- step17: 記録の点検画面のための集計の関数。
--
-- 10 秒ごとの記録（epochs）は 1 人 1 日で最大 8,640 行あり、全員分を Web に読み込むと重い。
-- そこでデータベースの中で数えてから、数えた結果だけを返す。
--
-- 安全のための決まり:
--   * security invoker（呼んだ人の権限で動く）にして、表の決まり（RLS）をそのまま効かせる。
--   * さらにスタッフでなければ 1 行も返さない（端末から呼ばれても、自分の分すら返さない）。
--   * 匿名の人（anon）には呼ばせない。
--   * search_path を空にして、関数の中の名前はすべてスキーマつきで書く（すり替えを防ぐ）。
-- 日付と時刻は日本時間で数える。0〜5 時はアプリと同じく集計しない。

-- 利用者・日ごとの、10 秒ごとの記録の数（届いた数・歩いた区切り・家のことの区切り）。
create or replace function public.epoch_daily_counts(p_from date, p_to date)
returns table (user_id uuid, date date, epochs integer, walking integer, life integer)
language sql
stable
security invoker
set search_path = ''
as $$
    select
        e.user_id,
        (e.recorded_at at time zone 'Asia/Tokyo')::date as date,
        count(*)::integer as epochs,
        count(*) filter (where e.walking)::integer as walking,
        count(*) filter (where e.life_seconds > 0)::integer as life
    from public.epochs e
    where (select private.is_staff())
      -- 範囲は「日本時間のその日の 0 時」で区切る（索引が使えるよう、列の側は変換しない）。
      and e.recorded_at >= (p_from::timestamp at time zone 'Asia/Tokyo')
      and e.recorded_at < ((p_to + 1)::timestamp at time zone 'Asia/Tokyo')
      and extract(hour from e.recorded_at at time zone 'Asia/Tokyo') >= 5
    group by 1, 2
$$;

-- 歩いていない区切りの、揺れの強さ（mg）の分布。1mg ごとの箱に数え、200mg 以上は 200 の箱にまとめる。
-- 箱が 1mg ごとなので、しきい値を整数で変えたときの「家のこと」の区切りの数を正確に試算できる
-- （揺れ >= しきい値 と、切り捨てた揺れ >= しきい値 は、しきい値が整数なら同じになるため）。
create or replace function public.enmo_histogram(p_from date, p_to date, p_user uuid default null)
returns table (bin integer, epochs integer)
language sql
stable
security invoker
set search_path = ''
as $$
    select
        least(floor(e.enmo_mg)::integer, 200) as bin,
        count(*)::integer as epochs
    from public.epochs e
    where (select private.is_staff())
      and not e.walking
      and (p_user is null or e.user_id = p_user)
      and e.recorded_at >= (p_from::timestamp at time zone 'Asia/Tokyo')
      and e.recorded_at < ((p_to + 1)::timestamp at time zone 'Asia/Tokyo')
      and extract(hour from e.recorded_at at time zone 'Asia/Tokyo') >= 5
    group by 1
    order by 1
$$;

revoke execute on function public.epoch_daily_counts(date, date) from public, anon;
revoke execute on function public.enmo_histogram(date, date, uuid) from public, anon;
grant execute on function public.epoch_daily_counts(date, date) to authenticated;
grant execute on function public.enmo_histogram(date, date, uuid) to authenticated;
