(() => {
  window.rgNotify?.destroy();

  const PREFIX = 'rgnotify|';
  const AVATARS = 'https://mvk.rodina-guard.com/api/avatars/vk/';
  const SOURCE = 'https://github.com/Codera-Development/rguard-notify';
  const KINDS = [['personal', 'Личные'], ['reply', 'Ответы мне'], ['all', '@all']];
  const EVERYONE = /^[@*](all|все|everyone|online|онлайн|here|здесь)$/i;
  const ICONS = {
    github: '<path fill="currentColor" stroke="none" d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.08 1.83 2.81 1.3 3.5 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6.02 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3"/>',
    sound: '<path d="M4 9.5v5h3.3l4.7 4v-13l-4.7 4H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.4a7.9 7.9 0 0 1 0 11.2"/>',
    silent: '<path d="M4 9.5v5h3.3l4.7 4v-13l-4.7 4H4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    move: '<path d="M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5"/>',
  };
  const CARD = 360;
  const MARGIN = 24;
  const SNAP = 14;
  const NAMED = 6;
  const LEAVE = 240;
  const DEPTH = 3;
  const PEEK = 9;
  const GAP = 8;
  const KEEP = 12;
  const LIFE = 8000;
  const LIFE_IN_STACK = 4000;
  const READ = 2500;

  let state = { view: 'signed_out', systems: [], settings: null };
  let opened = false;
  let cursorWasShown = false;
  let placing = null;
  let spread = false;
  let folding = 0;
  const waiting = [];
  const stack = [];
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

  const image = (className, src, onerror = (event) => event.target.removeAttribute('src')) =>
    h('img', { className, src, alt: '', draggable: false, onerror });
  const portrait = (id, name) => image('', `${AVATARS}${id}?l=${encodeURIComponent([...name][0] || '')}`);
  const crest = (system) => (system.crest ? image('', system.crest, (event) => event.target.remove()) : null);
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

  const card = (item) => h('article', { className: 'card' },
    h('div', { className: 'face' },
      portrait(item.sender.id, item.sender.name),
      crest(item.system)),
    h('div', { className: 'body' },
      h('div', { className: 'name' }, item.sender.name),
      h('div', { className: 'text' }, item.parts.map((part) => {
        if (!part.me) return part.text;
        return h('b', EVERYONE.test(part.text.trim()) ? { className: 'everyone' } : {}, part.text);
      }))));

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
    const lettered = state.systems.length <= NAMED || !system.crest;
    const mark = () => {
      const silent = state.settings.silent.includes(system.id);
      node.setAttribute('aria-pressed', !silent);
      node.title = silent ? `${system.name}: включить` : `${system.name}: выключить`;
    };
    const node = h('button', {
      className: 'server',
      onclick: () => {
        const others = state.settings.silent.filter((id) => id !== system.id);
        const silent = others.length !== state.settings.silent.length;
        changeSettings({ silent: silent ? others : [...others, system.id] });
        mark();
      },
    }, system.crest ? image('', system.crest) : null, lettered ? h('span', {}, system.name) : null);
    mark();
    return node;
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
    const place = h('button', { className: 'button', disabled: mode === 'chat', onclick: startPlacing }, icon('move'), 'Место');
    const sound = h('label', { className: volume > 0 ? 'sound' : 'sound zero', title: 'Громкость' },
      icon('sound'), icon('silent'),
      h('input', {
        type: 'range',
        className: 'volume',
        min: 0,
        max: 100,
        value: volume,
        style: `--value:${volume}%`,
        oninput: (event) => {
          event.target.style.setProperty('--value', `${event.target.value}%`);
          sound.classList.toggle('zero', Number(event.target.value) === 0);
        },
        onchange: (event) => {
          changeSettings({ volume: Number(event.target.value) });
          send('sound');
        },
      }));
    return h('div', { className: 'settings' },
      h('div', { className: 'line' }, choice([['window', 'Окном'], ['chat', 'В чате']], mode, (value) => {
        changeSettings({ mode: value });
        place.disabled = value === 'chat';
        clearToasts();
        send('preview');
      }), place),
      sound,
      state.systems.length > 1
        ? h('div', { className: state.systems.length > NAMED ? 'servers many' : 'servers' }, state.systems.map(server))
        : null,
      kindsTable());
  }

  function account() {
    const name = state.profile?.name || '';
    return h('footer', { className: state.online ? 'account' : 'account offline' },
      state.online && state.profile ? portrait(state.profile.vkId || 0, name) : h('i'),
      h('span', {}, state.online ? name : 'Нет связи'),
      h('button', { className: 'button quiet', onclick: () => send('signOut') }, 'Выйти'));
  }

  const zoom = () => clamp(innerHeight / 1080, 0.8, 2.5);

  function dragWindow(event) {
    if (event.target.closest('button, input')) return;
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

  function bar(...content) {
    return h('header', { className: 'bar', onpointerdown: dragWindow },
      h('div', { className: 'face own' }, image('', assets.emblem)),
      h('div', { className: 'brand' }, 'Notify'),
      content,
      h('button', { className: 'round', title: 'GitHub', onclick: () => window.cef?.Open(SOURCE, 1) }, icon('github')),
      h('button', { className: 'key', title: 'Закрыть', onclick: () => setOpened(false) }, 'Esc'));
  }

  function signInView() {
    const notice = state.notice ? h('p', { className: 'notice' }, state.notice) : null;
    if (state.view === 'pairing') {
      return h('div', { className: 'sign-in' },
        h('p', { className: 'text' }, 'Сверьте код с браузером'),
        h('div', { className: 'code', role: 'img', 'aria-label': state.code || '' },
          [...String(state.code || '')].map((char) => h('span', {}, char))),
        notice,
        h('button', { className: 'button light large', onclick: () => window.cef?.Open(state.url, 1) }, 'Открыть браузер'));
    }
    return h('div', { className: 'sign-in' },
      h('p', { className: 'text' }, h('b', {}, '@вы'), ', вас упомянули в беседе'),
      notice,
      h('button', { className: 'button light large', disabled: state.view === 'starting', onclick: () => send('signIn') }, 'Войти через форум'));
  }

  function panel() {
    if (state.view !== 'connected') return [bar(), signInView()];
    const power = h('input', {
      type: 'checkbox',
      className: 'switch',
      title: 'Уведомления',
      checked: !state.settings.muted,
      onchange: (event) => {
        changeSettings({ muted: !event.target.checked });
        windowNode.classList.toggle('off', state.settings.muted);
      },
    });
    return [bar(power), settingsView(), account()];
  }

  function render() {
    const connected = state.view === 'connected';
    windowNode.classList.toggle('compact', !connected);
    windowNode.classList.toggle('off', connected && Boolean(state.settings?.muted));
    windowNode.replaceChildren(...panel());
    if (!state.settings) return;
    putAt(toastsNode, state.settings.x, state.settings.y);
    arrange();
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
    const node = h('div', { className: 'ghost' }, card(sample()));
    const vertical = h('i', { className: 'guide vertical' });
    const horizontal = h('i', { className: 'guide horizontal' });
    const done = h('button', { className: 'button light', onclick: () => stopPlacing(true) }, 'Готово');
    const layer = h('div', { className: 'placing' }, vertical, horizontal, node, done);
    const place = { x: state.settings.x, y: state.settings.y };
    const rule = { x: place.x === 0.5 ? '50%' : '', y: place.y === 0.5 ? '50%' : '' };

    const draw = () => {
      putAt(node, place.x, place.y);
      vertical.style.left = rule.x;
      horizontal.style.top = rule.y;
      vertical.classList.toggle('shown', Boolean(rule.x));
      horizontal.classList.toggle('shown', Boolean(rule.y));
      done.classList.toggle('high', place.y > 0.7);
    };
    const snap = (value, size, total) =>
      [(total - size) / 2, MARGIN, total - size - MARGIN].find((point) => Math.abs(point - value) < SNAP)
        ?? clamp(value, 0, total - size);
    const ruleAt = (value, size, total) => {
      if (value === (total - size) / 2) return '50%';
      if (value === MARGIN) return `${MARGIN}px`;
      return value === total - size - MARGIN ? `calc(100% - ${MARGIN}px)` : '';
    };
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
      rule.x = ruleAt(left, CARD, width);
      rule.y = ruleAt(top, size, height);
      draw();
    };

    layer.addEventListener('pointerdown', (event) => {
      if (event.target === done) return;
      layer.setPointerCapture(event.pointerId);
      layer.addEventListener('pointermove', follow);
      layer.classList.add('held');
      follow(event);
    });
    layer.addEventListener('pointerup', () => {
      layer.removeEventListener('pointermove', follow);
      layer.classList.remove('held');
    });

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
    stack.length = 0;
    toastsNode.replaceChildren();
  }

  function leave(entry) {
    stack.splice(stack.indexOf(entry), 1);
    entry.node.classList.remove('front');
    entry.node.classList.add('leaving');
    setTimeout(() => entry.node.remove(), LEAVE);
  }

  function dismiss(entry) {
    if (!stack.includes(entry)) return;
    leave(entry);
    arrange();
  }

  function expire(entry) {
    entry.seen = true;
    stack.filter((other) => other.seen).forEach(leave);
    arrange();
  }

  function unfold() {
    clearTimeout(folding);
    if (spread) return;
    spread = performance.now();
    arrange();
  }

  function fold() {
    clearTimeout(folding);
    folding = setTimeout(() => {
      if (performance.now() - spread > READ) stack.forEach((entry) => { entry.seen = true; });
      spread = false;
      arrange();
    }, 160);
  }

  function room() {
    const { y } = state.settings;
    const height = innerHeight / zoom();
    if (y === 0.5) return height - MARGIN * 2;
    return (y > 0.5 ? y : 1 - y) * height - MARGIN;
  }

  function lead(entry) {
    for (const other of stack) {
      if (other === entry || !other.since) continue;
      other.seen ||= performance.now() - other.since > READ;
      other.since = 0;
      other.node.classList.remove('front');
    }
    if (entry.since) return;
    entry.since = performance.now();
    const unread = stack.some((other) => other !== entry && !other.seen);
    entry.node.style.setProperty('--life', `${unread ? LIFE_IN_STACK : LIFE}ms`);
    entry.node.classList.add('front');
  }

  function arrange() {
    const [front] = stack;
    toastsNode.classList.toggle('spread', Boolean(spread));
    if (!front) {
      spread = false;
      return;
    }
    const direction = state.settings.y > 0.5 ? -1 : 1;
    const limit = room();
    let offset = 0;
    const places = stack.map((entry, index) => {
      if (!spread) return { y: Math.min(index, DEPTH - 1) * PEEK, shown: index < DEPTH };
      const place = { y: offset, shown: index === 0 || offset + entry.height <= limit };
      if (place.shown) offset += entry.height + GAP;
      return place;
    });
    const shown = places.filter((place) => place.shown).length;
    const total = spread ? offset - GAP : front.height + (shown - 1) * PEEK;
    const start = state.settings.y === 0.5 ? -total / 2 : 0;

    stack.forEach(({ node, height, more }, index) => {
      const { y, shown: visible } = places[index];
      const behind = !spread && index > 0;
      const rest = spread ? stack.length - shown : stack.length - 1;
      node.classList.toggle('behind', behind);
      node.classList.toggle('hidden', !visible);
      node.classList.toggle('counted', index === 0 && rest > 0);
      node.style.zIndex = stack.length - index;
      node.style.height = `${behind ? front.height : height}px`;
      node.style.setProperty('--y', `${start + direction * y}px`);
      node.style.setProperty('--depth', behind ? Math.min(index, DEPTH - 1) : 0);
      node.style.setProperty('--scale', behind ? 1 - Math.min(index, DEPTH - 1) * 0.05 : 1);
      more.textContent = index === 0 && rest > 0 ? `+${rest}` : '';
    });
    lead(front);
  }

  function pump() {
    if (placing) return;
    while (waiting.length) {
      const more = h('span', { className: 'more' });
      const node = h('div', { className: 'toast' }, h('div', { className: 'slot' }, card(waiting.shift()), more));
      const entry = { node, more, height: 0, seen: false, since: 0 };
      node.addEventListener('animationend', (event) => { if (event.animationName === 'life') expire(entry); });
      node.addEventListener('click', () => dismiss(entry));
      stack.unshift(entry);
      toastsNode.append(node);
      entry.height = node.offsetHeight;
      stack.slice(KEEP).forEach(leave);
      arrange();
    }
  }

  const resize = () => stage.style.setProperty('--zoom', zoom());
  const windowNode = h('div', { className: 'window', role: 'dialog' });
  const toastsNode = h('div', { className: 'toasts', role: 'status', onpointerenter: unfold, onpointerleave: fold });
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
