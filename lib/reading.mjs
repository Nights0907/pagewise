import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import multer from 'multer';
import {fail} from './store.mjs';
import {readingExpertStyles} from './ai.mjs';

const idPattern = /^[a-f0-9-]{36}$/;
const sourceFields = {title: 150, author: 120, source: 60000, thoughts: 12000};
const cardFields = {quote: 240, title: 150, author: 120, insight: 400};
const cardBackgrounds = [
  {id: 'bg1', name: '暖粉书页', file: 'bg1.png'},
  {id: 'bg2', name: '复古花笺', file: 'bg2.png'},
  {id: 'bg3', name: '清绿方格', file: 'bg3.png'},
  {id: 'bg4', name: '浅蓝手账', file: 'bg4.png'},
];
const upload = multer({storage: multer.memoryStorage(), defParamCharset: 'utf8', limits: {fileSize: 10 * 1024 * 1024, files: 1, fields: 1}}).single('file');

function fields(body, limits) {
  const patch = {};
  for (const [key, max] of Object.entries(limits)) {
    if (!(key in body)) continue;
    const value = body[key];
    if (typeof value !== 'string' || value.length > max) throw fail(`文字格式无效或超过 ${max} 字。`);
    patch[key] = value.replace(/\r\n?/g, '\n');
  }
  return patch;
}

function writeJson(path, value) {
  writeFileSync(path + '.tmp', JSON.stringify(value, null, 2));
  renameSync(path + '.tmp', path);
  return value;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function mimeType(buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'image/jpeg';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  throw fail('请选择 PNG、JPEG 或 WebP 图片。');
}

function exactQuote(source, suggested) {
  if (typeof suggested === 'string' && suggested.trim() && suggested.length <= 240 && source.includes(suggested)) return suggested;
  const excerpt = source.trim().slice(0, 240).replace(/[\uD800-\uDBFF]$/u, '').trimEnd();
  return excerpt.match(/^[\s\S]+?[。！？.!?](?=\s|[^\x00-\x7F]|$)/u)?.[0] || excerpt;
}

export function installReading(app, {dataDir, ai}) {
  const notesDir = join(dataDir, 'reading');
  const assetDir = join(notesDir, 'assets');
  mkdirSync(assetDir, {recursive: true});
  const jobs = new Set();
  const notePath = id => join(notesDir, `note-${id}.json`);
  const bookPath = id => join(notesDir, `book-${id}.json`);
  const assetPath = asset => join(assetDir, asset.id);
  const save = note => writeJson(notePath(note.id), note);
  const localRecords = type => readdirSync(notesDir).filter(name => name.startsWith(`${type}-`) && name.endsWith('.json'))
    .map(name => readJson(join(notesDir, name)));
  const getStoredNote = id => {
    if (!idPattern.test(id) || !existsSync(notePath(id))) throw fail('读书笔记不存在。', 404);
    return readJson(notePath(id));
  };
  const bookIdFor = note => note.bookId || note.id;
  const bookFromLegacy = ({id, title, author, updatedAt}) => ({id, title, author, createdAt: updatedAt});
  function getBook(id) {
    if (idPattern.test(id) && existsSync(bookPath(id))) return readJson(bookPath(id));
    if (idPattern.test(id) && existsSync(notePath(id))) {
      const legacy = getStoredNote(id);
      if (!legacy.bookId) return bookFromLegacy(legacy);
    }
    throw fail('书籍项目不存在。', 404);
  }
  function get(id) {
    const note = getStoredNote(id);
    if (!note.bookId) return note;
    const {title, author} = getBook(note.bookId);
    return {...note, title, author};
  }
  function createNote(book = null, position = 0) {
    return save({id: randomUUID(), title: book?.title || '', author: book?.author || '',
      ...(book && {bookId: book.id, position}), source: '', thoughts: '', photos: [], recognized: [], expert: null,
      card: null, backgroundId: '', revision: 0, sourceVersion: 0, expertVersion: 0, updatedAt: new Date().toISOString()});
  }
  function checked(id, revision) {
    const note = get(id);
    if (note.revision !== revision) throw fail('笔记已在其他操作中更新，请重新打开。', 409);
    return note;
  }
  function update(note, patch) {
    checked(note.id, note.revision);
    const sourceChanged = Object.keys(sourceFields).some(key => key in patch && patch[key] !== note[key]);
    return save({...note, ...patch, updatedAt: new Date().toISOString(), revision: note.revision + 1,
      sourceVersion: note.sourceVersion + Number(sourceChanged || 'photos' in patch),
      expertVersion: note.expertVersion + Number('expert' in patch)});
  }
  function addImage(file) {
    if (!file) throw fail('请选择一张图片。');
    const asset = {id: randomUUID(), mime: mimeType(file.buffer), name: file.originalname};
    writeFileSync(assetPath(asset), file.buffer);
    return asset;
  }
  function sendImage(res, asset) {
    if (!asset) throw fail('图片不存在。', 404);
    res.type(asset.mime).send(readFileSync(assetPath(asset)));
  }

  app.get('/api/reading', (req, res) => {
    const notes = localRecords('note')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({id, title, author}) => ({id, title, author}));
    res.json(notes);
  });
  app.post('/api/reading', (req, res) => res.status(201).json(createNote()));
  app.get('/api/reading/books', (req, res) => {
    const notes = localRecords('note');
    const counts = new Map();
    const covers = new Map();
    for (const note of notes) {
      const id = bookIdFor(note);
      counts.set(id, (counts.get(id) || 0) + 1);
      const photo = note.photos?.[0];
      const cover = covers.get(id);
      if (photo && (!cover || (note.position || 0) < cover.position)) {
        covers.set(id, {position: note.position || 0, url: `/api/reading/${note.id}/photos/${photo.id}`});
      }
    }
    const legacy = notes.filter(note => !note.bookId).map(bookFromLegacy);
    const books = [...localRecords('book'), ...legacy].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json(books.map(book => ({...book, noteCount: counts.get(book.id) || 0, thumbnail: covers.get(book.id)?.url || null})));
  });
  app.post('/api/reading/books', (req, res) => {
    const data = fields(req.body || {}, {title: sourceFields.title, author: sourceFields.author});
    const title = data.title?.trim();
    const author = data.author?.trim();
    if (!title || !author) throw fail('请填写书名和作者。');
    const book = {id: randomUUID(), title, author, createdAt: new Date().toISOString()};
    res.status(201).json(writeJson(bookPath(book.id), book));
  });
  app.get('/api/reading/books/:id/notes', (req, res) => {
    const book = getBook(req.params.id);
    const notes = localRecords('note').filter(note => bookIdFor(note) === book.id)
      .sort((a, b) => (a.position || 0) - (b.position || 0))
      .map(({id, source}) => ({id, excerpt: source.trim().slice(0, 60)}));
    res.json(notes);
  });
  app.post('/api/reading/books/:id/notes', (req, res) => {
    const book = getBook(req.params.id);
    const notes = localRecords('note').filter(note => bookIdFor(note) === book.id);
    res.status(201).json(createNote(book, notes.length + 1));
  });
  app.get('/api/reading/backgrounds', (req, res) => res.json(cardBackgrounds.map(({id, name}) => ({id, name}))));
  app.get('/api/reading/backgrounds/:asset', (req, res) => {
    const asset = cardBackgrounds.find(background => background.id === req.params.asset);
    if (!asset) throw fail('背景不存在。', 404);
    res.set('Cache-Control', 'private, max-age=86400');
    res.sendFile(fileURLToPath(new URL(`../assets/reading-backgrounds/${asset.file}`, import.meta.url)));
  });
  app.get('/api/reading/:id', (req, res) => res.json(get(req.params.id)));
  app.patch('/api/reading/:id', (req, res) => {
    const note = checked(req.params.id, req.body.revision);
    const patch = fields(req.body, sourceFields);
    if (note.bookId && ('title' in patch || 'author' in patch)) throw fail('这条笔记使用书籍项目的书名和作者。');
    if ('backgroundId' in req.body) {
      const id = req.body.backgroundId;
      if (id !== '' && !cardBackgrounds.some(asset => asset.id === id)) throw fail('请选择预设背景。');
      patch.backgroundId = id;
    }
    if ('card' in req.body) {
      if (!note.card || !req.body.card || typeof req.body.card !== 'object') throw fail('请先生成分享卡片。');
      const card = {...note.card, ...fields(req.body.card, cardFields)};
      if (!card.quote.trim() || !(patch.source ?? note.source).includes(card.quote)) throw fail('摘录必须是校对后原文的连续片段。');
      patch.card = card;
    }
    res.json(update(note, patch));
  });
  app.post('/api/reading/:id/photos', upload, (req, res) => {
    const note = checked(req.params.id, Number(req.body.revision));
    res.json(update(note, {photos: [addImage(req.file)], recognized: []}));
  });
  app.get('/api/reading/:id/photos/:asset', (req, res) => sendImage(res, get(req.params.id).photos.find(a => a.id === req.params.asset)));
  app.post('/api/reading/:id/generate/:kind', async (req, res) => {
    const note = checked(req.params.id, req.body.revision);
    if (jobs.has(note.id)) throw fail('笔记正在生成，请等待完成。', 409);
    jobs.add(note.id);
    try {
      const {kind} = req.params;
      let patch;
      if (kind === 'ocr') {
        const photo = note.photos.find(asset => asset.id === req.body.photoId);
        if (!photo) throw fail('请先上传书页照片。');
        if (note.recognized.includes(photo.id)) throw fail('这张照片已识别，请在原文中校对。');
        const text = await ai.readingOcr(photo, readFileSync(assetPath(photo)));
        const source = [note.source, text].filter(Boolean).join('\n\n');
        patch = {...fields({source}, sourceFields), recognized: [...note.recognized, photo.id]};
      } else if (kind === 'expert') {
        if (!note.source.trim()) throw fail('请先识别或填写书页原文。');
        const style = req.body.style ?? 'rigorous';
        if (typeof style !== 'string' || !Object.hasOwn(readingExpertStyles, style)) throw fail('解读风格无效。');
        patch = {expert: {text: await ai.readingExpert(note, style), sourceVersion: note.sourceVersion, style}};
      } else if (kind === 'card') {
        if (!note.expert || note.expert.sourceVersion !== note.sourceVersion) throw fail('请先为当前素材生成 AI 专家理解。');
        const result = await ai.readingCard(note);
        if (typeof result.insight !== 'string' || !result.insight.trim()) throw fail('AI 未生成有效的核心观点，请重试。', 502);
        patch = {card: {title: note.title, author: note.author, quote: exactQuote(note.source, result.quote),
          insight: result.insight.trim().slice(0, 400), sourceVersion: note.sourceVersion, expertVersion: note.expertVersion}};
      } else throw fail('无效生成类型。');
      res.json(update(note, patch));
    } finally {
      jobs.delete(note.id);
    }
  });
}
