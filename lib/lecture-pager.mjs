function installLessonPager() {
  const book = document.querySelector('main[data-lesson-book]') || document.querySelector('main') || document.body;
  for (const svg of book.querySelectorAll('svg[viewBox]:not(svg svg)')) {
    const {width, height} = svg.viewBox.baseVal;
    if (width >= 240 && height >= 100) svg.classList.add('pagewise-diagram');
  }
  const authoredPages = [...book.querySelectorAll(':scope > section[data-lesson-page]')];
  const pages = authoredPages.length ? authoredPages : [...book.children].filter(child =>
    child.matches('section, article, header') || child.querySelector('h1, h2, [data-ask-section]'));
  const notifyChapter = page => parent.postMessage({type: 'knowledge-chapter',
    sectionId: page?.dataset.lessonPage || page?.querySelector('[data-ask-section]')?.dataset.askSection || null}, '*');
  if (pages.length < 2) {
    notifyChapter(pages[0] || book);
    return;
  }

  const navigation = document.createElement('nav');
  navigation.className = 'pagewise-pager';
  navigation.setAttribute('aria-label', '讲解翻页');
  const previous = document.createElement('button');
  const next = document.createElement('button');
  const count = document.createElement('span');
  previous.type = next.type = 'button';
  const arrow = direction => {
    const icon = document.createElement('span');
    icon.textContent = direction;
    icon.setAttribute('aria-hidden', 'true');
    return icon;
  };
  previous.className = 'pagewise-previous';
  next.className = 'pagewise-next';
  previous.append(arrow('‹'), '上一页');
  next.append('下一页', arrow('›'));
  count.setAttribute('role', 'status');
  navigation.append(previous, count, next);
  if (book === document.body) book.prepend(navigation);
  else book.before(navigation);

  let active = 0;
  function show(index, moveFocus = false) {
    active = index;
    pages.forEach((page, position) => {
      page.classList.add('pagewise-lesson-step');
      page.hidden = position !== index;
    });
    previous.disabled = index === 0;
    next.disabled = index === pages.length - 1;
    count.textContent = '第 ' + (index + 1) + ' 页，共 ' + pages.length + ' 页';
    notifyChapter(pages[index]);
    if (moveFocus) {
      const heading = pages[index].querySelector('h1, h2, h3') || pages[index];
      heading.tabIndex = -1;
      heading.focus({preventScroll: true});
      navigation.scrollIntoView({block: 'start'});
    }
  }
  if (authoredPages.length) {
    for (const child of book.children) {
      if (!pages.includes(child) && !child.matches('script, style')) {
        child.classList.add('pagewise-lesson-step');
        child.hidden = true;
      }
    }
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let turning = false;
  let entrance;
  async function turn(direction) {
    const index = active + direction;
    if (turning || index < 0 || index >= pages.length) return;
    if (reduced.matches || typeof pages[active].animate !== 'function') {
      show(index, true);
      return;
    }
    turning = true;
    entrance?.cancel();
    const exit = pages[active].animate([
      {opacity: 1, transform: 'translateX(0)'},
      {opacity: 0, transform: `translateX(${-direction * 12}px)`},
    ], {duration: 100, easing: 'ease-in', fill: 'forwards'});
    try {
      await exit.finished;
      show(index, true);
      entrance = pages[index].animate([
        {opacity: .3, transform: `translateX(${direction * 14}px)`},
        {opacity: 1, transform: 'translateX(0)'},
      ], {duration: 180, easing: 'ease-out'});
    } finally {
      exit.cancel();
      turning = false;
    }
  }
  previous.addEventListener('click', () => turn(-1));
  next.addEventListener('click', () => turn(1));
  show(0);
}

function reportLessonHeight() {
  let scheduled = false;
  let reportedHeight = 0;
  function measure(force = false) {
    if (force) reportedHeight = 0;
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const body = document.body;
      const height = Math.ceil(Math.max(body.scrollHeight, body.getBoundingClientRect().bottom));
      if (height > 0 && height !== reportedHeight) {
        reportedHeight = height;
        parent.postMessage({type: 'knowledge-height', height}, '*');
      }
    });
  }
  new ResizeObserver(() => measure()).observe(document.body, {box: 'border-box'});
  document.addEventListener('load', () => measure(), true);
  window.addEventListener('message', event => {
    if (event.source === parent && event.data?.type === 'knowledge-measure') measure(true);
  });
  measure();
}

export function lessonPagerMarkup({scroll = false} = {}) {
  return `<style>
:root { --pagewise-reading-width: 60rem; }
body:has(main[data-lesson-book]) > :is(header, .site-title) { display: none !important; }
html, html body, body > main, main[data-lesson-book] { background: transparent !important; }
html, html body {
  block-size: auto !important;
  min-block-size: 0 !important;
  ${scroll ? '' : 'overflow: hidden !important;'}
}
html body {
  margin: 0 !important;
  padding-inline: 0;
  padding-block-end: 0 !important;
}
main[data-lesson-book], body > main:has(> .pagewise-lesson-step) {
  box-sizing: border-box;
  inline-size: 100%;
  max-inline-size: var(--pagewise-reading-width) !important;
  max-width: var(--pagewise-reading-width) !important;
  margin-inline: auto;
  padding-inline: 0 !important;
  margin-block-end: 0 !important;
}
main > .pagewise-lesson-step, body > .pagewise-lesson-step {
  box-sizing: border-box;
  inline-size: 100% !important;
  max-inline-size: 100% !important;
  max-width: 100% !important;
  margin-block-end: 0 !important;
}
.pagewise-lesson-step figure {
  box-sizing: border-box;
  inline-size: 100% !important;
  max-inline-size: 100% !important;
  margin-inline: auto;
}
.pagewise-lesson-step :is(.pagewise-diagram, figure img) {
  display: block;
  inline-size: 100% !important;
  max-inline-size: 100% !important;
  block-size: auto !important;
  max-block-size: none;
  margin-inline: auto;
}
.pagewise-lesson-step[hidden] { display: none !important; }
.pagewise-pager {
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px;
  position: sticky; inset-block-start: 0; z-index: 20;
  box-sizing: border-box;
  max-inline-size: var(--pagewise-reading-width); margin: 4px auto 12px; padding: 8px 10px;
  border: 1px solid #e0d3c1; border-radius: 14px; background: #fffbf4; color: #4c3526;
  font: 600 clamp(.78rem, 2.8vw, .98rem)/1.3 system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
}
.pagewise-pager button {
  display: inline-flex; align-items: center; gap: 6px;
  min-block-size: 44px; padding: 4px clamp(7px, 2.5vw, 15px); white-space: nowrap; font: inherit;
  border: 1px solid #dccbb5; border-radius: 8px;
  cursor: pointer;
}
.pagewise-pager button span { font-size: 1.45em; line-height: 1; }
.pagewise-pager .pagewise-previous { justify-self: start; background: transparent; color: #603e2d; }
.pagewise-pager .pagewise-next { justify-self: end; background: #684637; color: #fffaf3; border-color: #684637; }
.pagewise-pager .pagewise-previous:not(:disabled):hover { background: #f1e7da; }
.pagewise-pager .pagewise-next:not(:disabled):hover { background: #523328; }
.pagewise-pager button:disabled { color: #786653; background: transparent; border-color: transparent; cursor: default; }
.pagewise-pager button:focus-visible { outline: 2px solid #56331f; outline-offset: 3px; }
@media (hover: hover) and (pointer: fine) {
  body button:not(:disabled) {
    cursor: pointer;
    transition: translate 150ms ease-out, box-shadow 150ms ease-out, background-color 150ms ease-out;
  }
  body button:not(:disabled):hover {
    translate: 0 -2px;
    box-shadow: inset 0 0 0 100vmax rgb(0 0 0 / 8%), 0 8px 16px -8px #3b281963;
  }
}
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: reduce) {
  body button:not(:disabled) { transition: none; }
  body button:not(:disabled):hover { translate: none; }
}
</style><script>(${installLessonPager.toString()})();(${reportLessonHeight.toString()})();</script>`;
}
