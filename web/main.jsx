import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as Dialog from '@radix-ui/react-dialog';
import '../shared/theme.css';
import './style.css';

const STATUS_TEXT = {
  running: 'Presentation running',
  idle: 'Ready to start',
  off: 'PowerPoint is not open'
};

function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [hours, minutes, seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

function App() {
  const [connection, setConnection] = useState('connecting');
  const [snapshot, setSnapshot] = useState(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [pinOpen, setPinOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [stopOpen, setStopOpen] = useState(false);
  const [commandPending, setCommandPending] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const socketRef = useRef(null);
  const connectRef = useRef(null);
  const pinRef = useRef(sessionStorage.getItem('pp-pin') || '');
  const commandPendingRef = useRef(false);
  const commandTimer = useRef(null);
  const announcementTimer = useRef(null);

  useEffect(() => {
    let retryTimer;
    let retryCount = 0;
    let disposed = false;

    function connect(candidatePin = pinRef.current) {
      if (disposed || (socketRef.current && socketRef.current.readyState <= WebSocket.OPEN)) return;
      clearTimeout(retryTimer);
      setConnection('connecting');
      setPinBusy(Boolean(candidatePin));
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      const socket = new WebSocket(`${protocol}://${location.host}/ws`);
      socketRef.current = socket;

      socket.onopen = () => {
        if (socket !== socketRef.current) return;
        socket.send(JSON.stringify({ type: 'auth', pin: candidatePin || '' }));
      };

      socket.onmessage = (event) => {
        if (socket !== socketRef.current) return;
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          setAnnouncement('Received an unreadable update. Reconnecting…');
          socket.close();
          return;
        }
        if (message.type === 'state') {
          retryCount = 0;
          setConnection('connected');
          setPinBusy(false);
          setPinOpen(false);
          setPinMessage('');
          if (candidatePin) {
            sessionStorage.setItem('pp-pin', candidatePin);
            pinRef.current = candidatePin;
          }
          setClockOffset(message.serverTime - Date.now());
          setSnapshot(message.data);
        } else if (message.type === 'error') {
          setAnnouncement(message.message || 'The command could not be completed.');
        }
      };

      socket.onclose = (event) => {
        if (socket !== socketRef.current || disposed) return;
        setPinBusy(false);
        if (event.code === 4001 || event.code === 4029) {
          sessionStorage.removeItem('pp-pin');
          pinRef.current = '';
          setPinInput('');
          setPinOpen(true);
          if (event.code === 4029) {
            setConnection('locked');
            setPinMessage('Too many incorrect codes. Wait a minute before trying again.');
          } else {
            setConnection('locked');
            setPinMessage(candidatePin ? 'That code was not accepted. Try again.' : 'Enter the four-digit code shown on the computer.');
          }
          return;
        }
        setConnection('reconnecting');
        retryTimer = setTimeout(() => connect(pinRef.current), Math.min(8000, 500 * 2 ** retryCount++));
      };

      socket.onerror = () => socket.close();
    }

    connectRef.current = connect;
    connect(pinRef.current);
    const clockTimer = setInterval(() => setNow(Date.now()), 500);

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      clearInterval(clockTimer);
      clearTimeout(commandTimer.current);
      clearTimeout(announcementTimer.current);
      socketRef.current?.close();
    };
  }, []);

  const running = Boolean(snapshot?.connected && snapshot?.state === 'running');
  const canControl = connection === 'connected' && Boolean(snapshot?.connected);
  const elapsed = snapshot?.startedAt ? formatDuration(now + clockOffset - snapshot.startedAt) : '00:00:00';
  const slideNumber = running ? String(snapshot.slide).padStart(2, '0') : '—';
  const presentationStatus = connection === 'reconnecting'
    ? 'Waiting to reconnect'
    : connection === 'connecting'
      ? 'Connecting to the computer'
      : connection === 'locked'
        ? 'Connection code required'
        : !snapshot
          ? 'Waiting for PowerPoint'
          : snapshot.connected
            ? (snapshot.state === 'running' && snapshot.blank ? 'Screen hidden' : STATUS_TEXT[snapshot.state] || snapshot.state)
            : 'PowerPoint is not responding';

  function send(command) {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !canControl) {
      setAnnouncement('Not connected to PowerPoint. Reconnecting…');
      return;
    }
    if (commandPendingRef.current) return;

    commandPendingRef.current = true;
    setCommandPending(true);
    if (navigator.vibrate) navigator.vibrate(12);
    try {
      socket.send(JSON.stringify({ type: 'command', command }));
      setAnnouncement(`${command === 'next' ? 'Next slide' : command === 'prev' ? 'Previous slide' : command === 'blank' ? 'Screen display' : command === 'start' ? 'Start presentation' : 'End presentation'} command sent.`);
    } catch {
      setAnnouncement('The command could not be sent. Reconnecting…');
    }
    clearTimeout(commandTimer.current);
    commandTimer.current = setTimeout(() => {
      commandPendingRef.current = false;
      setCommandPending(false);
    }, 350);
    clearTimeout(announcementTimer.current);
    announcementTimer.current = setTimeout(() => setAnnouncement(''), 1800);
  }

  function submitPin(event) {
    event.preventDefault();
    if (pinInput.length !== 4 || pinBusy) return;
    pinRef.current = pinInput;
    connectRef.current?.(pinInput);
  }

  useEffect(() => {
    function onKeyDown(event) {
      if (pinOpen || stopOpen || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const commands = {
        ArrowRight: 'next', PageDown: 'next', ' ': 'next',
        ArrowLeft: 'prev', PageUp: 'prev', b: 'blank', B: 'blank', '.': 'blank'
      };
      const command = commands[event.key];
      if (!command) return;
      event.preventDefault();
      if (command === 'next' || command === 'prev') {
        if (running) send(command);
      } else if (command === 'blank' && running) {
        send(command);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pinOpen, stopOpen, running, canControl]);

  useEffect(() => {
    if (document.visibilityState === 'visible' && 'wakeLock' in navigator) {
      navigator.wakeLock.request('screen').catch(() => {});
    }
  }, []);

  return (
    <div className="remote-shell">
      <header className="topbar">
        <div className="wordmark">
          <span className="wordmark-mark" aria-hidden="true">P<span>.</span></span>
          <span className="wordmark-name">PowerPointer</span>
        </div>
        <div className={`connection connection--${connection}`} role="status" aria-live="polite">
          <span className="connection-mark" aria-hidden="true" />
          <span>{connection === 'connected' ? 'Connected' : connection === 'reconnecting' ? 'Reconnecting' : connection === 'locked' ? 'Code required' : 'Connecting'}</span>
        </div>
      </header>

      <main id="main" className={`console ${running ? 'console--running' : ''}`}>
        <h1 className="sr-only">PowerPoint presentation remote</h1>
        <section className="readout" aria-label="Presentation status">
          <div className="readout-topline">
            <p className="eyebrow">LIVE PRESENTATION</p>
            <p className="presentation-status" aria-live="polite">{presentationStatus}</p>
          </div>
          {!snapshot?.connected && connection === 'connected' && (
            <div className="system-message" role="status">
              <strong>PowerPoint is unavailable.</strong> Check that it is open and try again.
            </div>
          )}
          {running && (
            <div className="slide-readout" aria-label={`Slide ${snapshot.slide} of ${snapshot.total}`}>
              <span className="slide-current" aria-hidden="true">{slideNumber}</span>
              <span className="slide-total" aria-hidden="true">/ {String(snapshot.total).padStart(2, '0')}</span>
            </div>
          )}
          <div className="readout-meta">
            <div className="timer-block">
              <span className="meta-label">ELAPSED</span>
              <time className="timer" aria-label={`Presentation time ${elapsed}`}>{elapsed}</time>
            </div>
            {running && snapshot.blank && <span className="blank-state">Projector screen is black</span>}
          </div>
        </section>

        <section className="notes-panel" aria-label="Speaker notes">
          <div className="notes-heading"><span className="eyebrow">SPEAKER NOTES</span><span className="notes-index">{running ? `SLIDE ${snapshot.slide}` : '—'}</span></div>
          <p className={`notes-content ${!snapshot?.notes ? 'notes-content--empty' : ''}`}>
            {running ? (snapshot.notes?.trim() || 'No notes for this slide.') : 'Notes appear here when a slide show is running.'}
          </p>
        </section>

        <section className="controls" aria-label="Presentation controls">
          <div className="secondary-actions">
            <button className={`text-action ${canControl && snapshot?.state === 'idle' ? 'text-action--primary' : ''}`} type="button" disabled={!canControl || !snapshot || snapshot.state !== 'idle' || commandPending} onClick={() => send('start')}>Start presentation</button>
            <Dialog.Root open={stopOpen} onOpenChange={setStopOpen}>
              <Dialog.Trigger asChild>
                <button className="text-action text-action--danger" type="button" disabled={!canControl || !running || commandPending}>End presentation</button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog-content" aria-describedby="stop-description">
                  <Dialog.Title className="dialog-title">End the presentation?</Dialog.Title>
                  <Dialog.Description id="stop-description" className="dialog-description">
                    The slide show will close on the presentation computer. You can start it again from this remote.
                  </Dialog.Description>
                  <div className="dialog-actions">
                    <Dialog.Close asChild><button className="dialog-button" type="button">Keep presenting</button></Dialog.Close>
                    <button className="dialog-button dialog-button--danger" type="button" onClick={() => { send('stop'); setStopOpen(false); }}>End presentation</button>
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            <button className={`text-action ${running && snapshot.blank ? 'text-action--active' : ''}`} type="button" disabled={!canControl || !running || commandPending} onClick={() => send('blank')}>
              {snapshot?.blank ? 'Show screen' : 'Black screen'}
            </button>
          </div>

          <div className="slide-controls">
            <button className="nav-button nav-button--previous" type="button" disabled={!canControl || !running || commandPending} onClick={() => send('prev')} aria-label="Go to previous slide">
              <span className="nav-arrow" aria-hidden="true">←</span><span>Previous</span>
            </button>
            <button className="nav-button nav-button--next" type="button" disabled={!canControl || !running || commandPending} onClick={() => send('next')} aria-label="Go to next slide">
              <span>Next slide</span><span className="nav-arrow" aria-hidden="true">→</span>
            </button>
          </div>
          <p className="action-feedback" aria-live="polite">{announcement}</p>
        </section>
      </main>

      <Dialog.Root open={pinOpen} onOpenChange={(open) => { if (!pinOpen) setPinOpen(open); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog-content pin-dialog" aria-describedby="pin-description" onOpenAutoFocus={(event) => { event.preventDefault(); document.getElementById('pin-input')?.focus(); }}>
            <Dialog.Title className="dialog-title">Enter connection code</Dialog.Title>
            <Dialog.Description id="pin-description" className="dialog-description">
              Use the four-digit code shown in PowerPointer on your computer.
            </Dialog.Description>
            <form className="pin-form" onSubmit={submitPin}>
              <label className="sr-only" htmlFor="pin-input">Four-digit connection code</label>
              <input
                id="pin-input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                maxLength={4}
                value={pinInput}
                aria-describedby={pinMessage ? 'pin-feedback' : undefined}
                onChange={(event) => {
                  const value = event.target.value.replace(/\D/g, '').slice(0, 4);
                  setPinInput(value);
                  setPinMessage('');
                  if (value.length === 4) {
                    pinRef.current = value;
                    setPinBusy(true);
                    connectRef.current?.(value);
                  }
                }}
              />
              <button className="dialog-button dialog-button--primary" type="submit" disabled={pinInput.length !== 4 || pinBusy}>
                {pinBusy ? 'Connecting…' : 'Connect'}
              </button>
            </form>
            <p id="pin-feedback" className="pin-feedback" role="alert">{pinMessage}</p>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <footer className="keyboard-hint" aria-label="Keyboard shortcuts">
        <span>Keyboard</span><kbd>←</kbd><kbd>→</kbd><span>to change slides</span><kbd>B</kbd><span>to black screen</span>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
