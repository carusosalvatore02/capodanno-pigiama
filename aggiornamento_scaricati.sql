-- "Scarica tutto": ricorda per ogni persona quali foto e video ha già scaricato (solo lei vede i suoi)
create table if not exists public.scaricati (
  persona_id uuid not null references public.persone(id) on delete cascade,
  file_key text not null,
  quando timestamptz not null default now(),
  primary key (persona_id, file_key)
);
alter table public.scaricati enable row level security;
drop policy if exists scaricati_miei on public.scaricati;
create policy scaricati_miei on public.scaricati for select to authenticated using (persona_id = mio_id());
drop policy if exists scaricati_nuovo on public.scaricati;
create policy scaricati_nuovo on public.scaricati for insert to authenticated with check (persona_id = mio_id());
drop policy if exists scaricati_modifica on public.scaricati;
create policy scaricati_modifica on public.scaricati for update to authenticated using (persona_id = mio_id()) with check (persona_id = mio_id());
