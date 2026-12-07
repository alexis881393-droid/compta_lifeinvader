export default function Soon({ title, text }) {
  return (
    <>
      <h1>{title}</h1>
      <div className="card empty">
        <strong>Prochaine étape</strong>
        <p>{text}</p>
      </div>
    </>
  )
}
