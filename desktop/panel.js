'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const STATUS = { running: 'Presentation running', idle: 'Ready to start', off: 'PowerPoint is not open' };
  let info = null;
  let selected = 0;

  function statusText(s) {
    if (!s) return 'Waiting for status…';
    if (s.connected) return s.state === 'running' && s.blank ? 'Screen hidden' : STATUS[s.state] || s.state;
    return 'PowerPoint is not responding';
  }

  function renderStatus(s) {
    $('statusText').textContent = statusText(s);
    $('dot').className = 'status-mark ' + (s?.connected ? 'status-mark--ok' : 'status-mark--bad');
    $('slide').textContent = s && s.state === 'running' ? `${s.slide} of ${s.total}` : '—';
    $('clients').textContent = s?.clients ?? 0;
  }

  async function renderAddresses() {
    const box = $('addrs');
    box.replaceChildren();
    info.addresses.forEach((address, index) => {
      const entry = document.createElement('div');
      entry.className = 'address-entry';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'address-option' + (index === selected ? ' address-option--selected' : '');
      button.setAttribute('aria-pressed', String(index === selected));
      button.addEventListener('click', () => {
        selected = index;
        renderAddresses();
      });

      const url = document.createElement('span');
      url.className = 'address-url';
      url.textContent = address.url;
      const name = document.createElement('span');
      name.className = 'address-name';
      name.textContent = address.name;
      button.append(url, name);

      const copyButton = document.createElement('button');
      copyButton.type = 'button';
      copyButton.className = 'copy-button';
      copyButton.textContent = 'Copy';
      copyButton.setAttribute('aria-label', `Copy address for ${address.name}`);
      copyButton.addEventListener('click', async () => {
        await window.pp.copy(address.url);
        copyButton.textContent = 'Copied';
        window.setTimeout(() => { copyButton.textContent = 'Copy'; }, 1400);
      });

      entry.append(button, copyButton);
      box.append(entry);
    });

    const address = info.addresses[selected];
    try {
      const image = await window.pp.qr(address.url);
      $('qr').src = image;
      $('qr').hidden = !image;
      $('qrMessage').hidden = Boolean(image);
    } catch {
      $('qr').hidden = true;
      $('qrMessage').hidden = false;
    }
  }

  async function init() {
    info = await window.pp.info();
    if (!info) throw new Error('Unable to load dashboard information.');
    $('platform').textContent = info.platform;
    $('pin').textContent = info.pin || 'Off';
    $('pinNote').textContent = !info.pin ? 'PIN protection is disabled.'
      : info.pinAuto ? 'A new code is generated each time the server starts.' : 'Using the fixed code from configuration.';
    await renderAddresses();
    renderStatus(await window.pp.status());
    window.pp.onStatus(renderStatus);

    const fitPanel = () => window.pp.fit(
      document.querySelector('header').offsetHeight + document.querySelector('main').offsetHeight
    );
    await fitPanel();
    await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    await fitPanel();
  }

  init().catch((error) => {
    $('statusText').textContent = 'Dashboard unavailable';
    console.error('[dashboard]', error);
  }).finally(() => window.pp.ready());
})();
