/** Records behaviour inside the shop on the shared session clock. Typed values are never read or sent. */
export type TrackedEvent = { t: number; type: string; page: string; component: string; data: Record<string, string | number | boolean | null> };

const describe = (el: Element | null) => {
  const host = el?.closest('[data-jc]') as HTMLElement | null;
  return { component: host?.dataset.jc ?? '', label: host?.dataset.jcLabel ?? '', role: host?.dataset.jcRole ?? '' };
};

export function startTracker(root: HTMLElement, clock: () => number, send: (e: TrackedEvent) => void) {
  let page = 'shop';
  const emit = (type: string, data: TrackedEvent['data'] = {}, component = '', t = clock()) => send({ t: Math.max(0, Math.round(t)), type, page, component, data });

  // A click has an effect if anything on the page changes shortly after it.
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    const control = target.closest('button, a, input, select, textarea, label, [role=button]') as HTMLButtonElement | null;
    const interactive = !!control && !control.disabled;
    const { component, label, role } = describe(target);
    const t = clock();
    const from = page;
    let changed = !!target.closest('input, textarea, select, label');
    // React rewrites some attributes with the same value, so compare before calling it a change.
    const watch = new MutationObserver((list) => {
      if (list.some((m) => m.type !== 'attributes' || (m.target as Element).getAttribute(m.attributeName!) !== m.oldValue)) changed = true;
    });
    watch.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true });
    setTimeout(() => {
      watch.disconnect();
      const text = label || (component ? '' : (target.textContent ?? '').trim().slice(0, 40));
      send({ t: Math.round(t), type: 'click', page: from, component: component || target.tagName.toLowerCase(), data: { x: Math.round(e.clientX), y: Math.round(e.clientY), interactive, effect: changed, label: text || 'an empty area', role } });
    }, 400);
  }, true);

  let lastScroll = 0;
  let trailing: ReturnType<typeof setTimeout> | undefined;
  const onScroll = () => {
    lastScroll = clock();
    const doc = document.documentElement;
    emit('scroll', { y: Math.round(scrollY), depth: Math.min(1, +((scrollY + innerHeight) / doc.scrollHeight).toFixed(2)) });
  };
  addEventListener('scroll', () => {
    clearTimeout(trailing);
    if (clock() - lastScroll > 350) onScroll();
    else trailing = setTimeout(onScroll, 350);
  }, { passive: true });

  document.addEventListener('focusin', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.matches?.('input, textarea')) emit('field', { field: input.name || 'search', action: 'focus' }, describe(input).component);
  });
  document.addEventListener('focusout', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.matches?.('input, textarea')) emit('field', { field: input.name || 'search', action: 'leave', filled: input.value.length > 0 }, describe(input).component);
  });

  let over = '';
  let since = 0;
  let overInfo = { label: '', role: '' };
  document.addEventListener('pointerover', (e) => {
    const next = describe(e.target as Element);
    if (next.component === over) return;
    if (over && clock() - since > 1500) emit('dwell', { ms: Math.round(clock() - since), label: overInfo.label, role: overInfo.role }, over, since);
    over = next.component;
    overInfo = next;
    since = clock();
  });

  let seen = new Set<string>();
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const { component, label, role } = describe(entry.target);
      if (entry.isIntersecting && !seen.has(component)) {
        seen.add(component);
        emit('seen', { label, role }, component);
      }
    }
  }, { threshold: 0.6 });
  const scan = () => root.querySelectorAll('[data-jc-role=price], [data-jc-role=primary], [data-jc-role=gate]').forEach((el) => io.observe(el));
  new MutationObserver(scan).observe(root, { childList: true, subtree: true });

  return {
    /** For shop actions: adds the readable name of the control that caused them. */
    emit(type: string, data: TrackedEvent['data'] = {}, component = '') {
      const label = component && root.querySelector<HTMLElement>(`[data-jc="${component}"]`)?.dataset.jcLabel;
      emit(type, label ? { ...data, label } : data, component);
    },
    view(name: string, key: string) {
      page = name;
      seen = new Set();
      io.disconnect();
      emit('page', { key });
      requestAnimationFrame(scan);
    },
  };
}
