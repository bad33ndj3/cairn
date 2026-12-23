/** An invented merge request of 300 files, as after a rename by an agent. 4 of the 240 handlers and 1 of the 6 routes are not like the others. */
import { sha, type Files } from './fake-gitlab'

const two = (n: number) => String(n).padStart(2, '0')
const list = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i + 1))

const call = { old: 'return send(parcel)', new: 'return offer(parcel, parcel.attempts + 1)', odd: 'return offer(parcel, 1)' }
export const handler = (name: string, v: keyof typeof call) =>
  `import { ${v === 'old' ? 'send' : 'offer'} } from '../delivery/courier'\n\n// ${name}\nexport async function handle(parcel: Parcel) {\n  check(parcel, '${name}')\n  ${call[v]}\n}\n`
const route = (n: number, v: 'old' | 'new' | 'odd') =>
  `import { find } from '../parcels/store'\n\n// Route ${n}\nexport async function route${two(n)}(request: Request) {\n${v === 'odd' ? '' : '  if (!allowed(request)) return refuse(403)\n'}  const parcel = await find(${n})\n  log(${n})\n  ${v === 'old' ? 'await send(parcel)' : 'await offer(parcel, parcel.attempts + 1)'}\n}\n`

export const handlers = ['src/depots', 'src/labels', 'src/returns', 'src/tracking', 'src/billing', 'src/notify', 'web/screens', 'src/search'].flatMap((folder) => list(30, (n) => `${folder}/handler-${two(n)}.ts`))
export const oddHandlers = [37, 101, 166, 229].map((n) => handlers[n - 1])
export const routes = list(6, (n) => `src/api/route-${two(n)}.ts`)
export const oddRoute = routes[3]
const adapters = list(20, (n) => `src/couriers/adapters/adapter-${two(n)}.ts`)
const clients = list(8, (n) => `src/generated/client-${two(n)}.ts`)
const cases = list(7, (n) => `tests/handlers/handler-${two(n)}.test.ts`)
const work = list(19, (n) => `src/delivery/part-${two(n)}.ts`)

const body = (n: number) => list(20, (i) => `courierLine${n}(${i})`).join('\n') + '\n'
const client = (v: number) => list(30, (i) => `export const call${i} = '/v${i % 5 ? 1 : v}/parcels/${i}'`).join('\n') + '\n'
const spec = (n: number, names: string[]) => `describe('handler ${n}', () => {\n${names.map((name) => `  it('${name}', () => expect(run()).toBe('${name}'))\n`).join('')}})\n`

export const threeHundred: Files = {
  ...Object.fromEntries(work.map((path, i) => [path, { old: `part(${i})\nwait(${i})\n`, new: `part(${i})\nretry(${i}, '${path}')\n` }])),
  ...Object.fromEntries(routes.map((path, i) => [path, { old: route(i + 1, 'old'), new: route(i + 1, path === oddRoute ? 'odd' : 'new') }])),
  ...Object.fromEntries(handlers.map((path) => [path, { old: handler(path, 'old'), new: handler(path, oddHandlers.includes(path) ? 'odd' : 'new') }])),
  ...Object.fromEntries(adapters.map((path, i) => [path, { from: path.replace('src/couriers/', 'src/'), old: body(i), new: body(i) }])),
  ...Object.fromEntries(cases.map((path, i) => [path, { old: spec(i, ['sends']), new: spec(i, ['offers', 'passes the attempt']) }])),
  ...Object.fromEntries(clients.map((path) => [path, { old: client(1), new: client(2), generated: true }])),
}
if (Object.keys(threeHundred).length !== 300) throw new Error(`The sample has ${Object.keys(threeHundred).length} files`)

export const steps = (parts: [string, string[]][]) =>
  `<!-- cairn:v2 head=${sha('head')} -->\n${parts.map(([title, paths]) => `### ${title}\n${paths.map((path) => `1. **low** \`${path}\``).join('\n')}`).join('\n')}\n<!-- /cairn -->`
export const order = steps([
  ['The retry: Check that a parcel is never sent twice.', work],
  ['Routes: The same rename in every route.', routes],
  ['Handlers: The same rename in 240 handlers.', handlers],
  ['Moved adapters: Only moved.', adapters],
  ['Handler tests: One new case each.', cases],
  ['Generated: Made by the API tool.', clients],
])
