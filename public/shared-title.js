const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function sharedTitleTransition(source, update, destination) {
  const title = source?.querySelector?.('.project-card-content > strong');
  if (!title || reducedMotion.matches || typeof document.startViewTransition !== 'function') {
    return update();
  }
  let target;
  title.style.viewTransitionName = 'shared-title';
  const transition = document.startViewTransition(async () => {
    title.style.removeProperty('view-transition-name');
    await update();
    const resolved = typeof destination === 'function' ? destination() : destination;
    if (resolved instanceof Element && resolved.isConnected && resolved.getClientRects().length) {
      target = resolved;
      target.style.viewTransitionName = 'shared-title';
    }
  });
  const cleanup = () => {
    title.style.removeProperty('view-transition-name');
    target?.style.removeProperty('view-transition-name');
  };
  transition.finished.then(cleanup, cleanup);
  return transition.updateCallbackDone;
}
