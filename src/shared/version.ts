/** Which cairn this is, as scripts/version.mjs found it at the build. Only a build of a version tag has no commit. */
export type Build = { version: string; commit?: string; changed?: boolean }

/** The name of a build, and what it is: the tag, or the commit when it is anything else. */
export function versionText({ version, commit, changed }: Build) {
  if (commit === undefined) return { name: `v${version}`, note: 'A release of cairn.' }
  return { name: commit ? `Commit ${commit}` : 'Unknown commit', note: `Not a release. Made from the code of ${version}${changed ? ', with changes that are not in a commit' : ''}.` }
}
