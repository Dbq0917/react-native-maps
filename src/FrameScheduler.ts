type FrameTask = () => void;
type FrameCallback = (time: number) => void;

const pendingTasks = new Set<FrameTask>();
let frameId: number | null = null;

const requestFrame = (callback: FrameCallback): number => {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    return globalThis.requestAnimationFrame(callback);
  }

  return setTimeout(() => callback(Date.now()), 16) as unknown as number;
};

const cancelFrameRequest = (id: number) => {
  if (typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(id);
  } else {
    clearTimeout(id);
  }
};

const flushPendingTasks = () => {
  frameId = null;
  const tasks = Array.from(pendingTasks);
  pendingTasks.clear();

  for (const task of tasks) {
    task();
  }
};

export const scheduleFrame = (task: FrameTask) => {
  pendingTasks.add(task);
  if (frameId === null) {
    frameId = requestFrame(flushPendingTasks);
  }
};

export const cancelFrame = (task: FrameTask) => {
  const deleted = pendingTasks.delete(task);
  if (deleted && pendingTasks.size === 0 && frameId !== null) {
    cancelFrameRequest(frameId);
    frameId = null;
  }
  return deleted;
};

export const flushFrame = (task: FrameTask) => {
  if (!pendingTasks.delete(task)) {
    return false;
  }

  task();
  if (pendingTasks.size === 0 && frameId !== null) {
    cancelFrameRequest(frameId);
    frameId = null;
  }
  return true;
};

export const flushAllFrames = () => {
  if (frameId !== null) {
    cancelFrameRequest(frameId);
    frameId = null;
  }
  flushPendingTasks();
};
