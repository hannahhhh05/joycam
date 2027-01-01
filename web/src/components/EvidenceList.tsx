import { Link } from 'react-router-dom';
import type { Evidence } from '../lib/types';
import { Source, clock } from './ui';

/** Each item opens the replay at the moment it was recorded. */
export default function EvidenceList({ items, studyId, limit = 6 }: { items: Evidence[]; studyId?: string; limit?: number }) {
  if (!items.length) return <p className="text-sm text-soft">None recorded.</p>;
  const row = (e: Evidence) => (
    <li key={e.eid} className="flex flex-wrap items-baseline gap-x-3 border-t border-line py-2 text-sm first:border-t-0">
      <span className="w-20"><Source kind={e.type} /></span>
      <span className="min-w-0 flex-1 basis-60">{e.text}</span>
      {studyId ? <Link className="font-mono text-xs text-soft underline decoration-line-strong underline-offset-4 hover:text-ink" to={`/app/${studyId}/sessions/${e.session_id}?t=${e.t}`}>{e.session_id.slice(-4)} at {clock(e.t)}</Link> : <span className="font-mono text-xs text-soft">{clock(e.t)}</span>}
    </li>
  );
  return <><ul>{items.slice(0, limit).map(row)}</ul>{items.length > limit && <details className="text-sm"><summary className="cursor-pointer py-1 text-soft hover:text-ink">{items.length - limit} more</summary><ul>{items.slice(limit).map(row)}</ul></details>}</>;
}
