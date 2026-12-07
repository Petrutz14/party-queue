import { useEffect, useRef, useState } from 'react';
import { uploadTrack } from './api.js';

export function AddTrack({ code }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const uploading = progress !== null;

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreview(null);
    };
  }, [file]);

  async function submit(event) {
    event.preventDefault();
    setError(null);
    setProgress(0);
    try {
      await uploadTrack(code, file, setProgress);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      setError(err.message);
    }
    setProgress(null);
  }

  return (
    <form className="add" onSubmit={submit}>
      <h2>Add a track</h2>
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg"
        aria-label="Audio file"
        disabled={uploading}
        onChange={(e) => {
          setFile(e.target.files[0] ?? null);
          setError(null);
        }}
      />
      {preview && !uploading && <audio controls src={preview} aria-label="Preview, only you can hear this" />}
      {uploading && <progress aria-label="Upload progress" max={1} value={progress} />}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary" disabled={!file || uploading}>{uploading ? 'Adding…' : 'Add to queue'}</button>
      <small>Up to 50 MB and 15 minutes.</small>
    </form>
  );
}
