import { useCallback, useEffect, useRef, useState } from 'react';
import { token } from './api.js';

const RECONNECT_MS = 1500;
const PING_BURST = 8;
const PING_BURST_GAP_MS = 120;
const PING_INTERVAL_MS = 3000;
const SILENCE_LIMIT_MS = 10_000;
const MAX_MESSAGES = 100;

export function useRoom(code, name, player, onUnverified) {
  const [state, setState] = useState(null);
  const [messages, setMessages] = useState([]);
  const [userId, setUserId] = useState(null);
  const [connected, setConnected] = useState(false);
  const [closedMessage, setClosedMessage] = useState(null);
  const [error, setError] = useState(null);
  const [audio, setAudio] = useState({ phase: 'idle', drift: null, rtt: null });
  const socketRef = useRef(null);
  const onUnverifiedRef = useRef(onUnverified);
  onUnverifiedRef.current = onUnverified;

  const send = useCallback((message) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  useEffect(() => {
    player.onChange = setAudio;
    let stopped = false;
    let retryTimer;
    let pingTimer;
    let watchdog;

    function connect() {
      const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      socketRef.current = socket;

      // A dropped network often leaves the socket looking open, so time unanswered pings too.
      let waitingSince = performance.now();
      const disconnected = () => {
        clearTimeout(pingTimer);
        clearInterval(watchdog);
        if (stopped) return;
        setConnected(false);
        retryTimer = setTimeout(connect, RECONNECT_MS);
      };
      watchdog = setInterval(() => {
        if (waitingSince === null || performance.now() - waitingSince < SILENCE_LIMIT_MS) return;
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close();
        disconnected();
      }, 1000);

      let pings = 0;
      const ping = () => {
        waitingSince ??= performance.now();
        send({ type: 'ping', t0: performance.now() });
        pings += 1;
        pingTimer = setTimeout(ping, pings < PING_BURST ? PING_BURST_GAP_MS : PING_INTERVAL_MS);
      };

      socket.onopen = () => {
        player.clock.reset();
        player.retryFailed();
        send({ type: 'join', code, token, name });
        ping();
      };
      socket.onmessage = (event) => {
        const receivedAt = performance.now();
        waitingSince = null;
        const message = JSON.parse(event.data);
        if (message.type === 'pong') player.clock.addSample(message.t0, message.serverTime, receivedAt);
        if (message.type === 'joined') {
          setUserId(message.userId);
          setConnected(true);
        }
        if (message.type === 'state') {
          setState(message.state);
          player.update(message.state);
        }
        if (message.type === 'messages') setMessages(message.messages);
        if (message.type === 'message') setMessages((list) => [...list, message.message].slice(-MAX_MESSAGES));
        if (message.type === 'error') setError(message.message);
        // The join page shows the bot check again.
        if (message.type === 'unverified') {
          stopped = true;
          onUnverifiedRef.current();
        }
        if (message.type === 'closed') {
          stopped = true;
          player.destroy();
          setClosedMessage(message.message);
        }
      };
      socket.onclose = disconnected;
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(pingTimer);
      clearInterval(watchdog);
      socketRef.current.onmessage = null;
      socketRef.current.onopen = null;
      socketRef.current.close();
    };
  }, [code, name, player, send]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(timer);
  }, [error]);

  return { state, messages, userId, connected, closedMessage, error, audio, send };
}
