/* LOCAL DOM regression fixtures. No account data or network requests. */
(function (root) {
  'use strict';
  function node(tag, text, attributes = {}) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
  }
  const prompt = '介绍一下这个数据集';
  const names = ['plain', 'quote-before-body', 'empty-first-body', 'file-before-body',
    'image-before-body', 'clickable-body', 'clickable-wrapper', 'multiple-body-blocks',
    'nested-body-blocks', 'fallback-body', 'hidden-body', 'file-only', 'image-only',
    'late-body', 'same-text-new-structure', 'literal-quote', 'visual-aria-copy',
    'aria-wrapper', 'boxless-body', 'shadow-body', 'slotted-body', 'css-hidden-copy', 'unmarked-visible-text'];
  function render(platform, name, {replaceBody = true} = {}) {
    if (replaceBody) document.body.replaceWith(document.createElement('body'));
    const main = document.querySelector('main') || document.body.appendChild(node('main'));
    const old = main.querySelector('#user-text-fixture');
    if (old) old.remove();
    const turn = node('div', '', {id: 'user-text-fixture', class: 'conversation-container'});
    let message;
    if (platform === 'gemini') {
      const history = main.querySelector('chat-window') || main.appendChild(node('chat-window'));
      message = node('user-query'); turn.append(message); history.append(turn);
    } else {
      turn.setAttribute('data-turn', 'user');
      message = node('div', '', {'data-message-author-role': 'user', 'data-message-id': 'mixed-prompt'});
      turn.append(message); main.append(turn);
    }
    const textNode = text => node('div', text, platform === 'gemini'
      ? {class: 'query-text-line'} : {class: 'whitespace-pre-wrap'});
    const bubble = () => node('div', '', platform === 'gemini'
      ? {class: 'query-text'} : {'data-user-message-bubble': 'true'});
    const typed = name === 'visual-aria-copy' ? '给我一个下一步计划的详细方案，任务可以多一点，可以多个任务同时推进' : prompt;
    const body = bubble(), line = textNode(typed);
    let expected = typed, placeholder = false;
    if (name === 'quote-before-body') {
      const quote = node('div', '', {class: 'quoted-text', 'data-testid': 'quoted-message', role: 'button'});
      quote.append(textNode('QUOTED_CONTEXT: DermaCon-IN，5450 张图像'));
      message.append(quote);
    }
    if (name === 'empty-first-body' || name === 'file-before-body') {
      const empty = bubble(); empty.append(textNode('')); message.append(empty);
    }
    if (name === 'file-before-body' || name === 'file-only') {
      const file = node(platform === 'gemini' ? 'user-query-file-preview' : 'div', '', {'data-testid': 'file-attachment', role: 'button'});
      file.append(textNode('ATTACHED_FILE.pdf'), node('button', '打开文件'));
      message.append(file);
    }
    if (name === 'image-before-body' || name === 'image-only') {
      const image = node('img', '', {alt: '数据集示意图'});
      message.append(image);
    }
    if (name === 'clickable-body') line.setAttribute('role', 'button');
    if (name === 'clickable-wrapper') {
      const clickable = node('div', '', {role: 'button'});
      clickable.append(line); body.append(clickable);
    } else body.append(line);
    if (name === 'multiple-body-blocks') {
      const second = bubble(); second.append(textNode('并说明它的局限'));
      message.append(body, second); expected += ' 并说明它的局限';
    } else if (name === 'nested-body-blocks') {
      const nested = textNode('嵌套段落'); line.append(nested); message.append(body);
      expected += ' 嵌套段落';
    } else if (name === 'fallback-body') {
      body.removeAttribute('class'); body.removeAttribute('data-user-message-bubble');
      line.removeAttribute('class'); message.append(body);
    } else if (name === 'hidden-body') {
      const hidden = bubble(); hidden.hidden = true; hidden.append(textNode('HIDDEN_PROMPT'));
      const sr = node('h5', '你说' + prompt, {class: 'screen-reader-user-query-label'});
      body.prepend(sr); message.append(hidden, body);
    } else if (!['file-only', 'image-only', 'late-body'].includes(name)) message.append(body);
    if (name === 'literal-quote') {
      line.replaceChildren(node('blockquote', '用户输入的引文'), node('p', prompt));
      expected = '用户输入的引文 ' + prompt;
    }
    if (name === 'same-text-new-structure') {
      body.replaceChildren(node('button', prompt));
    }
    if (name === 'visual-aria-copy') {
      line.replaceChildren(node('span', typed, {'aria-hidden':'true'}));
      body.prepend(node('h5', '你说 ' + typed, {class:'screen-reader-user-query-label'}));
    }
    if (name === 'aria-wrapper') body.setAttribute('aria-hidden','true');
    if (name === 'unmarked-visible-text') {
      body.removeAttribute('class'); body.removeAttribute('data-user-message-bubble');
      line.className = ''; line.setAttribute('aria-hidden','true');
    }
    if (name === 'boxless-body') body.style.display = 'contents';
    if (name === 'shadow-body' || name === 'slotted-body') {
      const host = node('span'), shadow = host.attachShadow({mode:'open'});
      if (name === 'shadow-body') shadow.append(node('span',typed));
      else { host.append(node('span',typed)); shadow.append(node('slot')); }
      line.replaceChildren(host);
    }
    if (name === 'css-hidden-copy') {
      const hidden = textNode('HIDDEN_PROMPT');
      hidden.style.display = 'none';
      body.prepend(hidden);
    }
    if (name === 'file-only' || name === 'late-body') {
      expected = '[非文本消息或内容尚未呈现]'; placeholder = true;
    }
    if (name === 'image-only') { expected = '[图片] 数据集示意图'; placeholder = true; }
    const toolbar = node('div', '', {role: 'toolbar'});
    toolbar.append(node('button', 'EDIT_ACTION'), node('button', 'COPY_ACTION'));
    message.append(toolbar);
    return {message, body, line, typed, expected, placeholder};
  }
  function run(platform) {
    const results = [];
    const assert = (ok, detail) => { if (!ok) throw new Error(detail); };
    for (const name of names) {
      try {
        const fixture = render(platform, name);
        let item = root.GTNextAdapter.collect().items.find(item => item.role === 'user');
        assert(item, 'User message was not indexed');
        if (name === 'same-text-new-structure') {
          assert(item.placeholder, 'An action label was indexed as a prompt');
          fixture.body.replaceChildren(fixture.line);
          fixture.expected = prompt;
          item = root.GTNextAdapter.collect().items.find(item => item.role === 'user');
        }
        assert(item.text === fixture.expected, JSON.stringify({expected: fixture.expected, actual: item.text}));
        assert(Boolean(item.placeholder) === fixture.placeholder, 'Incorrect placeholder metadata');
        if (!fixture.placeholder) {
          const markdown = root.GTNextAdapter.toMarkdown(item.content, 'zh-CN', 'user');
          assert(markdown.includes(fixture.typed), 'Export lost the typed prompt');
          for (const excluded of ['QUOTED_CONTEXT', 'ATTACHED_FILE', 'EDIT_ACTION', 'COPY_ACTION', 'HIDDEN_PROMPT', '你说']) {
            assert(!item.text.includes(excluded) && !markdown.includes(excluded), 'Context/control leaked: ' + excluded);
          }
          if (name === 'multiple-body-blocks') assert(markdown.includes('并说明它的局限'), 'Export lost the second block');
          assert(item.preview.includes(fixture.typed), 'Preview lost the typed prompt');
        }
        if (name === 'late-body') {
          const previousKey = item.key;
          fixture.message.prepend(fixture.body);
          item = root.GTNextAdapter.collect().items.find(item => item.role === 'user');
          assert(item.text === prompt && !item.placeholder && item.key === previousKey, 'Late text did not replace its placeholder');
        }
        results.push({platform, name, status: 'passed'});
      } catch (error) {
        results.push({platform, name, status: 'failed', error: error.message});
      }
    }
    return results;
  }
  root.GTNUserTextFixtures = {names, render, run};
})(globalThis);
