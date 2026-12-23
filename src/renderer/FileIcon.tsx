import { fileType } from '../shared/file-type'

/** Decoration: the name beside it says the same, so a screen reader does not get it. */
export const FileIcon = ({ path }: { path: string }) => <span className="file-icon" data-type={fileType(path)} aria-hidden />
