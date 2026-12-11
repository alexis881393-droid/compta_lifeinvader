-- Securite : ferme la table subscribers (plus utilisee par le site) qui etait encore modifiable par n'importe qui.
-- Supabase > SQL Editor > Run. Peut etre relance sans risque.
drop policy if exists "subscribers: tout" on public.subscribers;
revoke all on public.subscribers from anon, authenticated;
revoke insert, update, delete on public.influencers from anon, authenticated;

notify pgrst, 'reload schema';
