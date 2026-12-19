import { initialPlan } from './plans.js'
import { t } from './i18n.js'
import { resolveRoutine } from './preferences.js'

export const defaultTitle = () => t('plan.defaultTitle')

// The training plan in use: its slots, the key that ties recorded sets to it and
// the imported openGym routine it came from. app.js holds one instance.
export class PlanState {
  slots = initialPlan
  key = 'default'
  // Title of the applied routine, or the default plan's title in the active language.
  get title() {
    return this.active ? this.active.routine.name : defaultTitle()
  }
  active = null // { data, routine } of the applied openGym routine, null for the default plan
  imported = null // openGym data fetched in the dialog, not applied yet
  // Apply a routine of the imported data, or the default plan without one.
  apply(routine) {
    const data = this.imported
    this.active = routine ? { data, routine } : null
    this.slots = routine ? resolveRoutine(data, routine) : initialPlan
    this.key = routine ? JSON.stringify([data.scope, routine.id, data.unit, routine.ex]) : 'default'
  }
  // Re-resolve the active routine after a profile mapping changed.
  remap() {
    this.slots = resolveRoutine(this.active.data, this.active.routine)
  }
  slot(key) {
    return this.slots.find((item) => item.key === key)
  }
  unit(slot) {
    return slot?.unit || (this.key === 'default' ? 'kg' : this.slots[0]?.unit || 'kg')
  }
  // Scope of personal settings: per openGym server for routine slots, else local.
  scope(item) {
    return item?.routineId ? this.active.data.scope : 'local'
  }
  // Counted sets of this plan for item, on side s if the item is done per side.
  completed(sets, item, s) {
    return sets.filter(
      (r) =>
        r.planKey === this.key &&
        r.slot?.key === item.key &&
        r.count > 0 &&
        (!item.side || r.side === s),
    )
  }
  // Side with fewer completed sets, left first.
  nextSide(sets, item) {
    return this.completed(sets, item, 0).length <= this.completed(sets, item, 1).length ? 0 : 1
  }
  info(sets, item) {
    const count = (s) => Math.min(item.sets, this.completed(sets, item, s).length) + '/' + item.sets
    return item.side ? 'L ' + count(0) + ' · R ' + count(1) : count(0)
  }
}

// Result column of a plan row. items are the counted sets, full whether all are done.
export function slotResult(item, items, full) {
  return t(
    'plan.status.' +
      (!item.profile
        ? 'noAnalysis'
        : !full
          ? 'open'
          : items.every((r) => r.count >= item.max) && item.max !== item.min
            ? 'upper'
            : items.every((r) => r.count >= item.min)
              ? 'reached'
              : 'below'),
  )
}

export function progressText(done, supported, total) {
  return total > supported
    ? t('plan.progressUnanalysed', { done, supported, unanalysed: total - supported })
    : t('plan.progress', { done, supported })
}

// Summary of a routine in the openGym dialog.
export function routineSummary(items) {
  const unsupported = items.filter((item) => !item.profile).length
  const params = { total: items.length, analysed: items.length - unsupported, unanalysed: unsupported }
  return t(unsupported ? 'plan.summaryUnanalysed' : 'plan.summary', params)
}
