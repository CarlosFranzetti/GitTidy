export type Step = 'pick' | 'review' | 'apply' | 'promote'

export const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'pick', label: 'Pick' },
  { id: 'review', label: 'Review' },
  { id: 'apply', label: 'Apply' },
  { id: 'promote', label: 'Promote' },
]
