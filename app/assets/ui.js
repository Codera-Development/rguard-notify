(() => {
  window.rgNotify?.destroy();

  const PREFIX = 'rgnotify|';
  const AVATARS = 'https://mvk.rodina-guard.com/api/avatars/vk/';
  const SOURCE = 'https://github.com/Codera-Development/rguard-notify';
  const KINDS = [['personal', 'Личные'], ['reply', 'Ответы мне'], ['all', '@all']];
  const ICONS = {
    github: '<path fill="currentColor" stroke="none" d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.08 1.83 2.81 1.3 3.5 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6.02 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3"/>',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 8h-17C3.5 16 6 15 6 9Z"/><path d="M10 20.5a2.3 2.3 0 0 0 4 0"/>',
    muted: '<path d="M8.2 4.4A6 6 0 0 1 18 9c0 2.5.4 4.2 1 5.4M16.5 17h-13C3.5 16 6 15 6 9c0-.5 0-.9.1-1.3"/><path d="M10 20.5a2.3 2.3 0 0 0 4 0M3 3l18 18"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
  };
  const VISIBLE = 3;
  const CARD = 360;
  const MARGIN = 24;
  const SNAP = 14;

  let state = { view: 'signed_out', systems: [], settings: null };
  let opened = false;
  let cursorWasShown = false;
  let placing = null;
  const waiting = [];
  const offset = { x: 0, y: 0 };
  const assets = {};

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  root.adoptedStyleSheets = [sheet];

  function h(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
      if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
      else if (name in node && name !== 'style') node[name] = value;
      else node.setAttribute(name, value);
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined));
    return node;
  }

  function icon(name) {
    const holder = document.createElement('template');
    holder.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
    return holder.content.firstChild;
  }

  const image = (className, src) => h('img', { className, src, alt: '', draggable: false });
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  function send(type, value) {
    const body = JSON.stringify({ type, value }).replace(
      /[\u0080-\uffff]/g,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
    window.cef?.SendMessage(PREFIX + body, 0);
  }

  function changeSettings(change) {
    Object.assign(state.settings, change);
    send('settings', state.settings);
  }

  async function setOpened(value) {
    if (opened === value) return;
    opened = value;
    if (opened) render();
    windowNode.classList.toggle('open', opened);
    send('opened', opened);
    if (!opened) {
      stopPlacing();
      if (!cursorWasShown) window.cef?.ToggleCursor(0, false, true);
      return;
    }
    cursorWasShown = Boolean(await Promise.resolve(window.cef?.GetCursor?.()).catch(() => false));
    if (opened) window.cef?.ToggleCursor(0, true, true);
  }

  function message(item, meta) {
    const letter = encodeURIComponent([...item.sender.name][0] || '');
    return h('article', { className: 'message' },
      h('div', { className: 'bitten person' },
        image('', `${AVATARS}${item.sender.id}?l=${letter}`),
        item.system.crest ? image('', item.system.crest) : null),
      h('div', {},
        h('div', { className: 'head' },
          h('span', { className: 'name' }, item.sender.name),
          h('span', { className: 'meta' }, meta)),
        h('div', { className: 'text' }, item.parts.map((part) => (part.me ? h('b', {}, part.text) : part.text)))));
  }

  const card = (item) => h('div', { className: 'card' },
    message(item, item.chat === 'main' ? `${item.system.name}, основная` : item.system.name));

  function choice(options, selected, choose) {
    const node = h('div', { className: 'choice', style: `--count:${options.length}` });
    const select = (value) => {
      node.style.setProperty('--index', options.findIndex(([option]) => option === value));
      node.childNodes.forEach((button, index) => button.setAttribute('aria-pressed', options[index][0] === value));
    };
    node.append(...options.map(([value, label]) =>
      h('button', { onclick: () => { select(value); choose(value); } }, label)));
    select(selected);
    return node;
  }

  function server(system) {
    const silent = state.settings.silent.includes(system.id);
    return h('button', {
      className: 'server',
      title: silent ? `${system.name}: включить` : `${system.name}: выключить`,
      'aria-pressed': !silent,
      onclick: (event) => {
        const others = state.settings.silent.filter((id) => id !== system.id);
        changeSettings({ silent: silent ? others : [...others, system.id] });
        event.currentTarget.replaceWith(server(system));
      },
    }, image('', system.crest || ''));
  }

  function kindsTable() {
    const { kinds } = state.settings;
    const check = (chat, kind) => h('input', {
      type: 'checkbox',
      className: 'check',
      checked: kinds[chat][kind],
      onchange: (event) => {
        kinds[chat][kind] = event.target.checked;
        changeSettings({ kinds });
      },
    });
    return h('div', { className: 'kinds' },
      h('small'), h('small', {}, 'Модерация'), h('small', {}, 'Основная'),
      KINDS.flatMap(([kind, label]) => [h('span', {}, label), check('staff', kind), check('main', kind)]));
  }

  function settingsView() {
    const { mode, volume } = state.settings;
    const place = h('button', { className: 'button', disabled: mode === 'chat', onclick: startPlacing }, 'Выбрать');
    return h('div', { className: 'settings' },
      h('div', { className: 'row' }, 'Показывать', choice([['window', 'Окном'], ['chat', 'В чате']], mode, (value) => {
        changeSettings({ mode: value });
        place.disabled = value === 'chat';
        clearToasts();
        send('preview');
      })),
      h('div', { className: 'row' }, 'Место', place),
      h('label', { className: 'row' }, 'Звук', h('input', {
        type: 'range',
        className: 'volume',
        min: 0,
        max: 100,
        value: volume,
        style: `--value:${volume}%`,
        oninput: (event) => event.target.style.setProperty('--value', `${event.target.value}%`),
        onchange: (event) => {
          changeSettings({ volume: Number(event.target.value) });
          send('sound');
        },
      })),
      state.systems.length > 1 ? h('div', { className: 'row' }, 'Серверы', h('div', { className: 'servers' }, state.systems.map(server))) : null,
      kindsTable(),
      h('div', { className: state.online ? 'account' : 'account offline' },
        h('span', {}, state.online ? state.profile?.name || '' : 'Нет связи'),
        h('button', { className: 'button', onclick: () => send('signOut') }, 'Выйти')));
  }

  const zoom = () => clamp(innerHeight / 1080, 0.8, 2.5);

  function dragWindow(event) {
    if (event.target.closest('button')) return;
    const scale = zoom();
    const start = { x: event.clientX / scale - offset.x, y: event.clientY / scale - offset.y };
    const limit = { x: innerWidth / scale / 2 - 120, y: innerHeight / scale / 2 - 60 };
    const move = (next) => {
      offset.x = clamp(next.clientX / scale - start.x, -limit.x, limit.x);
      offset.y = clamp(next.clientY / scale - start.y, -limit.y, limit.y);
      windowNode.classList.add('held');
      windowNode.style.setProperty('--dx', `${offset.x}px`);
      windowNode.style.setProperty('--dy', `${offset.y}px`);
    };
    const stop = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', stop);
      windowNode.classList.remove('held');
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', stop);
  }

  const round = (name, title, onclick) => h('button', { className: 'round', title, onclick }, icon(name));

  function bar(...content) {
    return h('header', { className: 'bar', onpointerdown: dragWindow },
      content, round('close', 'Закрыть', () => setOpened(false)));
  }

  function signInView() {
    if (state.view === 'pairing') {
      return h('div', { className: 'sign-in' },
        h('div', {}, h('h1', {}, 'Сверьте код'), h('p', {}, 'Он такой же на странице в браузере')),
        h('div', { className: 'code' }, state.code),
        h('button', { className: 'button light large', onclick: () => window.cef?.Open(state.url, 1) }, 'Открыть браузер'));
    }
    return h('div', { className: 'sign-in' },
      h('div', {},
        h('h1', {}, 'Упоминания в игре'),
        state.notice ? h('p', { className: 'notice' }, state.notice) : h('p', {}, 'Беседы модерации, не сворачивая Аризону')),
      h('button', { className: 'button light large', disabled: state.view === 'starting', onclick: () => send('signIn') }, 'Войти через форум'));
  }

  function panel() {
    const buttons = [image('', assets.emblem), round('github', 'GitHub', () => window.cef?.Open(SOURCE, 1))];
    if (state.view !== 'connected') return [bar(...buttons), signInView()];
    const { muted } = state.settings;
    const toggleMuted = () => {
      changeSettings({ muted: !muted });
      render();
    };
    buttons.push(round(muted ? 'muted' : 'bell', muted ? 'Включить уведомления' : 'Выключить уведомления', toggleMuted));
    return [bar(...buttons), settingsView()];
  }

  function render() {
    windowNode.classList.toggle('compact', state.view !== 'connected');
    windowNode.replaceChildren(...panel());
    if (state.settings) putAt(toastsNode, state.settings.x, state.settings.y);
  }

  function putAt(node, x, y) {
    const up = y > 0.5;
    node.style.left = `calc((100% - ${CARD}px) * ${x})`;
    node.style.top = up ? 'auto' : `${y * 100}%`;
    node.style.bottom = up ? `${(1 - y) * 100}%` : 'auto';
    node.style.transform = y === 0.5 ? 'translateY(-50%)' : '';
    node.style.setProperty('--from', x < 0.25 ? '-32px 0' : x > 0.75 ? '32px 0' : `0 ${up ? 24 : -24}px`);
    node.classList.toggle('up', up);
  }

  function sample() {
    const name = state.profile?.name || '';
    return {
      kind: 'personal',
      chat: 'staff',
      system: state.systems[0] || { name: '', crest: null },
      sender: { id: state.profile?.vkId || 0, name },
      parts: [{ text: `@${name.split(' ')[0]}`, me: true }, { text: ', уведомления будут здесь' }],
    };
  }

  function startPlacing() {
    const node = card(sample());
    const vertical = h('i', { className: 'guide vertical' });
    const horizontal = h('i', { className: 'guide horizontal' });
    const done = h('button', { className: 'button light', onclick: () => stopPlacing(true) }, 'Готово');
    const layer = h('div', { className: 'placing' }, vertical, horizontal, node, done);
    const place = { x: state.settings.x, y: state.settings.y };

    const draw = () => {
      putAt(node, place.x, place.y);
      vertical.classList.toggle('shown', place.x === 0.5);
      horizontal.classList.toggle('shown', place.y === 0.5);
      done.classList.toggle('high', place.y > 0.7);
    };
    const snap = (value, size, total) =>
      [(total - size) / 2, MARGIN, total - size - MARGIN].find((point) => Math.abs(point - value) < SNAP)
        ?? clamp(value, 0, total - size);
    const follow = (event) => {
      const scale = zoom();
      const width = innerWidth / scale;
      const height = innerHeight / scale;
      const size = node.offsetHeight;
      const left = snap(event.clientX / scale - CARD / 2, CARD, width);
      const top = snap(event.clientY / scale - size / 2, size, height);
      const middle = (height - size) / 2;
      place.x = left / (width - CARD);
      if (top === middle) place.y = 0.5;
      else place.y = top > middle ? (top + size) / height : top / height;
      draw();
    };

    layer.addEventListener('pointerdown', (event) => {
      if (event.target === done) return;
      layer.setPointerCapture(event.pointerId);
      layer.addEventListener('pointermove', follow);
      follow(event);
    });
    layer.addEventListener('pointerup', () => layer.removeEventListener('pointermove', follow));

    clearToasts();
    windowNode.classList.remove('open');
    placing = { layer, place };
    stage.append(layer);
    draw();
  }

  function stopPlacing(save) {
    if (!placing) return;
    const { layer, place } = placing;
    placing = null;
    layer.remove();
    if (save) changeSettings(place);
    windowNode.classList.toggle('open', opened);
    render();
    pump();
  }

  function clearToasts() {
    waiting.length = 0;
    toastsNode.replaceChildren();
  }

  function dismiss(toast) {
    if (toast.classList.contains('leaving')) return;
    toast.classList.add('leaving');
    setTimeout(() => {
      toast.remove();
      pump();
    }, 220);
  }

  function pump() {
    if (placing) return;
    while (waiting.length && toastsNode.childElementCount < VISIBLE) {
      const toast = h('div', { className: 'toast' }, card(waiting.shift()));
      toast.addEventListener('animationend', (event) => { if (event.animationName === 'life') dismiss(toast); });
      toast.addEventListener('click', () => dismiss(toast));
      toastsNode.append(toast);
    }
  }

  const resize = () => stage.style.setProperty('--zoom', zoom());
  const windowNode = h('div', { className: 'window', role: 'dialog' });
  const toastsNode = h('div', { className: 'toasts', role: 'status' });
  const stage = h('div', { className: 'stage' }, toastsNode, windowNode);
  root.append(stage);
  addEventListener('resize', resize);

  window.rgNotify = {
    start({ css, emblem, fonts }) {
      sheet.replaceSync(css);
      assets.emblem = `data:image/png;base64,${emblem}`;
      for (const font of fonts) {
        const bytes = Uint8Array.from(atob(font), (char) => char.charCodeAt(0));
        new FontFace('RG Inter', bytes, { weight: '400 600' }).load().then((face) => document.fonts.add(face));
      }
      resize();
      document.body.append(host);
      render();
      send('ready');
    },
    update(next) {
      const shown = (value) => JSON.stringify([value.view, value.online, value.systems, value.profile]);
      const before = shown(state);
      state = { ...state, ...next };
      const busy = placing || (opened && state.view === 'connected' && shown(state) === before);
      if (!busy) render();
    },
    show(item) {
      waiting.push(item);
      pump();
    },
    preview() {
      waiting.push(sample());
      pump();
    },
    toggle() {
      setOpened(!opened);
    },
    close() {
      if (placing) stopPlacing();
      else setOpened(false);
    },
    destroy() {
      setOpened(false);
      removeEventListener('resize', resize);
      host.remove();
      delete window.rgNotify;
    },
  };
})();
