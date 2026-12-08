import {
  FolderSimple, Article, ImageSquare, FileText, LinkSimple, CheckSquare, Plus, Trash,
  UsersThree, PencilSimple, CaretLeft, UploadSimple, X, ArrowUpRight,
} from '@phosphor-icons/react'

const MAP = {
  folder: FolderSimple, text: Article, image: ImageSquare, file: FileText, link: LinkSimple, task: CheckSquare,
  plus: Plus, trash: Trash, users: UsersThree, edit: PencilSimple, back: CaretLeft, upload: UploadSimple,
  close: X, go: ArrowUpRight,
}

export default function Icon({ name, size = 18, weight = 'regular' }) {
  const C = MAP[name]
  return C ? <C size={size} weight={weight} aria-hidden /> : null
}
