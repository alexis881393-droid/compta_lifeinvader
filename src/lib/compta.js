// Compta : grille de salaire, calculs de facture et messages d'erreur
export const PAY_GRID = [
  { label: 'Moins de 5 000 SC', max: 4999, pct: 5 },
  { label: '5 000 à 8 000 SC', max: 8000, pct: 7.5 },
  { label: '8 001 à 12 000 SC', max: 12000, pct: 10 },
  { label: '12 001 à 18 000 SC', max: 18000, pct: 15 },
  { label: '18 001 à 20 000 SC', max: 20000, pct: 20 },
  { label: '20 001 à 25 000 SC', max: 25000, pct: 30 },
  { label: 'Plus de 25 000 SC', max: Infinity, pct: 35 },
]
export const gridOf = (score) => PAY_GRID.find((g) => Number(score || 0) <= g.max)

// Meme calcul que invoice_create (SQL)
// unit : prix du service saisi sur la ligne (sinon prix du catalogue)
export function quote(service, partner, followers, unit, count = 1) {
  if (!service) return null
  const n = Math.max(1, Math.floor(Number(count) || 1))
  const qty = (service.per_followers ? Math.floor(Number(followers || 0) / service.per_followers) : 1) * n
  const discount = Number(partner?.discount || 0)
  const price = unit === '' || unit == null ? Number(service.price) : Number(unit)
  const base = price * qty
  const total = Math.round(base * (1 - discount / 100))
  const paid = Math.round((total * service.deposit_pct) / 100)
  return { qty, base, discount, total, paid, remaining: total - paid }
}

const ERRORS = {
  interdit: "Tu n'as pas accès à cette action.",
  service_introuvable: 'Service introuvable ou désactivé.',
  service_requis: 'Ajoute au moins un service.',
  quantite_invalide: 'Le nombre doit être entre 1 et 999.',
  trop_de_services: '20 services maximum par facture.',
  employe_requis: 'Choisis au moins un employé ou « Tout le monde ».',
  motif_requis: 'Indique le motif.',
  introuvable: 'Ligne introuvable (déjà supprimée ?).',
  partenaire_introuvable: 'Partenaire introuvable ou désactivé.',
  abonnes_requis: 'Indique le nombre d’abonnés du compte (au moins une tranche).',
  code_et_nom_requis: 'Le code et le nom sont obligatoires.',
  code_pris: 'Ce code de service existe déjà.',
  nom_requis: 'Le nom est obligatoire.',
  libelle_requis: 'Le libellé est obligatoire.',
  montant_invalide: 'Le montant doit être supérieur à 0.',
  semaine_cloturee: 'Cette facture appartient à une semaine clôturée.',
  deja_validee: 'Cette commande est déjà validée.',
  pas_validee: 'Cette commande n’est pas validée.',
  code_inconnu: 'Code partenaire inconnu.',
}
export function errText(e) {
  if (!e) return ''
  const m = e.message || String(e)
  if (/Could not find the function|schema cache/.test(m)) return 'Installe d’abord supabase/compta.sql puis supabase/facturation2.sql dans Supabase (SQL Editor).'
  return ERRORS[m] || m
}

export const fmtDay = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
export const fmtDayTime = (d) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const weekLabel = (w) => `Semaine du ${w.started_at ? fmtDay(w.started_at) : '…'} au ${fmtDay(w.closed_at)}`
