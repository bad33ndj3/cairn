import { Component, type ReactNode } from 'react'
import type { Words } from '../shared/words'
import { StateCard } from './StateCard'

type Props = { /** Something new here tries again. */ about?: unknown; fallback(again: () => void): ReactNode; children: ReactNode }

/** When React cannot draw what is inside, `fallback` stands there, and the rest of the window stays. */
export class Boundary extends Component<Props, { failed: boolean; about: unknown }> {
  state = { failed: false, about: this.props.about }
  static getDerivedStateFromError = () => ({ failed: true })
  static getDerivedStateFromProps = ({ about }: Props, now: { about: unknown }) => (about === now.about ? null : { failed: false, about })
  render() {
    return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children
  }
}

/** The whole window failed. The way back starts it again, on the list. */
export const Stopped = ({ service, onBack }: { service: Words; onBack(): void }) => (
  <main className="state-screen" aria-label="This page stopped">
    <StateCard alert icon="fail" tone="danger" head="cairn could not show this page" actions={<button className="btn" autoFocus onClick={onBack}>Back to the list</button>}>
      <p>What you wrote is kept on this computer. If it happens again, open the {service.thing} in {service.name}.</p>
    </StateCard>
  </main>
)
