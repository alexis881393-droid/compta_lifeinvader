export default function Soon({ title, text }) {
  return (
    <>
      <header className="page-title">
        <span className="kicker">Bientôt</span>
        <h1>{title}</h1>
      </header>
      <div className="empty">
        <strong>Cette page est en préparation.</strong>
        <p>{text}</p>
      </div>
    </>
  )
}
