begin;
lock table public.games in share row exclusive mode;
do $$ begin
  if exists(select 1 from public.games where display_order=69 and game_slug<>'mojisu_mahou') then
    raise exception 'Catalog order 69 has been claimed; review before deployment';
  end if;
end $$;
insert into public.games
  (game_slug,title,game_url,description,share_text,display_order,is_active,release_date,
   submission_mode,top_ranking_type,score_order,score_unit,score_scale,score_decimals,
   score_label,first_score_label,best_score_label,score_min,score_max)
values ('mojisu_mahou','文字数魔法','https://chameleonjp-lab.github.io/mojisu_mahou/',
  '詠唱を編み、屋上で十のウェーブを生き抜く。','文字数魔法',69,false,'2026-12-01',
  'shared','best','desc','点',1,0,'スコア','初回スコア','自己ベスト',0,11600)
on conflict(game_slug) do nothing;
commit;
