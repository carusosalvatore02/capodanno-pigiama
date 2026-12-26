-- Capodanno in Pigiama · video alla premiazione di un bimbo
-- Il bimbo con un video viene premiato per ultimo; in Regia compare il pulsante per farlo partire sulla TV.
-- Si può eseguire più volte senza problemi.
alter table public.persone add column if not exists video_premio text;

update public.persone set video_premio = 'Video_figli_montaggio_finale.mp4'
 where tipo = 'bimbo' and nome ilike 'dolce attesa%';

select id, nome, eta, video_premio from public.persone where tipo = 'bimbo' order by video_premio nulls first, eta;
