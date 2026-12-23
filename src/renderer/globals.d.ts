import type { CairnApi } from '../shared/types'
declare global {
  interface Window {
    cairn: CairnApi
  }
}
