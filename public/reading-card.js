const font = '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

function wrap(ctx, text, width) {
  return text.split('\n').flatMap(paragraph => {
    const lines = [];
    let line = '';
    for (const token of paragraph.match(/\p{Script=Han}|[a-zA-Z0-9]+|[^\p{Script=Han}a-zA-Z0-9]/gu) || []) {
      if (line && ctx.measureText(line + token).width > width) {
        lines.push(line);
        line = '';
      }
      for (const char of token) {
        if (line && ctx.measureText(line + char).width > width) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    return [...lines, line];
  });
}

export function drawReadingCard(canvas, card, photo) {
  const ctx = canvas.getContext('2d');
  const width = 1080;
  const margin = 126;
  const textWidth = width - 2 * margin;
  const quoteFont = `400 46px ${font}`;
  const insightFont = `500 40px ${font}`;
  const quoteLineHeight = 70;
  const insightLineHeight = 62;
  const quoteInset = 28;
  const attributionGap = 62;
  const insightGap = 82;
  ctx.font = quoteFont;
  const quoteLines = wrap(ctx, card.quote || '请选取校对后的原文', textWidth - quoteInset);
  ctx.font = insightFont;
  const insightLines = wrap(ctx, card.insight || '请填写核心观点', textWidth);
  const author = card.author.trim().replace(/\s+/gu, ' ') || '未填写作者';
  const title = card.title.trim().replace(/\s+/gu, ' ') || '未填写书名';
  const book = title.startsWith('《') && title.endsWith('》') ? title : `《${title}》`;
  const attribution = `${author} ${book}`;
  const contentHeight = quoteLines.length * quoteLineHeight + attributionGap + 52 + insightGap + insightLines.length * insightLineHeight;
  const height = Math.max(1350, contentHeight + 340);
  const density = Math.min(1, 4000 / height);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  ctx.scale(canvas.width / width, canvas.height / height);

  ctx.fillStyle = '#f6f2e9';
  ctx.fillRect(0, 0, width, height);
  if (photo) {
    ctx.drawImage(photo, 0, 0, width, height);
  }

  ctx.textBaseline = 'top';
  let y = (height - contentHeight) * .48;
  ctx.fillStyle = '#9c9587';
  ctx.fillRect(margin, y + 7, 3, quoteLines.length * quoteLineHeight - 21);
  ctx.fillStyle = '#615b51';
  ctx.font = quoteFont;
  for (const line of quoteLines) {
    ctx.fillText(line, margin + quoteInset, y);
    y += quoteLineHeight;
  }

  y += attributionGap;
  ctx.fillStyle = '#38342e';
  ctx.fillRect(margin, y + 21, 66, 3);
  ctx.font = `600 37px ${font}`;
  ctx.fillText(attribution, margin + 86, y, textWidth - 86);

  y += 52 + insightGap;
  ctx.font = insightFont;
  for (const line of insightLines) {
    ctx.fillText(line, margin, y);
    y += insightLineHeight;
  }

  ctx.fillStyle = '#b8ad9b';
  ctx.fillRect(margin, height - 122, textWidth, 2);
  ctx.fillStyle = '#655c50';
  ctx.font = `500 23px ${font}`;
  ctx.fillText('知页 · 读书分享', margin, height - 94);
}
