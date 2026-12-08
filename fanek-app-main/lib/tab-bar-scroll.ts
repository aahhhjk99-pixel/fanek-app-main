type Listener = (visible: boolean) => void;

const listeners = new Set<Listener>();
let visible = true;

export function subscribeTabBar(listener: Listener) {
  listeners.add(listener);
  listener(visible);
  return () => {
    listeners.delete(listener);
  };
}

function setVisible(next: boolean) {
  if (next === visible) return;
  visible = next;
  listeners.forEach((listener) => listener(next));
}

/** يُستدعى من التمرير العمودي: نزول يخفي الشريط، صعود يظهره */
export function reportScrollY(y: number, previous: number) {
  const dy = y - previous;
  if (y < 16) setVisible(true);
  else if (dy > 10) setVisible(false);
  else if (dy < -10) setVisible(true);
}

let lastNativeY = 0;
let webInstalled = false;

export function reportNativeScroll(y: number) {
  reportScrollY(y, lastNativeY);
  lastNativeY = y;
}

/** يلتقط تمرير أي قائمة على الويب حتى بدون تعديل كل شاشة */
export function installWebScrollSpy() {
  if (webInstalled || typeof document === 'undefined') return () => {};
  webInstalled = true;
  const lasts = new WeakMap<EventTarget, number>();
  const handler = (event: Event) => {
    const target = event.target as { scrollTop?: number } | null;
    if (!target || typeof target.scrollTop !== 'number') return;
    const prev = lasts.get(event.target as EventTarget) ?? target.scrollTop;
    lasts.set(event.target as EventTarget, target.scrollTop);
    reportScrollY(target.scrollTop, prev);
  };
  document.addEventListener('scroll', handler, true);
  return () => {
    document.removeEventListener('scroll', handler, true);
    webInstalled = false;
  };
}
