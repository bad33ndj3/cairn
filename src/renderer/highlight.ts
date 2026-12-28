import { createCssVariablesTheme, createHighlighterCore, type HighlighterCore, type LanguageRegistration, type ThemedToken } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { lookup } from '../shared/table'

const languages: Record<string, () => Promise<{ default: LanguageRegistration[] }>> = {
  bash: () => import('shiki/langs/bash.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
  docker: () => import('shiki/langs/docker.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
}
const other: Record<string, string> = { sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash', js: 'javascript', jsx: 'tsx', ts: 'typescript', yml: 'yaml', py: 'python', rs: 'rust', md: 'markdown', dockerfile: 'docker', jsonc: 'json', golang: 'go' }

let core: Promise<HighlighterCore> | undefined
const longest = 100_000

const nameOf = (language: string) => lookup(other, language.toLowerCase()) ?? language.toLowerCase()
/** A language that has colors here, that becomes a diagram, or that says that it has no language. */
export const knows = (language: string) => /^(mermaid|text|txt|plaintext)$/i.test(language) || Object.hasOwn(languages, nameOf(language))

/** The same text in pieces with a color. Undefined for a language we do not know. */
export async function highlight(code: string, language: string): Promise<ThemedToken[][] | undefined> {
  const name = nameOf(language)
  if (!Object.hasOwn(languages, name) || code.length > longest) return
  core ??= createHighlighterCore({ themes: [createCssVariablesTheme({ variablePrefix: '--shiki-' })], langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) })
  const c = await core
  await c.loadLanguage(await languages[name]())
  return c.codeToTokensBase(code, { lang: name, theme: 'css-variables', tokenizeMaxLineLength: 2000 })
}
