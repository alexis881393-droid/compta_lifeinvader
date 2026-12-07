// Badge officiel Lifeinvader : "Life" gras + "invader" fin, rouge brillant
export default function Logo({ size = 'md' }) {
  return (
    <span className={`li-logo li-${size}`}>
      <b>Life</b>invader
    </span>
  )
}
