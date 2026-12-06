import { useEffect, useState } from 'react';

type SchemaObject = { kind: 'table' | 'column' | 'index' | 'constraint'; name: string; table?: string; present: boolean };
type Migration = { name: string; sha256: string; statements: number; objects: SchemaObject[]; status: 'applied' | 'missing' | 'unknown' };
type Overview = {
  migrationsFound: boolean;
  release: { gitSha: string | null; startedAt: string; node: string; fork: boolean };
  postgres: { version: string; database: string; role: string; size: number; now: string };
  tables: { name: string; columns: number; rows: number; size: number }[];
  migrations: Migration[];
};

const REFRESH_MS = 10_000;
const kindLabel = { table: 'table', column: 'column', index: 'index', constraint: 'constraint' } as const;

function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString('vi-VN', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u[i]}`;
}
const num = (n: number) => n.toLocaleString('vi-VN');
const time = (s: string) => new Date(s).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit' });

function Status({ m }: { m: Migration }) {
  if (m.status === 'applied') return <span className="badge ok">Đã áp</span>;
  if (m.status === 'missing') return <span className="badge bad">Thiếu trong DB</span>;
  return <span className="badge">Không kiểm được</span>;
}

function MigrationRow({ m }: { m: Migration }) {
  const [open, setOpen] = useState(false);
  const missing = m.objects.filter((o) => !o.present).length;
  return (
    <li className="mig">
      <button className="mig-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="chev" aria-hidden="true">{open ? '▾' : '▸'}</span>
        <span className="mono">{m.name}</span>
        <span className="muted mono" title={m.sha256}>{m.sha256.slice(0, 12)}</span>
        <span className="muted">{m.statements} câu lệnh · {m.objects.length} object{missing ? ` · thiếu ${missing}` : ''}</span>
        <Status m={m} />
      </button>
      {open && (
        <ul className="objects">
          {m.objects.map((o) => (
            <li key={`${o.kind}:${o.table ?? ''}.${o.name}`}>
              <span className={o.present ? 'dot ok' : 'dot bad'} aria-hidden="true" />
              <span className="muted kind">{kindLabel[o.kind]}</span>
              <span className="mono">{o.table ? `${o.table}.${o.name}` : o.name}</span>
              {!o.present && <span className="bad-text">không có trong DB</span>}
            </li>
          ))}
          {m.objects.length === 0 && <li className="muted">File này không tạo table/column/index/constraint nào để kiểm.</li>}
        </ul>
      )}
    </li>
  );
}

export default function Database() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const load = () =>
    fetch('/api/db')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: Overview) => { setData(d); setError(null); setLoadedAt(new Date()); })
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  if (!data) return <section className="card">{error ? <p className="bad-text">Không đọc được /api/db: {error}</p> : <p className="muted">Đang đọc Postgres…</p>}</section>;

  const { release, postgres, tables, migrations, migrationsFound } = data;
  const applied = migrations.filter((m) => m.status === 'applied').length;
  const totalRows = tables.reduce((s, t) => s + t.rows, 0);

  return (
    <>
      <section className="stats">
        <div className="stat">
          <span className="label">Release</span>
          <span className="value mono">{release.gitSha ? release.gitSha.slice(0, 7) : 'local'}</span>
          <span className="sub">chạy từ {time(release.startedAt)}{release.fork ? ' · fork' : ''}</span>
        </div>
        <div className="stat">
          <span className="label">Postgres</span>
          <span className="value">{postgres.version.split(' ')[0]}</span>
          <span className="sub mono">{postgres.database} · {postgres.role}</span>
        </div>
        <div className="stat">
          <span className="label">Dung lượng DB</span>
          <span className="value">{bytes(postgres.size)}</span>
          <span className="sub">{num(totalRows)} dòng · {tables.length} table</span>
        </div>
        <div className="stat">
          <span className="label">Migration</span>
          <span className="value">{applied}/{migrations.length}</span>
          <span className="sub">{!migrationsFound ? 'không thấy thư mục migrations/' : applied === migrations.length ? 'khớp với code' : 'DB lệch code'}</span>
        </div>
      </section>

      <section className="card">
        <header>
          <h2>Migration</h2>
          <p className="muted">
            File trong <span className="mono">migrations/</span> của release này. Embra áp chúng qua migration gate trước khi chuyển traffic;
            trang này kiểm lại trong Postgres rằng mọi object mỗi file tạo ra đều có thật.
          </p>
        </header>
        {migrationsFound
          ? <ul className="migs">{migrations.map((m) => <MigrationRow key={m.name} m={m} />)}</ul>
          : <p className="bad-text">Image của release này không có thư mục <span className="mono">migrations/</span>, nên không kiểm được.</p>}
      </section>

      <section className="card">
        <header>
          <h2>Table</h2>
          <p className="muted">Schema <span className="mono">public</span>, đếm dòng chính xác.</p>
        </header>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Table</th><th className="num cols">Cột</th><th className="num">Dòng</th><th className="num">Dung lượng</th></tr></thead>
            <tbody>
              {tables.map((t) => (
                <tr key={t.name}>
                  <td className="mono">{t.name}</td>
                  <td className="num cols">{t.columns}</td>
                  <td className="num">{num(t.rows)}</td>
                  <td className="num muted">{bytes(t.size)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="foot muted">
        {error ? <span className="bad-text">Lần đọc gần nhất lỗi: {error} · </span> : null}
        Tự làm mới mỗi {REFRESH_MS / 1000} giây{loadedAt ? ` · đọc lúc ${loadedAt.toLocaleTimeString('vi-VN')}` : ''} · Node {release.node}
      </p>
    </>
  );
}
