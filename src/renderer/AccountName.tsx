import { useRef } from 'react'
import { inPlay } from '../shared/account'
import { AccountContext, choose, useAccount, useAccounts, useMe, useWords } from './account'
import { Avatar } from './Threads'

/**
 * As whom the user reads and sends. Only with two or more accounts, and always the last thing in the band, so it never moves.
 * `choice`: outside a merge request it opens the choice of account. In a merge request it only says it.
 */
export function AccountName({ choice }: { choice: boolean }) {
  const menu = useRef<HTMLDivElement>(null)
  const here = useAccount()
  const service = useWords()
  const user = useMe()?.user
  const all = inPlay(useAccounts() ?? [])
  if (all.length < 2 || !user) return null
  const name = `@${user.username}`
  const who = <><Avatar person={user} /><span className="cut">{name}</span></>
  if (!choice) {
    return <span className="account-name" title={`You read and send as ${name}. A ${service.thing} stays with the account that opened it. Choose another account in the list of ${service.thing}s.`}>{who}</span>
  }
  return (
    <>
      <button className="band-button account-name" popoverTarget="accounts" aria-label={`${name}, choose an account`} title={`You are ${name}. Choose another account.`}>
        {who}
        <svg viewBox="0 0 24 24" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div className="panel account-menu" id="accounts" popover="auto" role="group" aria-label="Accounts" ref={menu}>
        {all.map(({ key, host, user, state }) => (
          <AccountContext key={key} value={key}>
            <button
              aria-pressed={key === here}
              title={user && `@${user.username}, ${host}`}
              onClick={() => {
                menu.current?.hidePopover()
                choose(key)
              }}
            >
              {user && <Avatar person={user} />}
              <span className="account-row">
                <span className="cut">{user ? `@${user.username}` : service.name}</span>
                <span className="muted small">{host}{state === 'ended' && ', sign in again'}</span>
              </span>
              {/* For the eye. A screen reader gets it from `aria-pressed`. */}
              {key === here && <svg className="account-mark" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5 10 17.5 19 7" /></svg>}
            </button>
          </AccountContext>
        ))}
      </div>
    </>
  )
}
