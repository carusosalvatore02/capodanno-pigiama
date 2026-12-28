-- Spese della festa: ognuno carica la foto dello scontrino, l'app legge il totale
-- e divide le spese tra le famiglie. Tutti vedono tutto; si modifica/elimina solo il proprio (o l'organizzatore).

create table if not exists public.scontrini (
  id uuid primary key default gen_random_uuid(),
  autore_id uuid not null references public.persone(id) on delete cascade,
  famiglia_id uuid not null references public.famiglie(id) on delete cascade,
  importo numeric(10,2) not null check (importo > 0 and importo < 100000),
  descrizione text check (descrizione is null or char_length(descrizione) <= 80),
  path text,
  creata_il timestamptz not null default now()
);
alter table public.scontrini enable row level security;

drop policy if exists scontrini_lettura on public.scontrini;
create policy scontrini_lettura on public.scontrini for select to authenticated
  using (mio_id() is not null or is_admin());
drop policy if exists scontrini_nuovo on public.scontrini;
create policy scontrini_nuovo on public.scontrini for insert to authenticated
  with check ((autore_id = mio_id() and famiglia_id = mia_famiglia()) or is_admin());
drop policy if exists scontrini_modifica on public.scontrini;
create policy scontrini_modifica on public.scontrini for update to authenticated
  using (autore_id = mio_id() or is_admin())
  with check (autore_id = mio_id() or is_admin());
drop policy if exists scontrini_elimina on public.scontrini;
create policy scontrini_elimina on public.scontrini for delete to authenticated
  using (autore_id = mio_id() or is_admin());

-- foto degli scontrini (spazio privato: si vedono solo dall'app)
insert into storage.buckets (id, name, public) values ('scontrini', 'scontrini', false)
  on conflict (id) do nothing;
drop policy if exists scontrini_file_lettura on storage.objects;
create policy scontrini_file_lettura on storage.objects for select to authenticated
  using (bucket_id = 'scontrini' and (mio_id() is not null or is_admin()));
drop policy if exists scontrini_file_caricamento on storage.objects;
create policy scontrini_file_caricamento on storage.objects for insert to authenticated
  with check (bucket_id = 'scontrini' and (mio_id() is not null or is_admin()));
drop policy if exists scontrini_file_eliminazione on storage.objects;
create policy scontrini_file_eliminazione on storage.objects for delete to authenticated
  using (bucket_id = 'scontrini' and (owner_id = (auth.uid())::text or is_admin()));

-- aggiornamento in diretta sui telefoni
do $$ begin
  alter publication supabase_realtime add table public.scontrini;
exception when duplicate_object then null; end $$;
