import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test } from './app'
import { createFake, link, type Fake } from './fake-gitlab'
import { description, sample } from './sample'
import { round, tile } from '../src/shared/height-map'

// The band on top and the status bar at the bottom are the same on every screen.
const band = (page: Page) => page.locator('header.band')
const bar = (page: Page) => page.locator('footer.status-bar')
const css = (page: Page, selector: string, property: string) => page.locator(selector).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p).trim(), property)
const color = (page: Page, token: string) => page.evaluate((t) => {
  const probe = document.createElement('i')
  probe.style.color = `var(--${t})`
  document.body.append(probe)
  const value = getComputedStyle(probe).color
  probe.remove()
  return value
}, token)
const looks = (fake: Fake) => fake.log().filter((l) => l.path.includes('order_by=updated_at')).length
const nextLook = async (page: Page, fake: Fake, seconds = 30) => {
  const before = looks(fake)
  await page.clock.runFor(seconds * 1000)
  await expect.poll(() => looks(fake)).toBe(before + 1)
}
/** Refresh with the sign of the last check around it: its state, its time, and the tooltip. */
const check = (page: Page) => bar(page).locator('.sb-check')
const refresh = (page: Page) => bar(page).getByRole('button', { name: 'Refresh', exact: true })
/** Up to date: the bar has no word about the check. GitLab confirmed the screen, and the tooltip of Refresh has the time. */
const quiet = async (page: Page) => {
  await expect(check(page)).toHaveAttribute('data-check', 'confirmed')
  await expect(check(page)).toHaveAttribute('title', /^Checked at \d\d:\d\d:\d\d\.$/)
  await expect(bar(page)).not.toContainText(/Check|ago|behind/)
  await expect(bar(page).locator('time')).toHaveCount(0)
}
/**
 * The main process stamps a check with the real clock, and the window measures its age with the clock of the test.
 * After the test let time pass, this puts the window's clock back on the real one, as on a real computer.
 */
const sameClock = (page: Page) => page.clock.setSystemTime(Date.now())
/** New words fade in. The clock of a test holds that fade, so a picture needs the words at their end. */
const arrived = async (page: Page) => {
  await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === 'arrive').forEach((a) => a.finish()))
  await page.clock.runFor(100)
  // A hidden window draws only when asked: this first picture takes the old frame, the next one the new.
  await page.screenshot()
}
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
}

test.describe('the frame of every screen', () => {
  test('Window gets another size: the band and the status bar stay at its edges, and the color behind the page is the one of the theme', async () => {
    const { app, page } = await start(newFolder(), createFake(sample, description))
    const behind = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase())
    await expect.poll(behind).toBe('#000000')
    for (const [width, height] of [[1000, 420], [700, 1300], [1440, 600]]) {
      await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(size[0], size[1]), [width, height])
      await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight, document.querySelector('.band')!.getBoundingClientRect().top, document.querySelector('.status-bar')!.getBoundingClientRect().bottom])).toEqual([width, height, 0, height])
    }
    await page.locator('.band').getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: /^Light/ }).click()
    await expect.poll(behind).toBe('#fbfbfa')
  })
  test('Start screen, In a merge request, Pending comments: the same band and bar on every screen', async () => {
    const { page } = await start(newFolder(), createFake(sample, description))
    await test.step('Start screen', async () => {
      await expect(band(page)).toContainText('cairn')
      await expect(band(page).getByRole('searchbox', { name: 'Search, or paste a GitLab link' })).toBeVisible()
      // Refresh stands first, then the account. Nothing else while all is well.
      await quiet(page)
      await expect(bar(page)).toHaveText('Refreshgitlab.com · @robin')
      await expect(refresh(page)).toBeVisible()
      expect((await band(page).boundingBox())!.height).toBe(44)
      expect((await bar(page).boundingBox())!.height).toBe(32)
      expect(await css(page, 'header.band', 'background-color')).toBe(await color(page, 'bg-brand'))
      expect(await css(page, 'header.band', 'color')).toBe(await color(page, 'on-brand'))
      await picture(page, 'frame-start')
    })
    await test.step('Merge request', async () => {
      await open(page)
      await expect(band(page).getByRole('button', { name: 'Merge requests', exact: true })).toBeVisible()
      await expect(band(page)).toContainText('parcels/api!12')
      await expect(band(page).getByRole('button', { name: 'Open in GitLab' })).toBeVisible()
      await expect(band(page).getByRole('searchbox', { name: 'Search files and words' })).toBeVisible()
      await quiet(page)
      await expect(bar(page)).toHaveText('Refreshgitlab.com · @robin')
      expect((await band(page).boundingBox())!.height).toBe(44)
      expect((await bar(page).boundingBox())!.height).toBe(32)
      // The bar sits at the bottom of the window.
      expect((await bar(page).boundingBox())!.y + 32).toBe(await page.evaluate(() => innerHeight))
    })
    await test.step('Pending comments', async () => {
      await page.getByRole('button', { name: 'Write a comment' }).click()
      await page.keyboard.type('Mine')
      await page.keyboard.press('Meta+Enter')
      await expect(page.locator('main .pending')).toBeVisible()
      // At the right end, in short. The tooltip says where the comment is.
      const pending = bar(page).getByText('1 pending comment', { exact: true })
      await expect(pending).toHaveAttribute('title', '1 pending comment, kept on this computer')
      const box = (await pending.boundingBox())!
      expect(Math.round(box.x + box.width)).toBe((await page.evaluate(() => innerWidth)) - 12)
      await picture(page, 'frame-review')
    })
    await test.step('Back on the start screen: the same frame', async () => {
      await band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
      await expect(band(page).getByRole('searchbox', { name: 'Search, or paste a GitLab link' })).toBeVisible()
      await expect(band(page).getByRole('button', { name: 'Open in GitLab' })).toHaveCount(0)
      await expect(bar(page)).not.toContainText('pending')
    })
  })

  test('Places and tabs keep their place, One stroke for icons, and Lines on whole pixels', async () => {
    const { page } = await start(newFolder(), createFake(sample, description))
    const at = (selector: string) => page.locator(selector).evaluateAll((all) => all.map((one) => { const box = one.getBoundingClientRect(); return [box.x, box.y, box.width, box.height] }))
    /** Top and height on whole pixels. The width of a word is what the font makes it. */
    const whole = (boxes: number[][]) => boxes.every(([, y, , height]) => Number.isInteger(y) && Number.isInteger(height))
    /** The same place, to a tenth of a pixel: the layout rounds a word to 1/64 pixel. */
    const still = (now: number[][], then: number[][]) => now.length === then.length && now.flat().every((n, i) => Math.abs(n - then.flat()[i]) < 0.1)
    await test.step('Places', async () => {
      const places = await at('.band-places > button')
      expect(await css(page, '.band-places > [aria-current="page"]', 'font-weight')).toBe('600')
      await band(page).getByRole('button', { name: 'Settings', exact: true }).click()
      await expect(band(page).getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page')
      // The bold word of the current place takes no more room than the plain word did.
      expect(still(await at('.band-places > button'), places)).toBe(true)
      expect(whole(places)).toBe(true)
      await band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
    })
    await test.step('Tabs', async () => {
      await open(page)
      const tabs = page.getByRole('navigation', { name: 'Parts of this merge request' })
      // Commits and Pipelines get their number on the first visit. After that no tab moves.
      for (const name of ['Commits', 'Pipelines']) {
        await tabs.getByRole('button', { name: new RegExp(`^${name}`) }).click()
        await expect(tabs.getByRole('button', { name: new RegExp(`^${name} \\d+$`) })).toHaveAttribute('aria-current', 'page')
      }
      const first = await at('.tabs > .tab')
      for (const name of ['Conversation', 'Files', 'Commits', 'Pipelines']) {
        await tabs.getByRole('button', { name: new RegExp(`^${name}`) }).click()
        await expect(tabs.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-current', 'page')
        expect(still(await at('.tabs > .tab'), first), name).toBe(true)
      }
      // The room for the bold word is not read aloud: every tab keeps its name.
      await expect(tabs.getByRole('button')).toHaveText([/^Conversation \d+ open$/, /^Files \d+$/, /^Commits \d+$/, /^Pipelines \d+$/])
      for (const [i, name] of [/^Conversation \d+ open$/, /^Files \d+$/, /^Commits \d+$/, /^Pipelines \d+$/].entries()) await expect(tabs.getByRole('button').nth(i)).toHaveAccessibleName(name)
      expect(await css(page, '.tab-count', 'font-variant-numeric')).toContain('tabular-nums')
    })
    await test.step('Icons and lines', async () => {
      for (const icon of ['header.band .band-button svg path', 'footer.status-bar svg path', '.copy-button svg path:not(.copy-tick)']) {
        expect(await css(page, icon, 'stroke-width'), icon).toBe('1.5px')
        expect(await css(page, icon, 'vector-effect'), icon).toBe('non-scaling-stroke')
      }
      // The hairlines of the band and the bar are drawn inside them, so what stands in them is on whole pixels.
      expect(whole(await at('header.band > *:not(.map)'))).toBe(true)
      expect(whole(await at('footer.status-bar > *'))).toBe(true)
      expect((await band(page).boundingBox())!.height).toBe(44)
      expect((await bar(page).boundingBox())!.height).toBe(32)
    })
  })

  test('One family of buttons, Fields like buttons, and One control to pick one of a few', async () => {
    const { page } = await start(newFolder(), createFake(sample, description))
    /** Every button, field and choice on the screen that does not follow the family. */
    const strangers = () => page.evaluate(() => {
      const probe = document.createElement('i')
      probe.style.color = 'var(--outline)'
      document.body.append(probe)
      const outline = getComputedStyle(probe).color
      probe.remove()
      const out: string[] = []
      const seen = (one: Element) => one.getBoundingClientRect().height > 0
      for (const button of document.querySelectorAll<HTMLElement>('.btn-primary, .btn, .btn-small, .btn-merge')) {
        if (!seen(button)) continue
        const look = getComputedStyle(button), height = button.getBoundingClientRect().height
        const name = button.textContent!.trim() || button.getAttribute('aria-label')
        if (button.parentElement!.matches('.seg, .choice')) {
          // Inside a choice the edge is around the group, so a button is 2 px lower and has no corners.
          if (height !== 30 || look.borderRadius !== '0px' || look.fontWeight !== '400') out.push(`choice ${name}: ${height} px, ${look.borderRadius}, ${look.fontWeight}`)
          continue
        }
        const loud = !button.classList.contains('btn-small')
        if (height !== 32 && height !== 28) out.push(`${name}: ${height} px high`)
        if (look.borderRadius !== '6px') out.push(`${name}: corners of ${look.borderRadius}`)
        if (look.fontWeight !== (loud ? '600' : '400')) out.push(`${name}: weight ${look.fontWeight}`)
        if (look.fontSize !== '13px') out.push(`${name}: text of ${look.fontSize}`)
      }
      for (const field of document.querySelectorAll<HTMLInputElement>('main input[type="text"]')) {
        if (!seen(field)) continue
        const look = getComputedStyle(field), height = field.getBoundingClientRect().height
        if (height !== 32 || look.borderRadius !== '6px' || (look.borderTopColor !== outline && !field.matches(':focus'))) out.push(`field ${field.getAttribute('aria-label') ?? field.placeholder}: ${height} px, ${look.borderRadius}, ${look.borderTopColor}`)
      }
      for (const group of document.querySelectorAll<HTMLElement>('.seg, .choice')) {
        if (!seen(group)) continue
        const look = getComputedStyle(group), height = group.getBoundingClientRect().height
        if (height !== 32 || look.borderRadius !== '6px' || look.borderTopColor !== outline) out.push(`choice ${group.getAttribute('aria-label')}: ${height} px, ${look.borderRadius}`)
      }
      return out
    })
    await test.step('The list', async () => {
      await expect(page.getByLabel('Link to a merge request')).toBeVisible()
      expect(await strangers()).toEqual([])
    })
    await test.step('The conversation', async () => {
      await open(page)
      expect(await strangers()).toEqual([])
      // A loud button has the edge of a control or a fill.
      const loud = page.getByRole('button', { name: 'Copy link' })
      expect(await loud.evaluate((b) => getComputedStyle(b).borderTopColor)).toBe(await color(page, 'outline'))
    })
    await test.step('A file', async () => {
      await page.locator('.tabs .files-tab').click()
      await expect(page.locator('.rail .file').first()).toBeVisible()
      expect(await strangers()).toEqual([])
      // A quiet button has a soft fill and a soft edge.
      const quiet = page.getByRole('button', { name: 'Keys', exact: true })
      expect(await quiet.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(await color(page, 'bg-hover'))
      expect(await quiet.evaluate((b) => getComputedStyle(b).borderTopColor)).toBe(await color(page, 'border'))
      // The focus ring stands free of the button.
      await page.keyboard.press('Shift')
      await page.getByRole('button', { name: 'Viewed, next' }).focus()
      expect(await css(page, '.btn-primary:focus', 'outline-offset')).toBe('2px')
    })
    await test.step('Settings', async () => {
      await band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
      await band(page).getByRole('button', { name: 'Settings', exact: true }).click()
      await expect(page.getByRole('region', { name: 'Theme', exact: true })).toBeVisible()
      expect(await strangers()).toEqual([])
    })
  })

  test('Network off: the bar says so within one check, keeps the time of the last data, and clears when GitLab is back', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake)
    await page.clock.install()
    await open(page)
    const time = () => check(page).getAttribute('data-checked')
    const before = await time()
    fake.change((s) => (s.cut = true))
    await nextLook(page, fake)
    await expect(bar(page).getByRole('status')).toHaveText('GitLab does not answer. cairn keeps trying.')
    expect(await time()).toBe(before)
    await expect(page.locator('.banner')).toHaveCount(0)
    await picture(page, 'frame-offline')
    fake.change((s) => (s.cut = false))
    // After one failure the next check waits twice as long.
    await nextLook(page, fake, 61)
    await expect(bar(page)).toContainText('gitlab.com · @robin')
    await expect(bar(page).getByRole('status')).toHaveText('')
    await quiet(page)
  })

  test('Behind in a review: one missed check stays quiet, after two the bar says how far behind, and Refresh never moves', async () => {
    const fake = createFake(sample, description)
    fake.change((s) => (s.mr.head_pipeline = { status: 'failed' }))
    const { page } = await start(newFolder(), fake)
    await page.clock.install()
    await open(page)
    await quiet(page)
    const place = async () => JSON.stringify(await refresh(page).boundingBox())
    const failed = bar(page).getByRole('button', { name: 'Pipeline failed' })
    const [button, pipeline] = [await place(), JSON.stringify(await failed.boundingBox())]
    const same = async () => {
      expect(await place()).toBe(button)
      expect(JSON.stringify(await failed.boundingBox())).toBe(pipeline)
    }
    fake.change((s) => (s.cut = true))
    await test.step('One missed check: the problem at once, no word about the age', async () => {
      await nextLook(page, fake)
      await expect(bar(page).getByRole('status')).toHaveText('GitLab does not answer. cairn keeps trying.')
      await expect(bar(page)).toContainText('Refreshgitlab.com · @robinGitLab does not answer. cairn keeps trying.')
      await expect(bar(page)).not.toContainText('behind')
      await expect(check(page)).toHaveAttribute('data-check', 'failed')
      await expect(check(page)).toHaveAttribute('title', /^Last checked at \d\d:\d\d:\d\d\.$/)
      await same()
      // Until the next try, 60 s later, and while that try is on its way.
      await page.clock.runFor(55_000)
      await expect(bar(page)).not.toContainText('behind')
    })
    await test.step('Two missed checks: 2 min behind, in whole minutes', async () => {
      await nextLook(page, fake, 6)
      await expect(bar(page)).not.toContainText('behind')
      await page.clock.runFor(30_000)
      const words = bar(page).locator('time')
      await expect(words).toHaveText('2 min behind')
      expect(await words.getAttribute('datetime')).toBe(await check(page).getAttribute('data-checked'))
      // The time is never in the part that a screen reader says by itself.
      await expect(bar(page).getByRole('status')).toHaveText('GitLab does not answer. cairn keeps trying.')
      await same()
      await arrived(page)
      await picture(page, 'frame-behind')
      await page.clock.runFor(50_000)
      await expect(words).toHaveText('2 min behind')
      await page.clock.runFor(10_000)
      await expect(words).toHaveText('3 min behind')
    })
    await test.step('GitLab is back: the words go away', async () => {
      fake.change((s) => (s.cut = false))
      await sameClock(page)
      await refresh(page).click()
      await quiet(page)
      await expect(bar(page).getByRole('status')).toHaveText('')
      await same()
    })
  })

  test('Back after a hidden window: cairn checks first, and says behind only when that check takes more than 10 seconds', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake)
    await page.clock.install()
    await open(page)
    const see = (visibility: 'hidden' | 'visible') => page.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
      document.dispatchEvent(new Event('visibilitychange'))
    }, visibility)
    await test.step('GitLab answers at once: never a word', async () => {
      await see('hidden')
      await page.clock.runFor(3 * 3600_000)
      const before = looks(fake)
      await see('visible')
      // Before the check has answered the screen is 3 hours old, and the bar waits for it.
      await expect(bar(page)).not.toContainText('behind')
      await sameClock(page)
      await page.clock.runFor(1)
      await expect.poll(() => looks(fake)).toBe(before + 1)
      await quiet(page)
      await page.clock.runFor(15_000)
      await quiet(page)
    })
    await test.step('GitLab is slow: after 10 seconds the bar says how far behind, until the answer is there', async () => {
      await see('hidden')
      await page.clock.runFor(3 * 3600_000)
      fake.change((s) => void (s.hold = 'merge_requests/12'))
      await see('visible')
      await page.clock.runFor(9_000)
      await expect(bar(page)).not.toContainText('behind')
      await page.clock.runFor(1_500)
      await expect(bar(page).locator('time')).toHaveText('3 h behind')
      await expect(bar(page)).toHaveText('Refreshgitlab.com · @robin3 h behind')
      await sameClock(page)
      fake.change((s) => void (s.hold = undefined))
      await quiet(page)
    })
  })

  test('The list: quiet between two checks, usable during a check by itself, and behind after 10 minutes without an answer', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake)
    await quiet(page)
    await page.clock.install()
    await test.step('Between two normal checks, 5 minutes apart: no word', async () => {
      await page.clock.runFor(4 * 60_000 + 50_000)
      await quiet(page)
    })
    await test.step('A check by itself: the icon turns, Refresh stays as it is and can be pressed', async () => {
      const box = JSON.stringify(await refresh(page).boundingBox())
      fake.change((s) => void (s.hold = 'merge_requests?'))
      // The list also checks when the window gets the focus.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(refresh(page)).toHaveClass(/turning/)
      await expect(check(page)).toHaveAttribute('data-check', 'checking')
      await expect(refresh(page)).toBeEnabled()
      expect(JSON.stringify(await refresh(page).boundingBox())).toBe(box)
      await expect(bar(page)).toHaveText('Refreshgitlab.com · @robin')
      // The user presses it: now the bar says in words that cairn is on it.
      await refresh(page).focus()
      await page.keyboard.press('Enter')
      await expect(bar(page)).toHaveText('Refreshgitlab.com · @robinChecking GitLab…')
      await expect(refresh(page)).toBeFocused()
      expect(JSON.stringify(await refresh(page).boundingBox())).toBe(box)
      fake.change((s) => void (s.hold = undefined))
      await quiet(page)
      await expect(refresh(page)).not.toHaveClass(/turning/)
    })
    await test.step('GitLab stops answering: the problem at once, behind after 10 minutes', async () => {
      const last = Date.parse((await check(page).getAttribute('data-checked'))!)
      fake.change((s) => (s.cut = true))
      await page.clock.runFor(5 * 60_000)
      await expect(bar(page).getByRole('status')).toHaveText('GitLab does not answer. cairn keeps trying.')
      await expect(bar(page)).not.toContainText('behind')
      const left = last + 10 * 60_000 - await page.evaluate(() => Date.now())
      await page.clock.runFor(left - 5_000)
      await expect(bar(page)).not.toContainText('behind')
      await page.clock.runFor(6_000)
      await expect(bar(page).locator('time')).toHaveText('10 min behind')
    })
  })

  test('Reduced motion in the bar: the icon does not turn and the words do not move', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake)
    const moving = () => page.evaluate(() => document.querySelector('footer.status-bar')!.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName))
    fake.change((s) => void (s.hold = 'merge_requests?'))
    await refresh(page).click()
    await expect(bar(page)).toContainText('Checking GitLab…')
    // Only a transform and the opacity move.
    expect(await moving()).toContain('turn')
    expect(await css(page, '.sb-arrive', 'animation-name')).toBe('arrive')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(moving).toEqual([])
    expect(await css(page, '.sb-button.turning svg', 'animation-name')).toBe('none')
    expect(await css(page, '.sb-arrive', 'animation-name')).toBe('none')
    await expect(bar(page)).toContainText('Checking GitLab…')
    fake.change((s) => void (s.hold = undefined))
    await quiet(page)
  })

  for (const theme of ['Black', 'Light', 'Lavender']) {
    test(`The quiet bar in ${theme}: up to date, and behind with a problem`, async () => {
      const fake = createFake(sample, description)
      fake.change((s) => (s.mr.head_pipeline = { status: 'failed' }))
      const { page } = await start(newFolder(), fake)
      // A hidden window can hold the fade of new words half way. Without motion the picture is always whole.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      if (theme !== 'Black') {
        await band(page).getByRole('button', { name: 'Settings', exact: true }).click()
        await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
        await band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
      }
      const name = theme === 'Black' ? 'oled' : theme.toLowerCase()
      await page.clock.install()
      await open(page)
      await quiet(page)
      await picture(page, `bar-quiet-${name}`)
      fake.change((s) => (s.cut = true))
      await nextLook(page, fake)
      await nextLook(page, fake, 61)
      await page.clock.runFor(40_000)
      await expect(bar(page).locator('time')).toHaveText('2 min behind')
      // Colour is never the only sign: an icon and words.
      expect(await css(page, '.status-bar .warn', 'color')).toBe(await color(page, 'attention'))
      await expect(bar(page).locator('.warn svg')).toBeVisible()
      await picture(page, `bar-behind-${name}`)
    })
  }

  test('Too many requests in the bar: GitLab asks cairn to wait', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake)
    await page.clock.install()
    await open(page)
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12', times: 2, act: 429, wait: 60 }]))
    await nextLook(page, fake)
    await expect(bar(page).getByRole('status')).toHaveText('GitLab asks cairn to wait.')
  })

  test('Failed pipeline in the bar: it opens the Pipelines tab', async () => {
    const fake = createFake(sample, description)
    fake.change((s) => (s.mr.head_pipeline = { status: 'failed' }))
    const { page } = await start(newFolder(), fake)
    await open(page)
    await bar(page).getByRole('button', { name: 'Pipeline failed' }).click()
    await expect(page.getByRole('button', { name: /^Pipelines/ })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('pipelines')).toBeVisible()
  })

  test('Typing in the field, Focus on the band: the search field opens Search anything with the words', async () => {
    const { page } = await start(newFolder(), createFake(sample, description))
    await open(page)
    await band(page).getByRole('searchbox', { name: 'Search files and words' }).click()
    const dialog = page.getByRole('dialog', { name: 'Search anything' })
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await band(page).getByRole('searchbox', { name: 'Search files and words' }).focus()
    // On the band the focus ring takes the colour of the text.
    expect(await css(page, '.band-search', 'outline-color')).toBe(await color(page, 'on-brand'))
    await page.keyboard.type('retry')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('combobox', { name: 'Search anything' })).toHaveValue('retry')
    await expect(dialog.getByRole('option').filter({ hasText: 'retry.ts' }).first()).toBeVisible()
    await expect(band(page).getByRole('searchbox', { name: 'Search files and words' })).toHaveValue('')
  })

  test('A strip of a hiking map, Reduced motion, Hidden window, Narrow window: the map slides, stands still or leaves', async () => {
    const { page, app } = await start(newFolder(), createFake(sample, description))
    const map = page.locator('.ridge .map')
    const animation = () => css(page, '.ridge .map', 'animation-name')
    const state = () => css(page, '.ridge .map', 'animation-play-state')
    /** How far the map has slid, in px. */
    const slid = () => map.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41)
    const see = (visibility: 'hidden' | 'visible') => page.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
      document.dispatchEvent(new Event('visibilitychange'))
    }, visibility)

    await test.step('A strip of a hiking map', async () => {
      await expect(page.locator('.ridge')).toBeVisible()
      await expect(page.locator('.ridge')).toHaveAttribute('aria-hidden', 'true')
      // Height lines, stronger index lines, a dashed trail with cairns on it, and tops with their height.
      for (const part of ['#map-lines', '#map-index', '.map-trail', '.map-cairns', '.map-peaks']) {
        expect(await page.locator(part).first().evaluate((e) => (e as SVGGeometryElement).getTotalLength()), part).toBeGreaterThan(20)
      }
      expect(Number(await css(page, '.map-index', 'opacity'))).toBeGreaterThan(Number(await css(page, '.map-lines', 'opacity')))
      expect(await css(page, '.map-lines', 'stroke')).toBe(await color(page, 'on-brand'))
      await expect(page.locator('.map-heights text').first()).toHaveText(/^1[5-9]\d\d$/)
      // The map stays between the title and the field, and fades out at both ends.
      const zone = (await page.locator('.ridge').boundingBox())!
      const title = (await band(page).locator('.band-places').boundingBox())!
      const field = (await band(page).getByRole('searchbox').boundingBox())!
      expect(zone.x).toBeGreaterThanOrEqual(title.x + title.width)
      expect(zone.x + zone.width).toBeLessThanOrEqual(field.x)
      expect(await css(page, '.ridge', 'mask-image')).toContain('linear-gradient')
      expect(await css(page, '.ridge', 'overflow-x')).toBe('hidden')
    })
    await test.step('It slides one tile per round, and only a transform moves', async () => {
      expect(await animation()).toBe('drift')
      expect(await state()).toBe('running')
      const moving = await page.evaluate(() => document.querySelector('header.band')!.getAnimations({ subtree: true }).map((a) => {
        const effect = a.effect as KeyframeEffect
        const names = new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)))
        for (const known of ['offset', 'computedOffset', 'easing', 'composite']) names.delete(known)
        return { names: [...names], seconds: Number(effect.getTiming().duration) / 1000, easing: effect.getTiming().easing, times: effect.getTiming().iterations }
      }))
      // linear is the timing of the keyframes, not of the effect.
      expect(moving).toEqual([{ names: ['transform'], seconds: round, easing: 'linear', times: Infinity }])
      expect(await css(page, '.ridge .map', 'animation-timing-function')).toBe('linear')
      // One round is one tile: a third of the picture. Then the same land is there again.
      const slide = await map.evaluate((e, round) => {
        // Only the time is set. A call to pause() or play() here would switch off the pause of the hidden window below.
        const [a] = e.getAnimations()
        a.currentTime = round * 500
        const half = new DOMMatrix(getComputedStyle(e).transform).m41
        a.currentTime = round * 1000 - 1
        const end = new DOMMatrix(getComputedStyle(e).transform).m41
        a.currentTime = 0
        return { half, end, width: e.getBoundingClientRect().width }
      }, round)
      expect(slide.width).toBe(3 * tile)
      expect(Math.abs(slide.half + tile / 2)).toBeLessThan(1)
      expect(Math.abs(slide.end + tile)).toBeLessThan(1)
      const first = await slid()
      await expect.poll(slid).toBeLessThan(first)
    })
    await test.step('Hidden window', async () => {
      await see('hidden')
      await expect.poll(state).toBe('paused')
      // The style says paused at once. The map itself stops one frame later.
      await expect.poll(() => map.evaluate((e) => e.getAnimations().map((a) => (a.pending ? 'pending' : a.playState)))).toEqual(['paused'])
      const at = await slid()
      await page.waitForTimeout(400)
      expect(await slid()).toBe(at)
      await see('visible')
      await expect.poll(state).toBe('running')
      await expect.poll(slid).toBeLessThan(at)
    })
    await test.step('Reduced motion', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect.poll(animation).toBe('none')
      // A still picture: the map is there, at its start, and nothing in the band moves.
      expect(await slid()).toBe(0)
      expect(await page.evaluate(() => document.querySelector('header.band')!.getAnimations({ subtree: true }).length)).toBe(0)
      await expect(page.locator('.ridge')).toBeVisible()
      expect(await page.locator('#map-lines').evaluate((e) => (e as SVGGeometryElement).getTotalLength())).toBeGreaterThan(1000)
      await picture(page, 'frame-map-still')
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await expect.poll(animation).toBe('drift')
    })
    await test.step('Narrow window', async () => {
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1000, 800))
      await expect(page.locator('.ridge')).toBeHidden()
      // The field and the mark keep their room.
      await expect(band(page).getByRole('searchbox', { name: 'Search, or paste a GitLab link' })).toBeVisible()
    })
  })

  for (const theme of ['Black', 'Light', 'Lavender']) {
    test(`A strip of a hiking map in ${theme}: the lines take the colour of the band's text`, async () => {
      const { page } = await start(newFolder(), createFake(sample, description))
      if (theme !== 'Black') {
        await band(page).getByRole('button', { name: 'Settings', exact: true }).click()
        await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
        await band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
      }
      await open(page)
      // The same place on the map in every picture.
      await page.locator('.ridge .map').evaluate((e) => {
        const [a] = e.getAnimations()
        a.pause()
        a.currentTime = 5000
      })
      expect(await css(page, '.map-lines', 'stroke')).toBe(await color(page, 'on-brand'))
      expect(await css(page, '.map-cairns', 'fill')).toBe(await color(page, 'bg-brand'))
      await picture(page, `frame-map-${theme === 'Black' ? 'oled' : theme.toLowerCase()}`)
    })
  }
})
