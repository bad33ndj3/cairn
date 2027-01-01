// Takes the parts that cairn uses from what GitHub publishes about its API, and writes them to tests/github-api.json and tests/github-schema.graphql.
// The fake GitHub (tests/fake-github.ts) checks every request and every answer against these two files.
// Run it by hand, with a network: node scripts/github-api.mjs. It needs no login. No test runs it.
// A new address or field for cairn? Add it to `requests` or `types` below, and run it again. The diff shows what GitHub changed since the last time.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { Kind, assertValidSchema, buildASTSchema, parse, print } from 'graphql'

/** The version of the REST API that cairn asks for in `X-GitHub-Api-Version`: https://docs.github.com/en/rest/about-the-rest-api/api-versions */
const version = '2026-03-10'
const rest = { repository: 'github/rest-api-description', path: `descriptions/api.github.com/api.github.com.${version}.json`, licence: 'LICENSE.md' }
const graphql = { repository: 'github/docs', path: 'src/graphql/data/fpt/schema.docs.graphql', licence: 'LICENSE-CODE' }

const file = 'sha filename previous_filename status additions deletions changes patch'
const commit = 'sha commit { message author { name date } } author { login avatar_url }'
const comment = 'id node_id body path line side start_line start_side subject_type commit_id original_commit_id pull_request_review_id in_reply_to_id user { login } created_at html_url'
const pull = '/repos/{owner}/{repo}/pulls/{pull_number}'
/** Every REST request of cairn, with the fields of the answer that it reads. `null`: the answer is not JSON. */
export const requests = {
  'GET /user': 'id login name avatar_url html_url type',
  'GET /user/installations': 'total_count installations { id account { login } repository_selection suspended_at html_url }',
  // Only the measurements ask this one, to know where cairn is added.
  'GET /user/installations/{installation_id}/repositories': 'total_count repositories { full_name private }',
  'POST /credentials/revoke': '',
  [`GET ${pull}`]: 'node_id number title body state draft merged user { login } html_url created_at updated_at head { sha ref } base { sha ref repo { full_name private archived } } mergeable mergeable_state commits changed_files additions deletions',
  [`GET ${pull}/files`]: file,
  [`GET ${pull}/commits`]: commit,
  'GET /repos/{owner}/{repo}/compare/{basehead}': `status ahead_by behind_by total_commits merge_base_commit { sha } commits { ${commit} } files { ${file} }`,
  // One text, as it is in the repository (`application/vnd.github.raw+json`).
  'GET /repos/{owner}/{repo}/contents/{path}': null,
  'GET /repos/{owner}/{repo}/actions/runs': 'total_count workflow_runs { id name head_sha status conclusion event created_at run_started_at run_number html_url workflow_id check_suite_id }',
  'GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs': 'total_count jobs { id run_id name workflow_name status conclusion started_at completed_at html_url }',
  'GET /repos/{owner}/{repo}/actions/jobs/{job_id}/logs': null,
  [`POST ${pull}/comments`]: comment,
  [`POST ${pull}/comments/{comment_id}/replies`]: comment,
  'POST /repos/{owner}/{repo}/issues/{issue_number}/comments': 'id node_id body user { login } created_at html_url',
  [`POST ${pull}/reviews`]: 'id node_id body state commit_id user { login } submitted_at html_url',
}

const list = 'nodes pageInfo totalCount'
/** Every GraphQL type of cairn, with the fields that it reads. For a union and an enum: the members. Empty: all of it. What a question sends (an `input`) comes along whole. */
export const types = {
  Query: 'id viewer node repository search rateLimit',
  Mutation: 'addPullRequestReview addPullRequestReviewThread addPullRequestReviewThreadReply submitPullRequestReview deletePullRequestReview resolveReviewThread unresolveReviewThread',
  AddPullRequestReviewPayload: 'pullRequestReview',
  AddPullRequestReviewThreadPayload: 'thread',
  AddPullRequestReviewThreadReplyPayload: 'comment',
  SubmitPullRequestReviewPayload: 'pullRequestReview',
  DeletePullRequestReviewPayload: 'pullRequestReview',
  ResolveReviewThreadPayload: 'thread',
  UnresolveReviewThreadPayload: 'thread',
  RateLimit: 'cost limit remaining used resetAt nodeCount',
  PageInfo: 'hasNextPage endCursor',
  Node: 'id',
  Actor: 'login avatarUrl url',
  User: 'id databaseId login name avatarUrl url',
  Bot: 'id login avatarUrl url',
  Mannequin: 'id login avatarUrl url',
  // cairn never asks the name of a team: that can need a permission of the organisation.
  Team: 'id',
  Repository: 'id databaseId nameWithOwner isPrivate isArchived url viewerPermission pullRequest object',
  PullRequest: 'id databaseId number title body url state isDraft author createdAt updatedAt baseRefName headRefName baseRefOid headRefOid mergeable mergeStateStatus reviewDecision viewerLatestReview viewerDidAuthor changedFiles additions deletions commits comments reviews reviewThreads reviewRequests timelineItems statusCheckRollup repository',
  PullRequestCommitConnection: list,
  PullRequestCommit: 'id commit',
  GitObject: 'id oid',
  Commit: 'id oid message messageHeadline authoredDate committedDate author statusCheckRollup url',
  GitActor: 'name date user',
  Blob: 'id oid text isBinary isTruncated byteSize',
  StatusCheckRollup: 'id state contexts',
  StatusCheckRollupContextConnection: list,
  StatusCheckRollupContext: 'CheckRun StatusContext',
  CheckRun: 'id databaseId name status conclusion startedAt completedAt title summary detailsUrl url isRequired checkSuite',
  CheckSuite: 'id databaseId app workflowRun',
  App: 'id name slug',
  WorkflowRun: 'id databaseId runNumber event createdAt url workflow',
  Workflow: 'id name',
  StatusContext: 'id context state description targetUrl createdAt isRequired',
  PullRequestReviewConnection: list,
  PullRequestReview: 'id databaseId author body state createdAt submittedAt commit url comments viewerDidAuthor',
  PullRequestReviewCommentConnection: list,
  PullRequestReviewComment: 'id databaseId author body createdAt updatedAt url path line originalLine outdated state subjectType diffHunk commit originalCommit replyTo pullRequestReview',
  PullRequestReviewThreadConnection: list,
  PullRequestReviewThread: 'id isResolved isOutdated path line startLine originalLine originalStartLine diffSide startDiffSide subjectType viewerCanResolve viewerCanUnresolve viewerCanReply resolvedBy comments',
  IssueCommentConnection: list,
  IssueComment: 'id databaseId author body createdAt updatedAt url',
  ReviewRequestConnection: list,
  ReviewRequest: 'id asCodeOwner requestedReviewer',
  RequestedReviewer: 'Bot Mannequin Team User',
  PullRequestTimelineItemsConnection: list,
  PullRequestTimelineItems: 'HeadRefForcePushedEvent',
  PullRequestTimelineItemsItemType: 'HEAD_REF_FORCE_PUSHED_EVENT',
  HeadRefForcePushedEvent: 'id actor createdAt beforeCommit afterCommit',
  SearchResultItemConnection: 'issueCount nodes pageInfo',
  SearchResultItem: 'PullRequest',
}

const stop = (message) => {
  throw new Error(`${message}. Look at the description of GitHub, and change scripts/github-api.mjs.`)
}

/** What the fake can check, and what says nothing about a value. Anything else stops the script, so a new kind of rule is not missed. */
const checked = ['type', 'nullable', 'enum', 'properties', 'required', 'items', 'oneOf', 'anyOf', 'minItems', 'maxItems']
const said = ['title', 'description', 'example', 'examples', 'default', 'format', 'deprecated', 'readOnly', 'externalDocs', 'discriminator', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'uniqueItems', 'additionalProperties', 'x-github']

/** The REST part: for each request its parameters, what it sends, and its answers by status. */
export function restParts(description) {
  const follow = (value) => (value?.$ref ? follow(value.$ref.split('/').slice(1).reduce((at, key) => at[key], description)) : value)
  /** `wanted` is a list of fields as in GraphQL. Without it, everything stays. */
  const shape = (value, wanted, where) => {
    const schema = follow(value)
    for (const key of Object.keys(schema)) if (![...checked, ...said, 'allOf'].includes(key)) stop(`${where}: the fake cannot check "${key}"`)
    if (schema.allOf) {
      // All of these parts together are one thing.
      const all = schema.allOf.map(follow)
      const whole = { type: 'object', properties: Object.assign({}, ...all.map((part) => part.properties)), required: all.flatMap((part) => part.required ?? []) }
      return { ...shape(all.length === 1 ? all[0] : whole, wanted, where), ...(schema.nullable && { nullable: true }) }
    }
    const small = Object.fromEntries(checked.filter((key) => key in schema).map((key) => [key, schema[key]]))
    for (const key of ['oneOf', 'anyOf']) {
      if (!small[key]) continue
      // Of a choice, such as a user or a company, only what has the wanted fields stays.
      const fits = small[key].filter((option) => !wanted || wanted.every((field) => follow(option).properties?.[field.name.value]))
      if (!fits.length) stop(`${where}: no choice has all of these fields`)
      const options = [...new Set(fits.map((option) => JSON.stringify(shape(option, wanted, where))))].map((text) => JSON.parse(text))
      if (options.length === 1) return { ...options[0], ...(small.nullable && { nullable: true }) }
      return { anyOf: options, ...(small.nullable && { nullable: true }) }
    }
    if (small.items) small.items = shape(small.items, wanted, `${where}[]`)
    if (small.properties) {
      const names = wanted?.map((field) => field.name.value) ?? Object.keys(small.properties)
      for (const name of names) if (!small.properties[name]) stop(`${where}: GitHub has no field "${name}"`)
      const deeper = (name) => wanted?.find((field) => field.name.value === name).selectionSet?.selections
      for (const name of names) if (wanted && !deeper(name) && holds(small.properties[name])) stop(`${where}: say which fields of "${name}" cairn reads`)
      small.required = (small.required ?? []).filter((name) => names.includes(name))
      small.properties = Object.fromEntries(names.map((name) => [name, shape(small.properties[name], deeper(name), `${where}.${name}`)]))
    } else if (wanted?.length && !small.items) stop(`${where}: no fields here`)
    return small
  }
  const holds = (value) => {
    const schema = follow(value)
    return !!(schema.properties || schema.allOf || schema.oneOf || schema.anyOf || (schema.items && holds(schema.items)))
  }
  return Object.fromEntries(Object.entries(requests).map(([name, fields]) => {
    const [method, path] = name.split(' ')
    const known = description.paths[path]?.[method.toLowerCase()] ?? stop(`GitHub has no ${name}`)
    const wanted = fields ? parse(`{ ${fields} }`).definitions[0].selectionSet.selections : undefined
    const parameters = [...(description.paths[path].parameters ?? []), ...(known.parameters ?? [])].map(follow).map((p) => ({ name: p.name, in: p.in, ...(p.required && { required: true }), ...shape(p.schema, undefined, `${name} ${p.name}`) }))
    const json = (of) => follow(of)?.content?.['application/json']?.schema
    const answers = Object.fromEntries(Object.entries(known.responses).map(([status, answer]) => {
      const good = status.startsWith('2')
      const schema = good && fields === null ? undefined : json(answer)
      return [status, schema ? shape(schema, good ? wanted : undefined, `${name} ${status}`) : null]
    }))
    return [name, { parameters, ...(json(known.requestBody) && { body: shape(json(known.requestBody), undefined, `${name} body`) }), answers }]
  }))
}

/** The GraphQL part: the types and fields from `types`, and everything that a question can send with them. */
export function schemaParts(text) {
  const all = new Map(parse(text).definitions.filter((d) => d.name && d.kind !== Kind.DIRECTIVE_DEFINITION).map((d) => [d.name.value, d]))
  const parts = new Map()
  const typeOf = (type) => (type.kind === Kind.NAMED_TYPE ? type.name.value : typeOf(type.type))
  const plain = (node) => ({ ...node, description: undefined, directives: [] })
  const input = (value) => ({ ...plain(value), type: need(value.type) })
  const need = (type) => {
    const name = typeOf(type)
    if (['ID', 'String', 'Int', 'Float', 'Boolean'].includes(name) || parts.has(name)) return type
    const found = all.get(name) ?? stop(`GitHub has no type ${name}`)
    if (types[name] === undefined && ![Kind.SCALAR_TYPE_DEFINITION, Kind.ENUM_TYPE_DEFINITION, Kind.INPUT_OBJECT_TYPE_DEFINITION].includes(found.kind)) stop(`${name} is reached, and is not in the list of types`)
    const wanted = types[name]?.split(' ')
    const chosen = (members, of = (m) => m.name.value) => {
      if (!wanted) return members
      for (const one of wanted) if (!members.some((m) => of(m) === one)) stop(`GitHub has no ${name}.${one}`)
      return members.filter((m) => wanted.includes(of(m)))
    }
    const part = plain(found)
    parts.set(name, part)
    if (found.kind === Kind.INPUT_OBJECT_TYPE_DEFINITION) part.fields = found.fields.map(input)
    else if (found.kind === Kind.ENUM_TYPE_DEFINITION) part.values = chosen(found.values).map(plain)
    else if (found.kind === Kind.UNION_TYPE_DEFINITION) {
      part.types = chosen(found.types)
      part.types.forEach(need)
    } else if (found.fields) {
      part.interfaces = (found.interfaces ?? []).filter((i) => types[i.name.value] !== undefined)
      part.fields = chosen(found.fields).map((field) => ({ ...input(field), arguments: (field.arguments ?? []).map(input) }))
    }
    return type
  }
  for (const name of Object.keys(types)) need({ kind: Kind.NAMED_TYPE, name: { kind: Kind.NAME, value: name } })
  const document = { kind: Kind.DOCUMENT, definitions: [...parts.keys()].sort().map((name) => parts.get(name)) }
  // An interface without a type that has it, or a type without a field of its interface, stops here.
  assertValidSchema(buildASTSchema(document))
  return print(document) + '\n'
}

/** A general name: GitHub only has to know that a program asks. */
const get = async (url) => {
  const answer = await fetch(url, { headers: { 'User-Agent': 'github-api-parts' } })
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for ${url}. Nothing is written.`)
  return answer
}

/** The newest text of a file, with the day that GitHub published it. */
async function published({ repository, path, licence }) {
  const [newest] = await (await get(`https://api.github.com/repos/${repository}/commits?path=${encodeURIComponent(path)}&per_page=1`)).json()
  const raw = async (name) => (await get(`https://raw.githubusercontent.com/${repository}/${newest.sha}/${name}`)).text()
  return {
    text: await raw(path),
    about: { from: `https://github.com/${repository}/blob/${newest.sha}/${path}`, date: newest.commit.committer.date.slice(0, 10), licence: (await raw(licence)).trim() },
  }
}

/** Keeps the date of the first time that these parts were like this. So a second run changes nothing, also when GitHub changed something else. */
function save(path, next, partsOf) {
  const old = existsSync(path) ? readFileSync(path, 'utf8') : undefined
  const same = old !== undefined && partsOf(old) === partsOf(next)
  if (!same) writeFileSync(path, next)
  console.log(`${path}: ${same ? 'nothing changed' : `written, ${Buffer.byteLength(next)} bytes`}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const short = 'Only the parts that cairn uses, without the explanations. Made by scripts/github-api.mjs. Do not change it by hand.'
  const [r, g] = [await published(rest), await published(graphql)]
  const api = { about: short, version, ...r.about, licence: r.about.licence.split('\n'), requests: restParts(JSON.parse(r.text)) }
  // One line for each request, so a diff names what changed and the file stays small.
  const lines = Object.entries(api.requests).map(([name, request]) => `    ${JSON.stringify(name)}: ${JSON.stringify(request)}`)
  const head = JSON.stringify({ ...api, requests: undefined }, null, 2).slice(0, -2)
  save('tests/github-api.json', `${head},\n  "requests": {\n${lines.join(',\n')}\n  }\n}\n`, (text) => JSON.stringify([JSON.parse(text).version, JSON.parse(text).requests]))
  const notes = [short, `From: ${g.about.from}`, `Date: ${g.about.date}`, 'Licence: github/docs has two, MIT for its code and CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) for its texts. It does not say which one this file has, so both are named here.', '', ...g.about.licence.split('\n')]
  save('tests/github-schema.graphql', notes.map((line) => `# ${line}`.trimEnd()).join('\n') + '\n\n' + schemaParts(g.text), (text) => text.replace(/^#.*\n/gm, ''))
}
