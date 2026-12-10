// Chat webview script, bundled to dist/webview.js. Answers are rendered as Markdown with raw
// HTML disabled (see markdown.ts); everything else is inserted as text.
import { renderMarkdown } from './markdown.ts';

(function () {
  const vscode = acquireVsCodeApi();
  const messages = document.getElementById('messages');
  const changes = document.getElementById('changes');
  changes.addEventListener('click', () => vscode.postMessage({ type: 'showChanges' }));
  const attachments = document.getElementById('attachments');
  const composer = document.getElementById('composer');
  const question = document.getElementById('question');
  const send = document.getElementById('send');
  const cancel = document.getElementById('cancel');
  const provider = document.getElementById('provider');
  const status = document.getElementById('status');
  const newChat = document.getElementById('new-chat');
  const historyButton = document.getElementById('history');
  const mode = document.getElementById('mode');
  const agentBanner = document.getElementById('agent-banner');
  const permissions = document.getElementById('permissions');
  const model = createChoicePicker('model', (model) => vscode.postMessage({ type: 'selectModel', model }));
  const effort = createChoicePicker('effort', (effort) => vscode.postMessage({ type: 'selectEffort', effort }));
  // Must match OTHER_MODEL in messages.ts.
  const OTHER_MODEL = '__other__';
  const permissionCards = new Map();
  // The answer in progress: { activity, body, progress, label, text, model, startedAt, timer }.
  let turn = null;
  let renderScheduled = false;
  let busy = false;
  // Streaming output follows the end of the chat only while the user is already there, so
  // scrolling up to read stays put, like Copilot Chat.
  let followOutput = true;
  messages.addEventListener('scroll', () => {
    followOutput = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;
  });

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // `force`: a new question or a restored chat, which always jumps to the end.
  function scrollToEnd(force = false) {
    if (force) followOutput = true;
    if (followOutput) messages.scrollTop = messages.scrollHeight;
  }

  function header(name, badge) {
    const row = element('div', 'turn-header');
    row.appendChild(element('span', 'turn-name', name));
    if (badge) row.appendChild(element('span', 'turn-badge', badge));
    return row;
  }

  function addUserTurn(text, sentAttachments) {
    const node = element('div', 'turn user');
    const body = element('div', 'turn-body', text);
    if (sentAttachments.length > 0) body.appendChild(element('div', 'sent', `Attached: ${sentAttachments.join(', ')}`));
    node.appendChild(body);
    messages.appendChild(node);
  }

  function startAssistantTurn(providerLabel, mode, startedAt) {
    const node = element('div', 'turn assistant');
    node.appendChild(header(providerLabel, mode === 'agent' ? 'Agent' : undefined));
    const activity = element('div', 'turn-activity');
    const body = element('div', 'turn-body markdown');
    const progress = element('div', 'progress');
    progress.append(element('span', 'spinner'), element('span', 'progress-text'));
    node.append(activity, body, progress);
    messages.appendChild(node);
    turn = { activity, body, progress, label: 'Thinking', text: '', model: '', startedAt, timer: undefined };
    turn.timer = setInterval(updateProgress, 1000);
    updateProgress();
    scrollToEnd(true);
  }

  function elapsed(until = Date.now()) {
    return Math.max(0, Math.round((until - turn.startedAt) / 1000));
  }

  function updateProgress() {
    if (!turn) return;
    turn.progress.querySelector('.progress-text').textContent = `${turn.label}… ${elapsed()}s`;
  }

  function setProgress(label) {
    if (!turn) return;
    turn.label = label.length > 80 ? `${label.slice(0, 79)}…` : label;
    updateProgress();
  }

  function addActivity(node) {
    if (turn) turn.activity.appendChild(node);
    else messages.appendChild(node);
    scrollToEnd();
  }

  // Re-render the streaming answer at most once per frame.
  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(() => {
      renderScheduled = false;
      if (!turn) return;
      turn.body.innerHTML = renderMarkdown(turn.text);
      scrollToEnd();
    });
  }

  // Copies the answer's raw Markdown, like Copilot's copy action.
  function copyAnswerButton(markdown) {
    const button = element('button', 'copy-answer');
    button.type = 'button';
    button.title = 'Copy answer as Markdown';
    button.setAttribute('aria-label', 'Copy answer as Markdown');
    button.appendChild(copyIcon());
    const label = element('span', 'copy-answer-label');
    button.appendChild(label);
    button.addEventListener('click', () => {
      navigator.clipboard.writeText(markdown).then(() => {
        label.textContent = 'Copied';
        setTimeout(() => (label.textContent = ''), 1500);
      });
    });
    return button;
  }

  function copyIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('aria-hidden', 'true');
    for (const [x, y] of [[5, 5], [2, 2]]) {
      const rect = document.createElementNS(ns, 'rect');
      for (const [name, value] of Object.entries({ x, y, width: 9, height: 9, rx: 1.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3 })) {
        rect.setAttribute(name, String(value));
      }
      svg.appendChild(rect);
    }
    return svg;
  }

  // Replaces the progress line with how the answer ended.
  function finishTurn(outcome, errorMessage, at) {
    if (!turn) {
      if (errorMessage) messages.appendChild(element('div', 'message error', errorMessage));
      scrollToEnd();
      return;
    }
    clearInterval(turn.timer);
    if (turn.text) turn.body.innerHTML = renderMarkdown(turn.text);
    else turn.body.remove();
    const seconds = elapsed(at);
    const footer = element('div', `turn-footer ${outcome}`);
    footer.appendChild(element('span', undefined, outcome === 'done'
      ? `Done in ${seconds}s`
      : outcome === 'cancelled'
        ? `Cancelled after ${seconds}s`
        : `Stopped after ${seconds}s`));
    if (turn.model) footer.appendChild(element('span', 'turn-model', turn.model));
    if (turn.text) footer.appendChild(copyAnswerButton(turn.text));
    if (errorMessage) turn.progress.before(element('div', 'message error', errorMessage));
    turn.progress.replaceWith(footer);
    turn = null;
    scrollToEnd();
  }

  function setBusy(value) {
    busy = value;
    composer.classList.toggle('busy', value);
    send.disabled = value;
    cancel.hidden = !value;
    provider.disabled = value;
    mode.disabled = value && provider.value === 'agy';
  }

  function renderChanges(summary) {
    changes.hidden = !summary?.files;
    changes.replaceChildren();
    if (summary?.files) {
      changes.append(
        element('span', '', `${summary.files} ${summary.files === 1 ? 'file' : 'files'}`),
        element('span', 'changes-added', `+${summary.additions}`),
        element('span', 'changes-deleted', `−${summary.deletions}`),
        element('span', 'changes-label', 'Uncommitted changes'),
      );
      changes.setAttribute('aria-label', `${summary.files} changed files, ${summary.additions} additions, ${summary.deletions} deletions. Review uncommitted changes.`);
    }
  }

  function renderProviders(providers, selectedId) {
    if (provider.options.length !== providers.length) {
      provider.replaceChildren(...providers.map((item) => new Option(item.label, item.id)));
    }
    provider.value = selectedId;
  }

  function renderMode(value, providerId, level) {
    mode.value = value;
    const agent = value === 'agent';
    const bypass = agent && level === 'bypass';
    agentBanner.hidden = !agent;
    agentBanner.classList.toggle('bypass', bypass);
    permissions.hidden = !agent;
    permissions.value = level;
    permissions.classList.toggle('bypass', bypass);
    const name = provider.selectedOptions[0]?.text || 'The provider';
    agentBanner.textContent = bypass
      ? `Bypass Approvals: ${name} edits files and runs commands without asking. Each action is listed in the chat.`
      : providerId === 'agy'
        ? 'Agent mode: Antigravity uses its CLI permission rules. Actions requiring approval appear in this chat.'
        : `Agent mode: ${name} can edit files and run commands after you approve them in the chat.`;
    question.placeholder = value === 'agent'
      ? 'Ask or tell the agent what to do (Enter to send, Shift+Enter for a new line)'
      : 'Ask about your code (Enter to send, Shift+Enter for a new line)';
  }

  // Keep these lists in the webview so the browser's native select popup doesn't position them
  // using screen coordinates on macOS.
  function createChoicePicker(id, select) {
    const trigger = document.getElementById(id);
    const list = document.getElementById(`${id}-options`);
    let rendered;
    let search = '';
    let lastKeyTime = -Infinity;

    list.addEventListener('beforetoggle', () => {
      search = '';
      lastKeyTime = -Infinity;
    });

    trigger.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      list.showPopover();
    });

    list.addEventListener('keydown', (event) => {
      const options = Array.from(list.children);
      const index = options.indexOf(document.activeElement);
      let next;
      switch (event.key) {
        // Let Tab move focus normally before closing the list.
        case 'Tab':
          setTimeout(() => list.hidePopover(), 0);
          return;
        case 'ArrowDown': next = options[Math.min(index + 1, options.length - 1)]; break;
        case 'ArrowUp': next = options[Math.max(index - 1, 0)]; break;
        case 'Home': next = options[0]; break;
        case 'End': next = options.at(-1); break;
        default: {
          if (event.key.length !== 1 || event.key === ' ' || event.altKey || event.ctrlKey || event.metaKey) return;
          const character = event.key.toLowerCase();
          const continuing = event.timeStamp - lastKeyTime < 600 && search !== character;
          search = continuing ? search + character : character;
          lastKeyTime = event.timeStamp;
          const start = continuing ? index : index + 1;
          const ordered = options.slice(start).concat(options.slice(0, start));
          next = ordered.find((option) => option.textContent.toLowerCase().startsWith(search));
          break;
        }
      }
      event.preventDefault();
      next?.focus();
    });

    return (choices, value = '', disabled = false) => {
      const state = JSON.stringify([choices, value, disabled]);
      // Unrelated chat state updates must leave a focused option alone.
      if (state === rendered) return;
      rendered = state;
      list.hidePopover();
      trigger.hidden = !choices;
      if (!choices) return;

      const selected = choices.find((choice) => choice.value === value);
      const label = selected?.label ?? choices[0].label;
      trigger.disabled = disabled;
      trigger.textContent = label;
      trigger.setAttribute('aria-label', `${list.getAttribute('aria-label')}: ${label}`);
      list.replaceChildren(...choices.map((choice) => {
        const option = element('button', '', choice.label);
        option.type = 'button';
        option.tabIndex = -1;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(choice === selected));
        option.autofocus = choice === (selected ?? choices[0]);
        option.addEventListener('click', () => {
          list.hidePopover();
          trigger.focus({ preventScroll: true });
          if (choice.value !== value) select(choice.value);
        });
        return option;
      }));
    };
  }

  // Model and effort pickers, filled from the list the provider's CLI reports. Hidden for
  // providers without a model choice, and until the list has loaded.
  // "Default" shows what it currently means, from the CLI and the user's own CLI config.
  function renderModels(catalog, selectedModel, selectedEffort, defaultEffort) {
    if (!catalog) {
      model();
      effort();
      return;
    }
    const choices = [{ label: catalog.defaultModel ? `Default (${catalog.defaultModel.label})` : 'Default model', value: '' }];
    for (const option of catalog.models) choices.push({ label: option.label, value: option.id });
    // A typed-in model, or one the CLI no longer lists.
    if (selectedModel && !catalog.models.some((option) => option.id === selectedModel)) choices.push({ label: selectedModel, value: selectedModel });
    choices.push({ label: 'Other…', value: OTHER_MODEL });
    model(choices, selectedModel);

    const chosen = catalog.models.find((option) => option.id === selectedModel);
    const levels = selectedModel
      ? (chosen?.effortsUnknown ? catalog.efforts : chosen?.efforts ?? catalog.efforts)
      : catalog.defaultModel?.efforts ?? catalog.efforts;
    const noLevels = levels.length === 0 && !selectedEffort;
    const defaultLabel = noLevels && (selectedModel || !catalog.defaultEffortsUnknown)
      ? 'No effort levels'
      : defaultEffort && !noLevels ? `Default effort (${defaultEffort})` : 'Default effort';
    const efforts = [{ label: defaultLabel, value: '' }];
    for (const level of levels) efforts.push({ label: `Effort: ${level}`, value: level });
    if (selectedEffort && !levels.includes(selectedEffort)) efforts.push({ label: `Effort: ${selectedEffort}`, value: selectedEffort });
    // Models without effort levels (e.g. older ones) keep the picker visible but disabled.
    effort(efforts, selectedEffort, noLevels);
  }

  function addPermissionCard(message) {
    const card = document.createElement('div');
    card.className = 'permission';
    const title = document.createElement('div');
    title.className = 'permission-title';
    title.textContent = `Allow ${message.tool}?`;
    card.appendChild(title);
    if (message.detail) {
      const detail = document.createElement('code');
      detail.className = 'permission-detail';
      detail.textContent = message.detail;
      card.appendChild(detail);
    }
    if (message.preview) {
      const preview = document.createElement('pre');
      preview.textContent = message.preview;
      card.appendChild(preview);
    }
    const actions = document.createElement('div');
    actions.className = 'actions';
    const choices = [{ label: 'Allow', allow: true }];
    if (message.always) choices.push({ label: 'Always allow', allow: true, always: true, title: message.always.label });
    choices.push({ label: 'Deny', allow: false });
    for (const choice of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = choice.label;
      if (choice.title) button.title = choice.title;
      if (choice.label !== 'Allow') button.className = 'secondary';
      button.addEventListener('click', () => vscode.postMessage({ type: 'permissionResponse', id: message.id, allow: choice.allow, always: choice.always }));
      actions.appendChild(button);
    }
    if (message.always) {
      const scope = message.always.label.charAt(0).toLowerCase() + message.always.label.slice(1);
      card.appendChild(element('div', 'permission-scope', `"Always allow" will ${scope}.`));
    }
    card.appendChild(actions);
    addActivity(card);
    permissionCards.set(message.id, card);
    setProgress('Waiting for your approval');
  }

  function resolvePermissionCard(id, allow, always) {
    const card = permissionCards.get(id);
    if (!card) return;
    permissionCards.delete(id);
    card.classList.add('resolved');
    card.querySelector('.actions').replaceChildren(Object.assign(document.createElement('span'), {
      className: 'muted',
      textContent: always ? 'Always allowed for this chat' : allow ? 'Allowed' : 'Denied',
    }));
    setProgress('Thinking');
  }

  function renderStatus(value) {
    status.textContent = value ? value.detail : 'Checking provider...';
    status.className = value && !value.ok ? 'error' : 'muted';
  }

  // An attachment's path, split so a long one loses its folders first and keeps the file name.
  function chipName(path) {
    const name = element('span', 'chip-name');
    const cut = path.lastIndexOf('/') + 1;
    if (cut > 0) name.appendChild(element('span', 'chip-dir', path.slice(0, cut)));
    name.appendChild(element('span', 'chip-base', path.slice(cut)));
    return name;
  }

  // The file open in the editor, attached automatically. × leaves it out of this chat; the dimmed
  // chip puts it back.
  function currentFileChip(current) {
    const ranges = current.selections.map((range) => `${range.start}-${range.end}`).join(', ');
    const name = ranges ? `${current.path}:${ranges}` : current.path;
    const kind = ranges ? 'selection' : 'current file';
    const chip = element('span', `chip current${current.enabled ? '' : ' off'}${current.note && current.enabled ? ' warning' : ''}`);
    if (!current.enabled) {
      const add = element('button', 'chip-label', '+ ');
      add.type = 'button';
      add.title = `${name}\nAttach the ${kind} open in the editor`;
      add.append(chipName(name), element('span', 'chip-tag', kind));
      add.addEventListener('click', () => vscode.postMessage({ type: 'setCurrentFile', enabled: true }));
      chip.appendChild(add);
      return chip;
    }
    const label = element('span', 'chip-label');
    label.title = [
      name,
      ranges
        ? 'Your selection in the editor, attached automatically (read when you send)'
        : 'The file open in the editor, attached automatically (read when you send). Select text to send only that part.',
      current.note,
    ].filter(Boolean).join('\n');
    label.append(chipName(name), element('span', 'chip-tag', kind));
    const remove = element('button', 'chip-remove', '×');
    remove.type = 'button';
    remove.title = 'Leave the current file out of this chat';
    remove.setAttribute('aria-label', `Leave ${name} out of this chat`);
    remove.addEventListener('click', () => vscode.postMessage({ type: 'setCurrentFile', enabled: false }));
    chip.append(label, remove);
    return chip;
  }

  function renderAttachments(items, current) {
    attachments.replaceChildren();
    if (current) attachments.appendChild(currentFileChip(current));
    if (items.length === 0) {
      if (current) return;
      const empty = document.createElement('span');
      empty.className = 'muted';
      empty.textContent = 'Add files with +, or right-click a file or selection.';
      attachments.appendChild(empty);
      return;
    }
    for (const item of items) {
      const chip = document.createElement('span');
      chip.className = item.note ? 'chip warning' : 'chip';

      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'chip-label';
      const name = item.range ? `${item.path}:${item.range.start}-${item.range.end}` : item.path;
      label.appendChild(chipName(name));
      label.title = [
        name,
        item.kind === 'selection'
          ? 'Selection: snapshot taken when attached'
          : 'File: current content is read when you send',
        item.note,
        'Click to open',
      ].filter(Boolean).join('\n');
      label.addEventListener('click', () => vscode.postMessage({ type: 'openAttachment', id: item.id }));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'chip-remove';
      remove.textContent = '×';
      remove.title = 'Remove';
      remove.setAttribute('aria-label', `Remove ${name}`);
      remove.addEventListener('click', () => vscode.postMessage({ type: 'removeAttachment', id: item.id }));

      chip.append(label, remove);
      attachments.appendChild(chip);
    }
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'link';
    clear.textContent = 'Clear';
    clear.addEventListener('click', () => vscode.postMessage({ type: 'clearAttachments' }));
    attachments.appendChild(clear);
  }

  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = question.value.trim();
    if (!text || send.disabled) return;
    vscode.postMessage({ type: 'ask', question: text });
    question.value = '';
    saveDraft();
  });

  // VS Code rebuilds the view when it is hidden (e.g. switching to another chat in the side
  // bar), so the unsent question is kept in the webview state and put back.
  function saveDraft() {
    vscode.setState({ ...vscode.getState(), draft: question.value });
  }
  question.value = vscode.getState()?.draft ?? '';
  question.addEventListener('input', saveDraft);

  question.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      composer.requestSubmit();
    }
  });

  cancel.addEventListener('click', () => vscode.postMessage({ type: 'cancel' }));
  messages.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (link) {
      // VS Code's own webview click handler ignores preventDefault and would open the link a
      // second time (with its "open external website?" prompt), so keep the click from reaching it.
      event.preventDefault();
      event.stopPropagation();
      vscode.postMessage({ type: 'openLink', href: link.getAttribute('href') });
      return;
    }
    const copy = event.target.closest('button.copy');
    if (copy) {
      const code = copy.parentElement.querySelector('pre')?.textContent ?? '';
      navigator.clipboard.writeText(code).then(() => {
        copy.textContent = 'Copied';
        setTimeout(() => (copy.textContent = 'Copy'), 1500);
      });
    }
  });
  newChat.addEventListener('click', () => vscode.postMessage({ type: 'newChat' }));
  historyButton.addEventListener('click', () => vscode.postMessage({ type: 'showHistory' }));
  document.getElementById('add-files').addEventListener('click', () => vscode.postMessage({ type: 'pickFiles' }));
  provider.addEventListener('change', () => vscode.postMessage({ type: 'selectProvider', id: provider.value }));
  mode.addEventListener('change', () => vscode.postMessage({ type: 'selectMode', mode: mode.value }));
  permissions.addEventListener('change', () => vscode.postMessage({ type: 'selectPermissionLevel', level: permissions.value }));

  function closeChoicePicker() {
    document.querySelector('.choice-options:popover-open')?.hidePopover();
  }
  window.addEventListener('blur', closeChoicePicker);

  function clearConversation() {
    closeChoicePicker();
    if (turn) clearInterval(turn.timer);
    turn = null;
    permissionCards.clear();
    messages.replaceChildren();
    setBusy(false);
  }

  window.addEventListener('message', (event) => handle(event.data));

  function handle(message) {
    switch (message.type) {
      case 'restore':
        clearConversation();
        for (const item of message.messages) handle(item);
        if (turn) scheduleRender();
        scrollToEnd(true);
        break;
      case 'state':
        renderProviders(message.providers, message.providerId);
        renderMode(message.mode, message.providerId, message.permissionLevel);
        renderModels(message.models, message.model, message.effort, message.defaultEffort);
        renderStatus(message.status);
        renderAttachments(message.attachments, message.currentFile);
        renderChanges(message.changes);
        break;
      case 'start':
        addUserTurn(message.question, message.attachments);
        startAssistantTurn(message.provider, message.mode, message.at);
        setBusy(true);
        break;
      case 'permission':
        addPermissionCard(message);
        break;
      case 'permissionResolved':
        resolvePermissionCard(message.id, message.allow, message.always);
        break;
      case 'cleared':
        clearConversation();
        break;
      case 'text':
        if (!turn) break;
        turn.text += message.text;
        setProgress('Writing');
        scheduleRender();
        break;
      case 'model':
        // Shown in the footer: the resolved model the CLI reports (e.g. an alias's full name).
        // "(requested)": the CLI didn't confirm the effort it applied.
        if (turn) turn.model = message.effort ? `${message.model} · ${message.effort}${message.requested ? ' (requested)' : ''}` : message.model;
        break;
      case 'notice':
        addActivity(element('div', 'activity-line', message.text));
        break;
      case 'tool': {
        if (!busy) break;
        const line = message.detail ? `${message.name} ${message.detail}` : message.name;
        addActivity(element('div', 'activity-line', line));
        setProgress(line);
        break;
      }
      case 'done':
        if (!busy) break;
        finishTurn(message.cancelled ? 'cancelled' : 'done', undefined, message.at);
        setBusy(false);
        break;
      case 'error':
        finishTurn('error', message.message, message.at);
        setBusy(false);
        break;
    }
  }

  vscode.postMessage({ type: 'ready' });
})();
