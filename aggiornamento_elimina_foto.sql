-- Capodanno in Pigiama · cancellazione di foto e selfie dal telefono
-- Chi ha caricato una foto/un selfie può eliminarlo; l'organizzatore può eliminare tutto.
-- Si può eseguire più volte senza problemi.

-- tabelle
drop policy if exists ricordi_elimina on public.ricordi;
create policy ricordi_elimina on public.ricordi for delete to authenticated
  using (autore_id = public.mio_id() or public.is_admin());

drop policy if exists selfie_elimina on public.selfie;
create policy selfie_elimina on public.selfie for delete to authenticated
  using (autore_id = public.mio_id() or public.is_admin());

-- file
drop policy if exists ricordi_file_eliminazione on storage.objects;
create policy ricordi_file_eliminazione on storage.objects for delete to authenticated
  using (bucket_id = 'ricordi' and (owner_id = auth.uid()::text or public.is_admin()));

drop policy if exists selfie_file_eliminazione on storage.objects;
create policy selfie_file_eliminazione on storage.objects for delete to authenticated
  using (bucket_id = 'selfie' and (owner_id = auth.uid()::text or public.is_admin()));
