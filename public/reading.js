import {drawReadingCard} from './reading-card.js';
import {projectChoice} from './projects.js';
import {projectGallery} from './project-gallery.js';
import {sharedTitleTransition} from './shared-title.js';

const $ = id => document.getElementById(`reading-${id}`);
const bookGallery = projectGallery($('book-projects'));
const sourceFields = {source: 'source', thoughts: 'thoughts'};
const cardFields = {quote: 'quote', title: 'card-book', author: 'card-author', insight: 'insight'};
const steps = ['source', 'expert', 'card'];
const expertStyleNames = {approachable: '接地气', rigorous: '严谨有逻辑'};
const backgroundUrl = id => `/api/reading/backgrounds/${id}`;
let note;
let book;
let notes = [];
let backgrounds = [];
let step = 'source';
let backgroundId = '';
let busy = false;
let previewVersion = 0;
let previewPhoto;
const tiltSurface = $('preview-tilt');
const tiltMotion = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
let tiltFrame = 0;
let tiltPointer;

function resetPreviewTilt() {
  if (tiltFrame) cancelAnimationFrame(tiltFrame);
  tiltFrame = 0;
  tiltSurface.removeAttribute('data-tilting');
}

tiltSurface.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || !tiltMotion.matches || !note?.card) return;
  tiltPointer = event;
  if (tiltFrame) return;
  tiltFrame = requestAnimationFrame(() => {
    tiltFrame = 0;
    const rect = tiltSurface.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((tiltPointer.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((tiltPointer.clientY - rect.top) / rect.height) * 2 - 1;
    const scale = 8 / Math.max(1, Math.hypot(x, y));
    tiltSurface.style.setProperty('--tilt-x', `${-y * scale}deg`);
    tiltSurface.style.setProperty('--tilt-y', `${x * scale}deg`);
    tiltSurface.setAttribute('data-tilting', '');
  });
}, {passive: true});
tiltSurface.addEventListener('pointerleave', resetPreviewTilt);
tiltSurface.addEventListener('pointercancel', resetPreviewTilt);
tiltMotion.addEventListener('change', resetPreviewTilt);

async function request(path = '', method = 'GET', body) {
  const options = {method};
  if (body instanceof FormData) options.body = body;
  else if (body !== undefined) {
    options.headers = {'Content-Type': 'application/json'};
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/reading${path}`, options);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || '请求失败，请稍后重试。');
  return result;
}

function status(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
}

function values(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, id]) => [key, $(id).value]));
}

function fill(fields, data) {
  for (const [key, id] of Object.entries(fields)) $(id).value = data?.[key] || '';
}

function changed(data, baseline) {
  return Object.fromEntries(Object.entries(data).filter(([key, value]) => value !== baseline[key]));
}

function availableBackground(id) {
  return backgrounds.some(asset => asset.id === id) ? id : backgrounds[0]?.id ?? '';
}

function pending() {
  if (!note) return {};
  const patch = changed(values(sourceFields), note);
  if (note.card) {
    const edits = changed(values(cardFields), note.card);
    if (Object.keys(edits).length) patch.card = edits;
    if (backgroundId !== availableBackground(note.backgroundId)) patch.backgroundId = backgroundId;
  }
  return patch;
}

function expertCurrent() {
  return note?.expert?.sourceVersion === note?.sourceVersion && Boolean(note?.expert);
}

function cardCurrent() {
  return Boolean(note?.card) && note.card.sourceVersion === note.sourceVersion && note.card.expertVersion === note.expertVersion;
}

function quoteValid() {
  const quote = $('quote').value;
  return Boolean(quote.trim()) && $('source').value.includes(quote);
}

function downloadProblem() {
  if (!note?.card) return '请先生成分享卡片。';
  if (!quoteValid()) return '请选择原文中的连续片段作为摘录。';
  if ([$('card-book'), $('card-author'), $('insight')].some(field => !field.value.trim())) return '请填写书名、作者和核心观点。';
  return '';
}

function availability() {
  document.querySelectorAll('#reading-app button, #reading-app input, #reading-app textarea:not([readonly]), #reading-books button, #reading-books input')
    .forEach(control => { control.disabled = busy; });
  const sourceChanged = note && Object.keys(changed(values(sourceFields), note)).length > 0;
  const canGenerateCard = !busy && expertCurrent() && !sourceChanged;
  $('generate-card').disabled = !canGenerateCard;
  $('regenerate-card').disabled = !canGenerateCard;
  $('generate-expert').disabled = busy || !$('source').value.trim();
  $('regenerate-expert').disabled = $('generate-expert').disabled;
  const problem = downloadProblem();
  $('download').disabled = busy || Boolean(problem);
  $('download-help').hidden = !problem;
  $('download-help').textContent = problem;
  $('quote').setAttribute('aria-invalid', String(Boolean(note?.card) && !quoteValid()));
  $('expert-stale').hidden = !note?.expert || (expertCurrent() && !sourceChanged);
  $('card-stale').hidden = !note?.card || (cardCurrent() && !sourceChanged);
  $('save').textContent = Object.keys(pending()).length ? '保存修改' : '已保存';
  $('save').disabled = busy || !Object.keys(pending()).length;
}

async function task(action, message = '正在处理…', report = status) {
  if (busy) return;
  busy = true;
  report(message);
  availability();
  try {
    report(await action() || '');
  } catch (error) {
    report(error.message, true);
  } finally {
    busy = false;
    availability();
  }
}

function showStep(value, {focusPanel = false} = {}) {
  const panel = $(`${value}-panel`);
  const changedStep = value !== step;
  const navigation = $('workspace').querySelector('.reading-tabs');
  if (changedStep) {
    navigation.classList.remove('is-switching');
    void navigation.offsetWidth;
    navigation.classList.add('is-switching');
  }
  navigation.style.setProperty('--active-step', steps.indexOf(value));
  panel.dataset.direction = steps.indexOf(value) < steps.indexOf(step) ? 'back' : 'forward';
  step = value;
  for (const id of steps) $(`${id}-panel`).hidden = id !== step;
  for (const button of $('app').querySelectorAll('[data-reading-step]')) {
    if (button.dataset.readingStep === step) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  if (step === 'card') refreshPreview();
  if (focusPanel) {
    const heading = panel.querySelector('h2');
    heading.tabIndex = -1;
    heading.focus({preventScroll: true});
  }
  if (changedStep) {
    if (panel.getBoundingClientRect().top < navigation.getBoundingClientRect().bottom) {
      panel.scrollIntoView({block: 'start'});
    }
  }
}

function renderList() {
  $('list').replaceChildren(...notes.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reading-note-button';
    const label = document.createElement('strong');
    label.textContent = `笔记 ${String(index + 1).padStart(2, '0')}`;
    const summary = document.createElement('small');
    summary.textContent = item.excerpt || '待补充书页原文';
    button.append(label, summary);
    if (item.id === note?.id) button.setAttribute('aria-current', 'true');
    button.onclick = () => task(async () => {
      if (item.id === note?.id) return;
      await save();
      accept(await request(`/${item.id}`));
      showStep('source');
    });
    return button;
  }));
}

function renderPhotos() {
  const photo = note?.photos?.at(-1);
  $('photos').closest('label').hidden = Boolean(photo);
  const list = $('photo-list');
  list.replaceChildren();
  if (!photo) return;

  const url = `/api/reading/${note.id}/photos/${photo.id}`;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  const image = document.createElement('img');
  image.src = url;
  image.alt = '查看书页原图';
  link.append(image);

  const actions = document.createElement('div');
  actions.className = 'reading-photo-actions';
  const replace = document.createElement('button');
  replace.type = 'button';
  replace.className = 'reading-photo-replace';
  const replaceIcon = document.createElement('span');
  replaceIcon.className = 'reading-replace-icon';
  replaceIcon.setAttribute('aria-hidden', 'true');
  replaceIcon.textContent = '↻';
  replace.append(replaceIcon, '重新上传');
  replace.onclick = () => $('photos').click();
  actions.append(replace);
  if (note.recognized.includes(photo.id)) {
    const done = document.createElement('span');
    done.className = 'reading-photo-recognized';
    done.textContent = '✓ 已识别';
    actions.append(done);
  } else {
    const scan = document.createElement('button');
    scan.type = 'button';
    scan.className = 'reading-photo-ocr';
    const icon = document.createElement('span');
    icon.className = 'reading-scan-icon';
    icon.setAttribute('aria-hidden', 'true');
    scan.append(icon, '开始识别文字');
    scan.onclick = () => generate('ocr', photo.id);
    actions.append(scan);
  }
  list.append(link, actions);
}

function renderBackgrounds() {
  $('background-empty').hidden = Boolean(backgrounds.length);
  $('background-picker').hidden = !backgrounds.length;
  $('background-list').replaceChildren(...backgrounds.map(({id, name}) => {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'reading-background';
    input.id = `reading-background-${id}`;
    input.checked = id === backgroundId;
    input.onchange = () => {
      backgroundId = id;
      availability();
      refreshPreview();
    };
    const label = document.createElement('label');
    label.htmlFor = input.id;
    label.title = name;
    const sample = document.createElement('img');
    sample.src = backgroundUrl(id);
    sample.alt = '';
    sample.decoding = 'async';
    const caption = document.createElement('span');
    caption.textContent = name;
    label.append(sample, caption);
    const option = document.createElement('div');
    option.className = 'reading-background-option';
    option.append(input, label);
    return option;
  }));
}

function accept(next) {
  const expertStyle = next.expert?.style;
  if (next.id !== note?.id || expertStyle !== note?.expert?.style) {
    $(`style-${Object.hasOwn(expertStyleNames, expertStyle) ? expertStyle : 'rigorous'}`).checked = true;
  }
  note = next;
  const index = notes.findIndex(item => item.id === note.id);
  const item = {id: note.id, excerpt: note.source.trim().slice(0, 60)};
  if (index < 0) notes.push(item);
  else notes[index] = item;
  backgroundId = availableBackground(note.backgroundId);
  $('welcome').hidden = true;
  $('workspace').hidden = false;
  $('title').textContent = book.title ? `《${book.title}》` : '未命名书籍';
  $('book-author').textContent = book.author || '作者未填写';
  $('note-number').textContent = `笔记 ${String((index < 0 ? notes.length - 1 : index) + 1).padStart(2, '0')}`;
  fill(sourceFields, note);
  fill(cardFields, note.card);
  $('quote-source').value = note.source;
  $('expert-text').textContent = note.expert?.text || '添加精选片段后，生成一段简短解读。';
  $('expert-text').classList.toggle('is-empty', !note.expert);
  $('expert-style-used').textContent = expertStyleNames[expertStyle] || '';
  $('expert-style-used').hidden = !Object.hasOwn(expertStyleNames, expertStyle);
  $('regenerate-expert').textContent = note.expert ? '重新生成' : '生成专家理解';
  $('card-empty').hidden = Boolean(note.card);
  $('card-content').hidden = !note.card;
  $('regenerate-card').textContent = note.card ? '重新生成卡片' : '生成分享卡片';
  renderList();
  renderPhotos();
  renderBackgrounds();
  availability();
  refreshPreview();
}

async function save({skipCard = false} = {}) {
  const patch = pending();
  if (skipCard) delete patch.card;
  if (!Object.keys(patch).length) return;
  accept(await request(`/${note.id}`, 'PATCH', {revision: note.revision, ...patch}));
}

const generatingText = {ocr: '正在识别书页照片…', expert: '正在生成 AI 专家理解…', card: '正在生成读书分享卡片…'};
function generate(kind, photoId) {
  const style = kind === 'expert' ? $('expert-styles').querySelector('input:checked').value : undefined;
  task(async () => {
    await save({skipCard: kind === 'card' && !quoteValid()});
    accept(await request(`/${note.id}/generate/${kind}`, 'POST', {revision: note.revision, photoId, style}));
    if (kind !== 'ocr') showStep(kind, {focusPanel: true});
    return kind === 'ocr' ? '已将识别结果追加到原文，请对照照片校对。' : '生成结果已保存。';
  }, generatingText[kind]);
}

function create() {
  task(async () => {
    await save();
    accept(await request(`/books/${book.id}/notes`, 'POST', {}));
    showStep('source', {focusPanel: true});
  });
}

function bookStatus(text, error = false) {
  $('book-status').textContent = text;
  $('book-status').classList.toggle('error', error);
}

function useBook(selected, entries, first) {
  book = selected;
  note = undefined;
  notes = entries;
  $('new').hidden = false;
  $('welcome-title').textContent = book.title ? `《${book.title}》` : '未命名书籍';
  $('welcome-description').textContent = '在这本书里添加第一条读书笔记。';
  $('start').textContent = '新建第一条读书笔记';
  $('welcome').hidden = Boolean(first);
  $('workspace').hidden = !first;
  showStep('source');
  if (first) accept(first);
  else renderList();
  status('');
  $('books').close();
}

async function selectReadingBook(selected, source) {
  if (selected.id === book?.id) {
    $('books').close();
    return;
  }
  await save();
  const entries = await request(`/books/${selected.id}/notes`);
  const first = entries.length ? await request(`/${entries[0].id}`) : null;
  await sharedTitleTransition(source, () => useBook(selected, entries, first),
    () => $('workspace').hidden ? $('welcome-title') : $('title'));
}

export function switchReadingBook(selected) {
  if (busy) throw new Error('请等待当前读书笔记操作完成。');
  return task(() => selectReadingBook(selected), '正在打开书籍项目…');
}

export const activeReadingBook = () => book?.id;

function renderBooks(books) {
  const list = $('book-projects');
  list.replaceChildren();
  if (!books.length) {
    const empty = document.createElement('p');
    empty.className = 'project-empty';
    empty.textContent = '书目还没有项目。添加一本书即可开始记录。';
    list.append(empty);
  }
  bookGallery.show(books.map(selected => {
    const title = selected.title || '未命名书籍';
    const details = `${selected.author || '作者未填写'} · ${selected.noteCount} 条笔记`;
    const button = projectChoice(title, details, event => task(() => selectReadingBook(selected, event.currentTarget), '正在打开书籍项目…', bookStatus), selected.thumbnail);
    if (selected.id === book?.id) button.setAttribute('aria-current', 'true');
    return button;
  }));
}

function photoFor(id) {
  if (!id) return Promise.resolve(null);
  if (previewPhoto?.id !== id) {
    const image = new Image();
    image.src = backgroundUrl(id);
    previewPhoto = {id, image, ready: image.decode()};
  }
  const {image, ready} = previewPhoto;
  return ready.then(() => image);
}

async function paintPreview() {
  if (!note?.card || step !== 'card') return false;
  const version = ++previewVersion;
  const photo = await photoFor(backgroundId);
  if (version !== previewVersion || step !== 'card') return false;
  const card = values(cardFields);
  if (!quoteValid()) card.quote = '';
  drawReadingCard($('preview'), card, photo);
  return true;
}

function refreshPreview() {
  paintPreview().catch(() => status('背景图片读取失败，请重新选择背景。', true));
}

function uploadPhotos(files) {
  if (!files.length) return;
  if (files.length !== 1) {
    status('每条读书笔记只能上传一张照片，请选择一张。', true);
    return;
  }
  const [file] = files;
  if (!/^image\/(?:jpeg|png|webp)$/i.test(file.type) && !/\.(?:jpe?g|png|webp)$/i.test(file.name)) {
    status('请选择 PNG、JPEG 或 WebP 格式的书页照片。', true);
    return;
  }
  task(async () => {
    await save();
    const form = new FormData();
    form.append('file', file);
    form.append('revision', note.revision);
    accept(await request(`/${note.id}/photos`, 'POST', form));
    return '书页照片已上传，点击照片下方的按钮识别文字。';
  }, '正在上传图片…');
}

$('new').onclick = create;
$('start').onclick = () => book ? create() : openReading();
$('books-close').onclick = () => $('books').close();
$('books').addEventListener('cancel', event => { if (busy) event.preventDefault(); });
$('books').addEventListener('close', () => {
  if ($('app').hidden || document.querySelector('dialog[open]')) return;
  document.getElementById('project-switch-trigger').focus({preventScroll: true});
});
$('book-create').onsubmit = event => {
  event.preventDefault();
  task(async () => {
    await save();
    const selected = await request('/books', 'POST', {title: $('book').value, author: $('author').value});
    event.target.reset();
    renderBooks(await request('/books'));
    const first = await request(`/books/${selected.id}/notes`, 'POST', {});
    useBook(selected, [], first);
  }, '正在创建书籍项目…', bookStatus);
};
$('save').onclick = () => task(async () => { await save(); return '修改已保存。'; });
$('photos').onchange = event => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  uploadPhotos(files);
};
const photoShelf = $('photo-shelf');
photoShelf.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
  photoShelf.classList.toggle('is-dragging', !busy);
});
photoShelf.addEventListener('dragleave', event => {
  if (!photoShelf.contains(event.relatedTarget)) photoShelf.classList.remove('is-dragging');
});
photoShelf.addEventListener('drop', event => {
  photoShelf.classList.remove('is-dragging');
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  if (!busy && note) uploadPhotos(Array.from(event.dataTransfer.files));
});
$('generate-expert').onclick = () => showStep('expert', {focusPanel: true});
$('regenerate-expert').onclick = () => generate('expert');
$('generate-card').onclick = $('regenerate-card').onclick = () => generate('card');
$('use-selection').onclick = () => {
  const source = $('quote-source');
  const quote = source.value.slice(source.selectionStart, source.selectionEnd);
  if (!quote.trim() || quote.length > 240) return status('请先选中 1–240 字的连续原文。', true);
  $('quote').value = quote;
  $('quote').dispatchEvent(new Event('input'));
  $('quote').focus();
  status('已填入选中的原文。');
};
for (const button of $('app').querySelectorAll('[data-reading-step]')) {
  button.onclick = () => {
    $('quote-source').value = $('source').value;
    showStep(button.dataset.readingStep);
  };
}
for (const id of [...Object.values(sourceFields), ...Object.values(cardFields)]) $(id).addEventListener('input', () => {
  availability();
  refreshPreview();
});
$('download').onclick = () => task(async () => {
  await save();
  const problem = downloadProblem();
  if (problem) throw new Error(problem);
  if (!(await paintPreview())) throw new Error('卡片预览尚未就绪，请重试。');
  const blob = await new Promise(resolve => $('preview').toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('卡片图片生成失败，请重试。');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${note.card.title.trim().replace(/[\\/:*?"<>|]/g, ' ').slice(0, 80)}-读书分享.png`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return '卡片已生成 PNG。';
});
window.addEventListener('beforeunload', event => {
  if (!Object.keys(pending()).length) return;
  event.preventDefault();
  event.returnValue = '';
});

export function openReading() {
  if (busy || $('books').open) return;
  $('book-projects').replaceChildren();
  bookStatus('');
  $('books').showModal();
  task(async () => {
    const [books, availableBackgrounds] = await Promise.all([request('/books'), request('/backgrounds')]);
    backgrounds = availableBackgrounds;
    renderBooks(books);
  }, '正在载入书籍项目…', bookStatus);
}
