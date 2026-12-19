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
      box.append(button);
    });

    const address = info.addresses[selected];
    $('selectedUrl').textContent = address.url;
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
    $('copyAddress').addEventListener('click', async () => {
      await window.pp.copy(info.addresses[selected].url);
      const button = $('copyAddress');
      button.textContent = 'Copied';
      window.setTimeout(() => { button.textContent = 'Copy address'; }, 1400);
    });
    await renderAddresses();
    renderStatus(await window.pp.status());
    window.pp.onStatus(renderStatus);

    await window.pp.fit(document.querySelector('header').offsetHeight + document.querySelector('main').offsetHeight);
  }

  init().catch((error) => {
    $('statusText').textContent = 'Dashboard unavailable';
    console.error('[dashboard]', error);
  }).finally(() => window.pp.ready());
})();
