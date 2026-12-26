import { describe, expect, test } from 'vitest'
import { checkingWords, connection, pendingShort, pendingWords } from './connection'
import { firstAccount, type Account } from './account'
import type { Problem } from './types'

const robin: Account = { key: firstAccount, host: 'gitlab.com', user: { id: 1, name: 'Robin', username: 'robin' }, state: 'in', unsent: 0 }

const offline: Problem = { kind: 'offline', message: 'GitLab did not answer.' }
const tooMany: Problem = { kind: 'too-many', message: 'Too many requests.', wait: 60 }

describe('the connection in the status bar', () => {
  test('GitLab answered: the host and the account', () => {
    expect(connection({ online: true, me: robin })).toEqual({ tone: 'ok', text: 'gitlab.com · @robin', account: 'gitlab.com · @robin', announce: false })
  })
  test('the computer has no network: offline, also before a check fails', () => {
    expect(connection({ online: false, me: robin })).toEqual({ tone: 'warn', text: 'You are offline. You can read on.', account: 'gitlab.com · @robin', announce: true })
    expect(connection({ online: false, problem: offline, background: true }).text).toBe('You are offline. You can read on.')
  })
  test('GitLab does not answer a check in the background: a few words, said once', () => {
    expect(connection({ online: true, me: robin, problem: offline, background: true })).toEqual({ tone: 'warn', text: 'GitLab does not answer. cairn keeps trying.', account: 'gitlab.com · @robin', announce: true })
  })
  test('too many requests: cairn waits', () => {
    expect(connection({ online: true, me: robin, problem: tooMany, background: true }).text).toBe('GitLab asks cairn to wait.')
  })
  test('a refresh that the user asked for: the banner says it, the bar only shows it', () => {
    expect(connection({ online: true, me: robin, problem: offline })).toEqual({ tone: 'warn', text: 'GitLab does not answer. cairn keeps trying.', account: 'gitlab.com · @robin', announce: false })
  })
  test('any other problem of a check', () => {
    expect(connection({ online: true, problem: { kind: 'other', message: 'x' }, background: true }).text).toBe('cairn cannot look for changes now.')
  })
  test('no login, or the login ended: not signed in, and never said out loud', () => {
    expect(connection({ online: true, me: { ...robin, state: 'out' } })).toEqual({ tone: 'out', text: 'gitlab.com · not signed in', account: 'gitlab.com · not signed in', announce: false })
    expect(connection({ online: true, me: robin, problem: { kind: 'sign-in', message: 'Your login has ended.' }, background: true }).announce).toBe(false)
  })
  test('the login has ended: not signed in, also without a check', () => {
    expect(connection({ online: true, me: { ...robin, state: 'ended' } }).text).toBe('gitlab.com · not signed in')
    expect(connection({ online: true, me: { ...robin, state: 'in-until-quit' } }).text).toBe('gitlab.com · @robin')
  })
  test('there is a login, and GitLab did not say yet whose it is: only the host', () => {
    expect(connection({ online: true, me: { ...robin, user: undefined } })).toMatchObject({ tone: 'ok', account: 'gitlab.com' })
  })
  test('the login is not known yet: no claim about it', () => {
    expect(connection({ online: true })).toEqual({ tone: 'ok', text: 'gitlab.com', account: 'gitlab.com', announce: false })
  })

  test('the name of the service comes from one place: another service gets the same sentences', () => {
    const service = { host: 'github.com', name: 'GitHub' }
    expect(connection({ online: true, me: robin, service }).account).toBe('github.com · @robin')
    expect(connection({ online: true, me: { ...robin, state: 'out' }, service }).text).toBe('github.com · not signed in')
    expect(connection({ online: true, me: robin, problem: offline, background: true, service }).text).toBe('GitHub does not answer. cairn keeps trying.')
    expect(connection({ online: true, me: robin, problem: tooMany, background: true, service }).text).toBe('GitHub asks cairn to wait.')
    expect(checkingWords(service)).toBe('Checking GitHub…')
    expect(checkingWords()).toBe('Checking GitLab…')
  })
})

test('pending comments in words', () => {
  expect(pendingShort(1)).toBe('1 pending comment')
  expect(pendingShort(2)).toBe('2 pending comments')
  expect(pendingWords(1)).toBe('1 pending comment, kept on this computer')
  expect(pendingWords(2)).toBe('2 pending comments, kept on this computer')
})
