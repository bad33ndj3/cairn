import { describe, expect, test } from 'vitest'
import { connection, pendingWords } from './connection'
import type { Problem } from './types'

const offline: Problem = { kind: 'offline', message: 'GitLab did not answer.' }
const tooMany: Problem = { kind: 'too-many', message: 'Too many requests.', wait: 60 }

describe('the connection in the status bar', () => {
  test('GitLab answered: the host and the account', () => {
    expect(connection({ online: true, login: 'in' })).toEqual({ tone: 'ok', text: 'gitlab.com · you', announce: false })
  })
  test('the computer has no network: offline, also before a check fails', () => {
    expect(connection({ online: false, login: 'in' })).toEqual({ tone: 'warn', text: 'You are offline. You can read on.', announce: true })
    expect(connection({ online: false, problem: offline, background: true }).text).toBe('You are offline. You can read on.')
  })
  test('GitLab does not answer a check in the background: a few words, said once', () => {
    expect(connection({ online: true, login: 'in', problem: offline, background: true })).toEqual({ tone: 'warn', text: 'GitLab does not answer. cairn keeps trying.', announce: true })
  })
  test('too many requests: cairn waits', () => {
    expect(connection({ online: true, login: 'in', problem: tooMany, background: true }).text).toBe('GitLab asks cairn to wait.')
  })
  test('a refresh that the user asked for: the banner says it, the bar only shows it', () => {
    expect(connection({ online: true, login: 'in', problem: offline })).toEqual({ tone: 'warn', text: 'GitLab does not answer. cairn keeps trying.', announce: false })
  })
  test('any other problem of a check', () => {
    expect(connection({ online: true, problem: { kind: 'other', message: 'x' }, background: true }).text).toBe('cairn cannot look for changes now.')
  })
  test('no login, or the login ended: not signed in, and never said out loud', () => {
    expect(connection({ online: true, login: 'out' })).toEqual({ tone: 'out', text: 'gitlab.com · not signed in', announce: false })
    expect(connection({ online: true, login: 'in', problem: { kind: 'sign-in', message: 'Your login has ended.' }, background: true }).announce).toBe(false)
  })
  test('the login is not known yet: no claim about it', () => {
    expect(connection({ online: true })).toEqual({ tone: 'ok', text: 'gitlab.com', announce: false })
  })
})

test('pending comments in words', () => {
  expect(pendingWords(1)).toBe('1 pending comment, kept on this computer')
  expect(pendingWords(2)).toBe('2 pending comments, kept on this computer')
})
