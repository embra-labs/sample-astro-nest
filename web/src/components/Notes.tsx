import { useEffect, useState } from 'react';

type Note = { id: number; text: string };

export default function Notes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState('');
  const load = () => fetch('/api/notes').then((r) => r.json()).then(setNotes);
  useEffect(() => { load(); }, []);
  const add = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (!text.trim()) return;
    fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
      .then(() => { setText(''); load(); });
  };
  return (
    <section className="card">
      <header>
        <h2>Ghi dữ liệu</h2>
        <p className="muted">Mỗi note là một dòng trong table <span className="mono">notes</span>; số dòng ở trên tăng theo.</p>
      </header>
      <form className="note-form" onSubmit={add}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Viết một note…" maxLength={200} />
        <button type="submit">Thêm</button>
      </form>
      <ul className="notes">
        {notes.map((n) => (
          <li key={n.id}><span>{n.text}</span><span className="muted mono">#{n.id}</span></li>
        ))}
        {notes.length === 0 && <li className="muted">Chưa có note.</li>}
      </ul>
    </section>
  );
}
