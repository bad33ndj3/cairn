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
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
}

test.describe('the frame of every screen', () => {
  test('Start screen, In a merge request, Pending comments: the same band and bar on every screen', async () => {
    const { page } = await start(newFolder(), createFake(sample, description))
    await test.step('Start screen', async () => {
      await expect(band(page)).toContainText('cairn')
      await expect(band(page).getByRole('searchbox', { name: 'Search, or paste a GitLab link' })).toBeVisible()
      await expect(bar(page)).toContainText('gitlab.com · you')
      await expect(bar(page)).toContainText(/Checked \d+ s ago/)
      await expect(bar(page).getByRole('button', { name: 'Refresh', exact: true })).toBeVisible()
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
      await expect(bar(page)).toContainText('gitlab.com · you')
      await expect(bar(page)).toContainText(/Checked \d+ s ago/)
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
      await expect(bar(page)).toContainText('1 pending comment, kept on this computer')
      await picture(page, 'frame-review')
    })
    await test.step('Back on the start screen: the same frame', async () => {
      await band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
      await expect(band(page).getByRole('searchbox', { name: 'Search, or paste a GitLab link' })).toBeVisible()
      await expect(band(page).getByRole('button', { name: 'Open in GitLab' })).toHaveCount(0)
      await expect(bar(page)).not.toContainText('pending')
    })
  })

  test('Network off: the bar says so within one check, keeps the time of the last data, and clears when GitLab is back', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake)
    await page.clock.install()
    await open(page)
    const time = () => bar(page).locator('time').getAttribute('datetime')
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
    await expect(bar(page)).toContainText('gitlab.com · you')
    await expect(bar(page).getByRole('status')).toHaveText('')
  })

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
