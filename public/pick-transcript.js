// 从整篇讲稿中按段落挑选：不再一次性铺开全部文字，而是切分为可点选的段落。
const SEGMENT_LIMIT = 150; // 超过这个长度默认折叠，可手动展开

function splitTranscript(raw) {
 const normalized = raw.replace(/\[(\d{1,3}:\d{2})\]\s*/g, '\n\n[$1] ').trim();
 const blocks = normalized.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
 const segments = [];
 for (const block of blocks) {
  const mark = block.match(/^\[(\d{1,3}:\d{2})\]\s*/);
  const time = mark ? mark[1] : '';
  const body = (mark ? block.slice(mark[0].length) : block).trim();
  if (!body) continue;
  if (body.length <= 300) { segments.push({time, text: body}); continue; }
  // 超长段落按中文标点切成句子，再按长度合并，避免出现一整屏的文字墙。
  const parts = body.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [body];
  let buffer = '';
  for (const part of parts) {
   if (buffer && buffer.length + part.length > 260) { segments.push({time: '', text: buffer.trim()}); buffer = ''; }
   buffer += part;
  }
  if (buffer.trim()) segments.push({time: '', text: buffer.trim()});
 }
 // 收尾：过短的碎片（如一句话的尾巴）并入上一段，避免列表里出现孤零零一小条。
 const merged = [];
 for (const segment of segments) {
  const last = merged[merged.length - 1];
  if (last && segment.text.length < 30 && last.text.length + segment.text.length <= 280) {
   last.text = last.text + segment.text;
   continue;
  }
  merged.push({time: segment.time, text: segment.text});
 }
 return merged;
}

export function pickTranscript({api, getProjectId, onPick}) {
 const dialog = document.createElement('dialog');
 dialog.className = 'pick-dialog';
 dialog.setAttribute('aria-label', '从整篇音频中选取');
 dialog.innerHTML = `<header class="dialog-head"><div><h2>从整篇音频中选取</h2><p class="hint">讲稿已按段落切分。点击段落选中，按住 Shift 可连选，超长段落可展开查看。</p></div><button class="dialog-close" data-action="close" aria-label="关闭">✕</button></header>
<div class="pick-toolbar" data-field="toolbar"><label class="pick-search"><span class="sr-only">搜索讲稿</span><input type="search" data-field="search" placeholder="搜索关键词，快速定位段落" autocomplete="off"></label><div class="pick-tools"><button type="button" class="quiet small" data-action="all">全选</button><button type="button" class="quiet small" data-action="none">清空</button></div><span class="pick-count" data-field="count">已选 0 段</span></div>
<ol class="pick-list" data-field="list" aria-label="讲稿段落"></ol>
<p class="pick-empty" data-field="noresult" hidden>没有段落包含这个关键词，换个说法试试。</p>
<div class="pick-empty" data-field="empty" hidden><p data-field="empty-text"></p><button class="primary" data-action="open-materials">去导入整篇录音</button></div>
<p class="pick-status" data-field="status" role="status"></p>
<footer class="dialog-actions"><span class="hint" data-field="selection">点击段落开始选择</span><div class="row"><button data-action="cancel">取消</button><button class="quiet" data-action="replace" hidden>替换本页原文</button><button class="primary" data-action="insert" disabled>插入到本页原文</button></div></footer>`;
 document.body.append(dialog);

 const find = s => dialog.querySelector(s);
 const field = n => find('[data-field="' + n + '"]');
 const action = n => find('[data-action="' + n + '"]');
 const list = field('list'), search = field('search'), toolbar = field('toolbar');
 const status = t => { field('status').textContent = t; };

 let segments = [], refs = [], anchor = null;

 const chosen = () => refs.filter(r => r.checked);

 function sync() {
  const picked = chosen();
  const chars = picked.reduce((n, r) => n + r.text.length, 0);
  refs.forEach(r => {
   r.li.dataset.checked = String(r.checked);
   r.box.setAttribute('aria-checked', String(r.checked));
  });
  field('count').textContent = picked.length
   ? '已选 ' + picked.length + ' 段 · ' + chars.toLocaleString('zh-CN') + ' 字'
   : '已选 0 段';
  field('selection').textContent = picked.length
   ? '将插入 ' + picked.length + ' 段，共 ' + chars.toLocaleString('zh-CN') + ' 字'
   : (search.value.trim() ? '当前筛选结果中尚未选择' : '点击段落开始选择');
  action('insert').disabled = !picked.length;
  action('replace').disabled = !picked.length;
 }

 function render() {
  list.replaceChildren();
  refs = segments.map((segment, index) => {
   const li = document.createElement('li');
   li.className = 'pick-item';
   li.dataset.i = String(index);
   const box = document.createElement('span');
   box.className = 'pick-box';
   box.setAttribute('role', 'checkbox');
   box.setAttribute('aria-checked', 'false');
   box.setAttribute('aria-label', '选择第 ' + (index + 1) + ' 段');
   box.tabIndex = 0;
   const number = document.createElement('span');
   number.className = 'pick-seg-index';
   number.textContent = String(index + 1).padStart(2, '0');
   const body = document.createElement('span');
   body.className = 'pick-seg-body';
   if (segment.time) {
    const time = document.createElement('span');
    time.className = 'pick-seg-time';
    time.textContent = segment.time;
    body.append(time);
   }
   const text = document.createElement('span');
   text.className = 'pick-seg-text';
   text.textContent = segment.text;
   body.append(text);
   box.append(number, body);
   li.append(box);
   if (segment.text.length > SEGMENT_LIMIT) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'pick-more';
    more.textContent = '展开';
    more.addEventListener('click', () => {
     const expanded = li.dataset.expanded !== 'true';
     li.dataset.expanded = String(expanded);
     more.textContent = expanded ? '收起' : '展开';
    });
    li.append(more);
   }
   list.append(li);
   return {li, box, checked: false, text: segment.text};
  });
  list.scrollTop = 0;
  anchor = null;
 }

 function filter() {
  const query = search.value.trim().toLowerCase();
  let visible = 0;
  refs.forEach(r => {
   const hit = !query || r.text.toLowerCase().includes(query);
   r.li.hidden = !hit;
   if (hit) visible++;
  });
  field('noresult').hidden = visible > 0 || !refs.length;
  list.hidden = visible === 0;
  sync();
 }

 list.addEventListener('click', event => {
  if (event.target.closest('.pick-more')) return;
  const item = event.target.closest('.pick-item');
  if (!item || item.hidden) return;
  const index = Number(item.dataset.i);
  const value = !refs[index].checked;
  if (event.shiftKey && anchor !== null) {
   const from = Math.min(anchor, index), to = Math.max(anchor, index);
   for (let i = from; i <= to; i++) if (!refs[i].li.hidden) refs[i].checked = value;
  }
  refs[index].checked = value;
  status('');
  sync();
  anchor = index;
 });

 list.addEventListener('keydown', event => {
  const box = event.target.closest('.pick-box');
  if (!box || (event.key !== ' ' && event.key !== 'Enter')) return;
  event.preventDefault();
  const index = Number(box.closest('.pick-item').dataset.i);
  refs[index].checked = !refs[index].checked;
  status('');
  sync();
  anchor = index;
 });

 action('all').addEventListener('click', () => {
  refs.forEach(r => { if (!r.li.hidden) r.checked = true; });
  sync();
 });
 action('none').addEventListener('click', () => {
  refs.forEach(r => { r.checked = false; });
  anchor = null;
  sync();
 });
 search.addEventListener('input', filter);

 async function open({replaceable = false} = {}) {
  status('');
  field('empty').hidden = true;
  field('noresult').hidden = true;
  list.hidden = false;
  toolbar.hidden = false;
  search.value = '';
  action('replace').hidden = !replaceable;
  action('replace').disabled = true;
  action('insert').disabled = true;
  const materials = await api('/projects/' + getProjectId() + '/materials');
  const text = materials.transcript.trim()
   ? materials.transcript.trim()
   : materials.chunks.map((chunk, i) => '[' + Math.floor(i * 110 / 60) + ':' + String(i * 110 % 60).padStart(2, '0') + '] ' + chunk).join('\n\n');
  segments = splitTranscript(text);
  if (!segments.length) {
   toolbar.hidden = true;
   list.hidden = true;
   field('noresult').hidden = true;
   field('empty').hidden = false;
   field('empty-text').textContent = materials.audio
    ? '整篇录音还没有转写文字。请先在「整篇录音与讲稿」中开始语音转文字。'
    : '当前项目还没有整篇录音。请先在「整篇录音与讲稿」上传整场分享的录音，或导入 TXT 讲稿。';
   action('insert').disabled = true;
   action('replace').disabled = true;
   dialog.showModal();
   return;
  }
  render();
  filter();
  dialog.showModal();
  search.focus({preventScroll: true});
 }

 async function submit(replace) {
  const text = chosen().map(r => r.text).join('\n\n');
  if (!text) { status('请先选择要插入的段落。'); return; }
  try {
   await onPick(text, {replace});
   dialog.close();
  } catch (e) { status(e.message); }
 }

 action('close').onclick = action('cancel').onclick = () => dialog.close();
 action('insert').onclick = () => submit(false);
 action('replace').onclick = () => submit(true);
 action('open-materials').onclick = () => { dialog.close(); document.getElementById('project-materials').click(); };
 return {open};
}
