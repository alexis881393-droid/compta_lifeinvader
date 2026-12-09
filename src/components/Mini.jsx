export default function Mini({ icon: Ico, label, value, accent, hint }) {
  return (
    <div className={`mini spot${accent ? ' accent' : ''}`}>
      <span className="tile"><Ico size={20} weight="duotone" /></span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        {hint && <em className="mini-hint">{hint}</em>}
      </div>
    </div>
  )
}
