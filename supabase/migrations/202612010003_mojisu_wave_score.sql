-- Doubling every encounter raises the maximum legitimate score. Keep the
-- catalog's publication status and any independently chosen ceiling intact.
update public.games
set score_max = 16700
where game_slug = 'mojisu_mahou' and score_max = 11600;
