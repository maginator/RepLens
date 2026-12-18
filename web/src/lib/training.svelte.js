import { api } from './api.js';
import { uuid } from './uuid.js';
import { PlanState } from '../../../shared/planstate.js';
import { exercises } from '../../../shared/exercises.js';

export async function readDestination() {
  const data = await api('GET', '/api/opengym');
  return data.configured ? { base: data.base, version: data.version } : null;
}

// One instance per training. Camera handles and per-frame state belong to the view.
// The serialized payload only includes the applied routine and recorded set summaries.
export class Training {
  id = 'replens-' + uuid();
  sent = $state(false);
  sets = $state([]);
  selection = $state({});
  plan = new PlanState();
  destination = $state(null);
  revision = 0;
  saving = $state(false);
  error = $state('');
  busy = $state(false);
  #pending;
  #latest;
  #writing;
  #saved;

  constructor(destination, entry) {
    this.destination = destination;
    if (!entry) return;
    const { id, revision, draft } = entry;
    if (draft.plan) {
      const { routine, unit, scope } = draft.plan;
      this.plan.imported = { unit, scope, routines: [routine], destination: draft.destination };
      this.plan.apply(routine);
    }
    const selected = draft.selection.exercise;
    if (!this.plan.slot(selected)?.profile && !Object.hasOwn(exercises, selected)) {
      draft.selection = { exercise: this.plan.slots.find((s) => s.profile)?.key ?? 'curl' };
    }
    this.id = id;
    this.revision = revision;
    this.destination = draft.destination ?? null;
    this.sets = draft.sets;
    this.selection = draft.selection;
    this.#saved = this.snapshot();
  }

  snapshot() {
    const active = this.plan.active;
    return JSON.stringify({
      sets: this.sets,
      selection: this.selection,
      destination: this.destination,
      plan: active ? { routine: active.routine, unit: active.data.unit, scope: active.data.scope } : null,
    });
  }

  // At most one write in flight. Coalesce edits, retry an uncertain write with the
  // same mutation ID before advancing the revision or sending to openGym.
  save(snapshot = this.snapshot()) {
    if (this.sent || !this.sets.length) return Promise.resolve(true);
    this.#latest = snapshot;
    if (this.#writing) return this.#writing;
    if (!this.#pending && snapshot === this.#saved) return Promise.resolve(true);
    this.#writing = this.#flush();
    return this.#writing;
  }

  async #flush() {
    this.saving = true;
    try {
      while (this.#pending || this.#latest !== this.#saved) {
        this.#pending ??= { json: this.#latest, mutation: uuid() };
        const { json, mutation } = this.#pending;
        const result = await api('PUT', '/api/drafts/' + this.id, {
          revision: this.revision,
          mutation,
          draft: JSON.parse(json),
        });
        this.revision = result.revision;
        this.#saved = json;
        this.#pending = null;
      }
      this.error = '';
      return true;
    } catch (e) {
      this.error =
        e.status === 409
          ? 'Der Entwurf wurde anderswo geändert oder beendet. Sichere diese Sätze als CSV, bevor du neu lädst.'
          : 'Entwurf nicht gespeichert. Lass den Tab offen und versuche es erneut.';
      return false;
    } finally {
      this.saving = false;
      this.#writing = null;
    }
  }

  async discard() {
    if (this.sent || !this.sets.length) return;
    if (!(await this.save())) throw Error(this.error);
    await api('DELETE', '/api/drafts/' + this.id, { revision: this.revision });
  }
}
