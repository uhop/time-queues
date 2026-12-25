// @ts-self-types="./PageWatcher.d.ts"

import ListQueue from './ListQueue.js';

// Based on information from https://developer.chrome.com/docs/web-platform/page-lifecycle-api

const eventHandlerOptions = {capture: true},
  watchedEvents = ['pageshow', 'pagehide', 'focus', 'blur', 'visibilitychange', 'resume', 'freeze'];

// valid states: active, passive, hidden, frozen, terminated

const getState = () => {
  if (typeof document == 'undefined') return 'active';
  if (document.visibilityState === 'hidden') return 'hidden';
  if (document.hasFocus()) return 'active';
  return 'passive';
};

export class PageWatcher extends ListQueue {
  constructor(started) {
    super(!started);
    this.currentState = getState();
    if (started) this.resume();
  }

  pause() {
    watchedEvents.forEach(type => removeEventListener(type, this, eventHandlerOptions));
    return super.pause();
  }

  resume() {
    watchedEvents.forEach(type => addEventListener(type, this, eventHandlerOptions));
    return super.resume();
  }

  enqueue(fn, initialize) {
    const task = super.enqueue(fn);
    if (initialize) queueMicrotask(() => fn(this.currentState, this.currentState, task, this));
    return task;
  }

  // Implemented in ListQueue: dequeue()

  /** @returns {never} */
  schedule(_fn) {
    throw new Error('Not implemented');
  }

  // Override of ListQueue.clear() that skips the parent's pause/resume cycle.
  // PageWatcher.pause/resume add and remove DOM event listeners on every call,
  // so bouncing them around an internal clear() just to drain the task list
  // would thrash listeners for no reason. The watching state is independent
  // of whether tasks are pending.
  clear() {
    while (!this.list.isEmpty) {
      const task = this.list.popFront();
      task.cancel();
    }
    return this;
  }

  startQueue() {
    return null;
  }

  handleEvent(event) {
    let state = this.currentState;

    switch (event.type) {
      case 'freeze':
        state = 'frozen';
        break;
      case 'pagehide':
        state = event.persisted ? 'frozen' : 'terminated';
        break;
      case 'visibilitychange':
        // also fires after pagehide, while the page is being left
        if (state === 'frozen' || state === 'terminated') return;
        state = getState();
        break;
      default:
        state = getState();
        break;
    }

    if (this.currentState === state) return;

    for (const task of this.list) {
      task.fn(state, this.currentState, task, this);
    }

    this.currentState = state;
  }
}

export const watchStates = (queue, resumeStatesList = ['active']) => {
  const resumeStates = new Set(resumeStatesList);

  // queues can be paused and resumed at any time
  // so we don't need to check if queue is paused
  // calling pause/resume multiple times is fine
  return state => {
    if (resumeStates.has(state)) {
      queue.resume();
    } else {
      queue.pause();
    }
  };
};

export const pageWatcher = new PageWatcher();

export default pageWatcher;
