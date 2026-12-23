import { expect, type Page } from '@playwright/test'
import { newFolder, outside, picture, start, test, toFiles } from './app'
import { createFake, discussion, link, people, sha, type Files } from './fake-gitlab'

/** Every file of one folder, with the type its icon must show. */
const types: Record<string, string> = {
  'worker.go': 'go', 'worker_test.go': 'go', 'go.mod': 'go', 'go.sum': 'go', 'retry.ts': 'typescript', 'types.d.ts': 'typescript', 'retry.test.ts': 'test-typescript',
  'list.tsx': 'react-typescript', 'list.test.tsx': 'test-react', 'old.jsx': 'react', 'build.mjs': 'javascript', 'build.test.js': 'test-javascript', 'package.json': 'json', 'package-lock.json': 'lock',
  'ci.yml': 'yaml', 'app.toml': 'toml', 'README.MD': 'markdown', 'page.css': 'css', 'page.html': 'html', 'step.sql': 'sql', 'run.sh': 'shell', 'count.py': 'python', 'count.rs': 'rust', 'Parcel.java': 'java',
  Dockerfile: 'docker', 'parcel.proto': 'protobuf', 'logo.svg': 'image', LICENSE: 'file', 'notes.xyz': 'file',
}
const files: Files = Object.fromEntries(Object.keys(types).map((name) => [`src/${name}`, { old: 'one\n', new: 'two\n' }]))
files['README.md'] = { old: 'one\n', new: 'two\n' }

const tree = (page: Page) => page.getByRole('tree', { name: 'File tree' })
const row = (page: Page, path: string) => tree(page).locator(`[data-path="${path}"]`)
const openTree = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
  await toFiles(page)
  await page.getByRole('button', { name: 'File tree', exact: true }).click()
  await expect(tree(page)).toBeVisible()
}

test('Icons for known types: each row has its icon, the same name for a screen reader, and names stay aligned', async () => {
  const order = `<!-- cairn:v1 head=${sha('head')} -->\n1. **high** \`src/worker.go\`: The worker sends a parcel again.\n2. **medium** \`src/retry.ts\`: The wait grows.\n<!-- /cairn -->`
  const fake = createFake(files, order)
  fake.change((s) => s.discussions.push(discussion(people.sam, 'Twice?', fake.position('src/worker.go', { new_line: 1 }))))
  const { app, page } = await start(newFolder(), fake)
  await openTree(page)
  const read = await tree(page).locator('.file').evaluateAll((rows) => rows.map((e) => {
    const [icon, name] = ['.file-icon', '.name'].map((s) => e.querySelector(s)!)
    const [i, n] = [icon, name].map((part) => part.getBoundingClientRect())
    return {
      path: e.getAttribute('data-path')!, type: icon.getAttribute('data-type'), drawing: getComputedStyle(icon).backgroundImage,
      size: [i.width, i.height], gap: n.left - i.right, left: n.left, level: (i.top + i.height / 2) - (n.top + n.height / 2),
    }
  }))
  expect(Object.fromEntries(read.filter((r) => r.path.startsWith('src/')).map((r) => [r.path.slice(4), r.type]))).toEqual(types)
  for (const r of read) {
    expect(r.drawing, r.path).toMatch(/^url\("data:image\/svg\+xml/)
    expect(r.size, r.path).toEqual([16, 16])
    expect(r.gap, r.path).toBeCloseTo(8, 0)
    expect(Math.abs(r.level), r.path).toBeLessThanOrEqual(1)
  }
  // One drawing per type, and only the files of one type share it.
  expect(new Set(read.map((r) => r.drawing)).size).toBe(new Set(Object.values(types)).size)
  expect(new Set(read.filter((r) => r.path.startsWith('src/')).map((r) => r.left)).size).toBe(1)
  // Without an order step a row says "not explained", as before. The icon adds nothing.
  await expect(tree(page).getByRole('treeitem', { name: 'Not viewed, 1 worker.go Open threads: 1 high', exact: true })).toHaveCount(1)
  await expect(tree(page).getByRole('treeitem', { name: 'Not viewed, 2 retry.ts medium', exact: true })).toHaveCount(1)
  await expect(tree(page).getByRole('treeitem', { name: /^Not viewed, \d+ (ci\.yml|Dockerfile|LICENSE) not explained$/ })).toHaveCount(3)
  await expect(tree(page).locator('.folder-row .file-icon')).toHaveCount(0)
  await row(page, 'src/worker.go').click()
  await expect(row(page, 'src/worker.go')).toHaveAttribute('aria-current', 'page')
  await picture(page, 'file-type-icons-current')
  expect(await outside(app)).toEqual([])
  expect(fake.writes()).toEqual([])
})

for (const theme of ['Black', 'Light', 'Lavender']) {
  test(`Readable icons in ${theme}: on a plain and on a hovered row`, async () => {
    const { page } = await start(newFolder(), createFake(files), { CAIRN_HEIGHT: '1500' })
    if (theme !== 'Black') {
      await page.locator('.band').getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
      await page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
    }
    await openTree(page)
    await page.mouse.move(900, 5)
    await picture(page, `file-type-icons-${theme === 'Black' ? 'oled' : theme.toLowerCase()}`)
    /** The part of the icon's square that reaches 3:1 against the row, from the pixels on the screen. */
    const clear = async (path: string) => {
      const shot = await row(page, path).locator('.file-icon').screenshot()
      return page.evaluate(async (png) => {
        const image = new Image()
        image.src = `data:image/png;base64,${png}`
        await image.decode()
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
        const paint = canvas.getContext('2d')!
        paint.drawImage(image, 0, 0)
        const { data } = paint.getImageData(0, 0, image.width, image.height)
        const light = (at: number) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => {
          const x = data[at + i] / 255
          return sum + part * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
        }, 0.05)
        // No drawing reaches the corner.
        const ground = light(0)
        let clear = 0
        for (let at = 0; at < data.length; at += 4) if (Math.max(light(at), ground) / Math.min(light(at), ground) >= 3) clear++
        return clear / (data.length / 4)
      }, shot.toString('base64'))
    }
    const faint: string[] = []
    for (const path of Object.keys(types).map((name) => `src/${name}`)) {
      await page.mouse.move(900, 5)
      const plain = await clear(path)
      await row(page, path).hover()
      const hovered = await clear(path)
      if (Math.min(plain, hovered) < 0.08) faint.push(`${path}: ${plain.toFixed(2)} plain, ${hovered.toFixed(2)} hovered`)
    }
    expect(faint).toEqual([])
  })
}
