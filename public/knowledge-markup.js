export function knowledgeLessonMarkup() {
  return `<section id="knowledge-lesson" hidden>
  <header class="knowledge-hero">
    <h1 id="knowledge-title" tabindex="-1"></h1>
    <p>按讲解顺序学习。遇到疑问，可以围绕对应章节提问和追问。</p>
  </header>
  <iframe id="knowledge-interactive-frame" title="交互式知识讲解" hidden sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>
  <div id="knowledge-nodes" class="knowledge-nodes"></div>
  <section id="knowledge-suggestions" class="knowledge-suggestions" aria-labelledby="knowledge-suggestions-title" hidden>
    <h2 id="knowledge-suggestions-title" tabindex="-1">有什么问题，我们一起解决~</h2>
    <ul id="knowledge-suggestion-list"></ul>
  </section>
  <section id="knowledge-discussion" class="knowledge-discussion-panel" aria-labelledby="knowledge-discussion-title" hidden>
    <header class="knowledge-discussion-header">
      <div><h2 id="knowledge-discussion-title" tabindex="-1">章节讨论</h2><p id="knowledge-discussion-chapter"></p></div>
      <span id="knowledge-discussion-count"></span>
    </header>
    <p id="knowledge-discussion-empty">这一页还没有评论。可以从一个问题开始。</p>
    <div id="knowledge-comments"></div>
    <form id="knowledge-ask-form" class="knowledge-comment-form">
      <label for="knowledge-question">你的问题</label>
      <textarea id="knowledge-question" rows="2" maxlength="1000" required placeholder="在这里继续提问"></textarea>
      <div class="knowledge-comment-actions">
        <p id="knowledge-ask-status" role="status"></p>
        <button class="primary" type="submit">发送</button>
      </div>
    </form>
  </section>
  <footer class="knowledge-review">
    <div><h2>复述检验</h2><p>用自己的话讲一遍，看看还有哪些要点需要补充。</p></div>
    <div class="knowledge-review-actions">
      <button id="knowledge-review-last" type="button" hidden>上次反馈</button>
      <button id="knowledge-recite-open" class="primary" type="button">复述</button>
    </div>
  </footer>
</section>`;
}

export const knowledgeDialogsMarkup = `<dialog id="knowledge-recite-dialog" class="knowledge-dialog" aria-labelledby="knowledge-recite-title">
  <div class="section-heading"><h2 id="knowledge-recite-title" tabindex="-1">复述检验</h2><button type="button" data-knowledge-close>关闭</button></div>
  <p id="knowledge-recite-topic" class="knowledge-context"></p>
  <form id="knowledge-recite-form">
    <label for="knowledge-recite-answer">用自己的话讲清这个主题，以及你认为最重要的关系或过程。</label>
    <textarea id="knowledge-recite-answer" rows="6" maxlength="4000" required></textarea>
    <button class="primary" type="submit">检验复述</button>
  </form>
  <p id="knowledge-recite-status" role="status"></p>
  <section id="knowledge-recite-feedback" hidden>
    <div id="knowledge-feedback-content"></div>
    <button type="button" id="knowledge-recite-again">再复述一次</button>
  </section>
</dialog>`;
