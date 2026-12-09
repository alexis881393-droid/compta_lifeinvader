-- ============================================================
--  REMISE A ZERO DE LA COMPTA (IRREVERSIBLE)
--  A lancer a la main dans le SQL Editor de Supabase, une seule fois.
--
--  Efface :
--    * toutes les lignes de facturation et commandes (y compris supprimees)
--    * les parts de CA des employes et l'historique des modifications
--    * les charges
--    * l'historique des paiements d'abonnement (les abonnements en cours restent actifs)
--    * toutes les semaines archivees
--  Garde : employes, scores sociaux, services, partenaires, abonnes et leurs abonnements,
--          contenu de la tablette.
--  La nouvelle semaine de compta demarre au moment du lancement.
-- ============================================================

do $$
declare
  t text;
  lst text := '';
begin
  foreach t in array array['ca_entries', 'invoice_log', 'invoices', 'charges', 'sub_payments', 'weeks'] loop
    if to_regclass('public.' || t) is not null then
      lst := lst || case when lst = '' then '' else ', ' end || 'public.' || t;
    end if;
  end loop;
  if lst <> '' then
    execute 'truncate ' || lst || ' restart identity';
  end if;
end $$;

insert into public.app_settings (key, value) values ('compta_start', to_jsonb(now()))
on conflict (key) do update set value = excluded.value;

notify pgrst, 'reload schema';
