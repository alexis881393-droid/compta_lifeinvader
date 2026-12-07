// Supabase exige un email valide (le domaine est verifie) : on en fabrique un a partir du pseudo.
// Aucun mail n'est jamais envoye (Confirm email desactive).
export const cleanPseudo = (v) => v.trim().toLowerCase()
export const validPseudo = (v) => /^[a-z0-9._-]{3,20}$/.test(cleanPseudo(v))
export const pseudoToEmail = (v) => `mdt-li.${cleanPseudo(v)}@gmail.com`
