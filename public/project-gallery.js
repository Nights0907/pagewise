const slots = 6;
const step = 360 / slots;
const motion = matchMedia('(prefers-reduced-motion: reduce)');

export function projectGallery(container) {
  const scene = document.createElement('div');
  scene.className = 'project-gallery-scene';
  const ring = document.createElement('div');
  ring.className = 'project-gallery-ring';
  scene.append(ring);
  const controls = document.createElement('div');
  controls.className = 'project-gallery-controls';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const groups = document.createElement('span');
  let cards = [];
  let group = 0;
  let faces = [];
  let position = 0;
  let front = 0;
  let drag;
  let wheelTimer;
  let ignoreClick = false;

  function control(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }
  const previous = control('上一张', () => turn(front - 1));
  const next = control('下一张', () => turn(front + 1));
  const previousGroup = control('上一组', () => showGroup(group - 1));
  const nextGroup = control('下一组', () => showGroup(group + 1));
  controls.append(previous, status, next, previousGroup, groups, nextGroup);

  const wrapped = index => ((index % slots) + slots) % slots;
  const clamp = index => faces.length === slots ? index : Math.max(0, Math.min(faces.length - 1, index));

  function rotate(index, animate) {
    position = index;
    ring.classList.toggle('is-settling', animate);
    ring.style.setProperty('--turn', -index * step + 'deg');
    for (const [slot, face] of faces.entries()) {
      const alignment = Math.cos((slot - index) * Math.PI / 3);
      face.style.setProperty('--card-light', String(.45 + .55 * Math.max(0, alignment)));
    }
    previous.setAttribute('aria-disabled', String(faces.length < slots && front === 0));
    next.setAttribute('aria-disabled', String(faces.length < slots && front === faces.length - 1));
  }

  function turn(index, animate = true) {
    front = clamp(index);
    rotate(front, animate);
    for (const [slot, face] of faces.entries()) {
      const isFront = slot === wrapped(front);
      face.classList.toggle('is-front', isFront);
      face.firstElementChild.tabIndex = isFront ? 0 : -1;
      face.firstElementChild.setAttribute('aria-hidden', String(!isFront));
    }
    status.textContent = `${group * slots + wrapped(front) + 1} / ${cards.length}`;
  }

  function showGroup(index, selected = 0) {
    clearTimeout(wheelTimer);
    const total = Math.ceil(cards.length / slots);
    if (index < 0 || index >= total) return;
    group = index;
    faces = cards.slice(group * slots, (group + 1) * slots).map((card, slot) => {
      const face = document.createElement('div');
      face.className = 'project-gallery-face';
      face.style.setProperty('--card-angle', slot * step + 'deg');
      face.append(card);
      return face;
    });
    ring.replaceChildren(...faces);
    previous.hidden = next.hidden = faces.length < 2;
    previousGroup.hidden = nextGroup.hidden = groups.hidden = total < 2;
    previousGroup.setAttribute('aria-disabled', String(group === 0));
    nextGroup.setAttribute('aria-disabled', String(group === total - 1));
    groups.textContent = `第 ${group + 1} 组，共 ${total} 组`;
    turn(selected, false);
  }

  scene.addEventListener('click', event => {
    const slot = faces.indexOf(event.target.closest('.project-gallery-face'));
    if (ignoreClick || (slot >= 0 && slot !== wrapped(front))) {
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!ignoreClick && slot >= 0) {
        const delta = ((slot - wrapped(front) + 9) % slots) - 3;
        turn(faces.length === slots ? front + delta : slot);
      }
    }
  }, true);
  scene.addEventListener('pointerdown', event => {
    if (faces.length < 2 || event.button !== 0 || event.target.closest('button:disabled')) return;
    clearTimeout(wheelTimer);
    ignoreClick = false;
    drag = {id: event.pointerId, start: event.clientX, base: position, last: event.clientX,
      time: event.timeStamp, velocity: 0, moved: false};
  });
  scene.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const distance = event.clientX - drag.start;
    if (!drag.moved && Math.abs(distance) < 7) return;
    if (!drag.moved) scene.setPointerCapture(event.pointerId);
    drag.moved = true;
    drag.velocity = (drag.last - event.clientX) / Math.max(1, event.timeStamp - drag.time);
    drag.last = event.clientX;
    drag.time = event.timeStamp;
    rotate(clamp(drag.base - distance / 145), false);
  });
  function finishDrag(event) {
    if (drag?.id !== event.pointerId) return;
    if (drag.moved) {
      ignoreClick = true;
      setTimeout(() => { ignoreClick = false; }, 0);
      const speed = event.timeStamp - drag.time < 100 && !motion.matches ? drag.velocity : 0;
      const inertia = Math.max(-2.2, Math.min(2.2, speed));
      turn(Math.round(position + inertia));
    }
    drag = undefined;
  }
  scene.addEventListener('pointerup', finishDrag);
  scene.addEventListener('pointercancel', finishDrag);
  scene.addEventListener('pointerleave', event => { if (drag && !drag.moved) finishDrag(event); });
  scene.addEventListener('wheel', event => {
    if (faces.length < 2 || event.ctrlKey) return;
    event.preventDefault();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    rotate(clamp(position + delta * (event.deltaMode ? .22 : .009)), false);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => turn(Math.round(position)), 140);
  }, {passive: false});

  return {
    show(items) {
      cards = items;
      if (!cards.length) return;
      const selected = Math.max(0, cards.findIndex(card => card.hasAttribute('aria-current')));
      container.replaceChildren(scene, controls);
      showGroup(Math.floor(selected / slots), selected % slots);
    }
  };
}
