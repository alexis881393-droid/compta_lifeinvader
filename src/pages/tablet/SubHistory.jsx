import { useCallback, useEffect, useState } from 'react'
import { Gift, CurrencyDollar, ArrowCounterClockwise, LockSimple } from '@phosphor-icons/react'
import { supabase } from '../../lib/supabase'
import { money } from '../../lib/perms'
import { bouquetOf, periodOf } from '../../lib/bouquets'
import { askText, notify } from '../../lib/dialog'
import { fmtDayTime } from '../../lib/compta'
import Modal from '../../components/Modal'

const ERR = {
  interdit: "Tu n'as pas accès à cette action.",
  motif_requis: 'Indique le motif.',
  introuvable: 'Cet encaissement n’existe plus.',
  semaine_cloturee: 'Cet encaissement appartient à une semaine clôturée.',
  deja_offert: 'Cet abonnement est déjà offert.',
  deja_paye: 'Cet abonnement est déjà payé.',
  montant_inconnu: 'Montant inconnu pour cet ancien abonnement.',
}
const errOf = (e) => (/Could not find the function|schema cache/.test(e.message)
  ? 'Installe d’abord supabase/correction_abos.sql dans Supabase (SQL Editor).' : ERR[e.message] ?? e.message)
const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
const nameOf = (x) => bouquetOf(x.bouquet)?.label ?? 'Abonnement'
const durOf = (x) => periodOf(x.period)?.label ?? (x.months ? `${x.months} mois` : x.weeks ? `${x.weeks} sem.` : '')
const LOG = { offrir: 'Passé en offert', payer: 'Remis en payé', annuler: 'Encaissement annulé' }

// Historique des abonnements d'un client, avec correction des erreurs d'encaissement
export default function SubHistory({ token, user, onClose, onChange }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('sub_history', { p_token: token, p_user: user.id })
    if (error) setErr(errOf(error))
    else { setD(data); setErr('') }
  }, [token, user.id])
  useEffect(() => { load() }, [load])

  async function fix(p, action) {
    const what = `${nameOf(p)} (${durOf(p)})`
    const end = !p.running ? '' : p.until_after ? `\nNouvelle fin du bouquet : ${fmtDate(p.until_after)}.` : '\nLe client perd ce bouquet.'
    const msg = {
      offrir: `Passer en offert : ${what} ?\n\n${money(p.amount)} sont retirés de la compta. Le client garde son abonnement.`,
      payer: `Remettre en payé : ${what} ?\n\n${money(p.price)} sont ajoutés à la compta.`,
      annuler: `Annuler : ${what} ?\n\n${p.gift ? 'Le cadeau est annulé.' : `${money(p.amount)} sont retirés de la compta.`}${end}`,
    }[action]
    const reason = await askText(msg, { placeholder: 'Motif (obligatoire) : ex. devait être offert', ok: 'Confirmer', danger: action === 'annuler' })
    if (!reason) return
    setBusy(true)
    const { error } = await supabase.rpc('sub_fix', { p_token: token, p_id: p.id, p_action: action, p_reason: reason })
    setBusy(false)
    if (error) notify(errOf(error))
    load()
    onChange()
  }

  return (
    <Modal title={`Abonnements de ${user.display_name || user.username}`} onClose={onClose} wide>
      {err && <p className="msg">{err}</p>}
      {!d && !err && <div className="mini skeleton" />}
      {d && (
        <div className="sh-scroll">
          {!d.payments.length && <p className="muted">Aucun abonnement enregistré.</p>}
          {d.payments.map((p) => (
            <div key={p.id} className="sh-row" style={{ '--c': bouquetOf(p.bouquet)?.color ?? '#e3121a' }}>
              <div className="sh-id">
                <strong>{nameOf(p)} · {durOf(p)}</strong>
                <small>{fmtDayTime(p.created_at)} · par {p.by ?? '—'}</small>
              </div>
              {p.gift ? <span className="tag wait"><Gift size={12} /> Offert</span> : <b className="sh-amount">{money(p.amount)}</b>}
              <div className="sh-act">
                {p.closed ? <span className="tag off"><LockSimple size={12} /> Semaine clôturée</span> : (
                  <>
                    {!p.gift && <button className="btn small ghost" disabled={busy} onClick={() => fix(p, 'offrir')}><Gift size={15} weight="fill" /> Passer en offert</button>}
                    {p.gift && p.price != null && <button className="btn small ghost" disabled={busy} onClick={() => fix(p, 'payer')}><CurrencyDollar size={15} /> Remettre en payé</button>}
                    <button className="btn small ghost" disabled={busy} onClick={() => fix(p, 'annuler')}><ArrowCounterClockwise size={15} /> Annuler</button>
                  </>
                )}
              </div>
            </div>
          ))}
          {d.log.length > 0 && (
            <>
              <h4 className="sh-title">Corrections</h4>
              <ul className="hist">
                {d.log.map((l) => (
                  <li key={l.id} className={l.action === 'annuler' ? 'hist-suppression' : 'hist-modification'}>
                    <div className="hist-head"><b>{LOG[l.action]} : {nameOf(l)} {durOf(l)}</b><span>{fmtDayTime(l.at)} · {l.by ?? '—'}</span></div>
                    <p className="hist-reason">« {l.reason} »</p>
                    <ul className="hist-ch"><li>{money(l.from)} → {money(l.to)}</li></ul>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
