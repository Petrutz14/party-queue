function userToken() {
  let token = localStorage.getItem('party-token');
  if (!token) {
    // crypto.randomUUID is missing on plain-http LAN addresses, which is how guests usually connect.
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('party-token', token);
  }
  return token;
}

export const token = userToken();
export const savedName = () => localStorage.getItem('party-name') ?? '';
export const saveName = (name) => localStorage.setItem('party-name', name);

export const isHuman = () =>
  fetch('/api/human', { headers: { 'X-User-Token': token } })
    .then((res) => res.json())
    .then((body) => body.human === true)
    .catch(() => false);

export async function confirmHuman(capToken) {
  const res = await fetch('/api/human', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Token': token },
    body: JSON.stringify({ token: capToken }),
  });
  if (res.ok) return;
  const body = await res.json().catch(() => ({}));
  throw new Error(body.error ?? "The server isn't responding. Try again.");
}

export async function createRoom(name, mode) {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Token': token },
    body: JSON.stringify({ name, mode }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(body.error ?? "The server isn't responding. Try again."), { status: res.status });
  }
  return body.code;
}

// XMLHttpRequest rather than fetch, because fetch has no upload progress.
export function uploadTrack(code, file, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('title', file.name.replace(/\.[^.]+$/, '').slice(0, 200));
    form.append('audio', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/rooms/${code}/tracks`);
    xhr.setRequestHeader('X-User-Token', token);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onerror = () => reject(new Error('The upload was interrupted. Try again.'));
    xhr.onload = () => {
      if (xhr.status === 201) resolve();
      else reject(new Error(xhr.response?.error ?? 'The upload failed. Try again.'));
    };
    xhr.send(form);
  });
}

// A localhost link is useless to guests, so swap in this machine's network address.
export async function shareUrl(code) {
  const url = new URL(`/room/${code}`, location.origin);
  if (['localhost', '127.0.0.1'].includes(url.hostname)) {
    const { address } = await fetch('/api/lan-address').then((r) => r.json()).catch(() => ({}));
    if (address) url.hostname = address;
  }
  return url.href;
}
