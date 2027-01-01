import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import VariantReview from '../../components/VariantReview';
import { Button, Empty, Head, LinkButton, Note, statusTone, Tag } from '../../components/ui';
import { api } from '../../lib/api';
import type { PageProps } from './Overview';

export function Studio({ ws, reload }: PageProps) {
  const [query, setQuery] = useSearchParams();
  const [pr, setPr] = useState<{ url?: string; error?: string }>({});
  const list = [...ws.variants].reverse();
  const v = list.find((x) => x.id === query.get('v')) ?? list.find((x) => ['validated', 'generated'].includes(x.status)) ?? list.find((x) => x.status === 'approved') ?? list[0];
  if (!v) return <><Head title="Improvement studio" /><Empty title="No changes yet" action={<LinkButton to={`/app/${ws.study.id}/hypotheses`}>See hypotheses</LinkButton>}>The agent writes a change once a hypothesis has enough evidence. You can also ask for one from any hypothesis.</Empty></>;
  const h = ws.hypotheses.find((x) => x.id === v.hypothesis_id);
  const f = ws.findings.find((x) => x.id === h?.finding_id);
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([v.diff], { type: 'text/x-diff' })); a.download = `${v.strategy || v.id}.patch`; a.click(); };
  return (
    <><Head title="Improvement studio">Nothing reaches participants until you approve it.</Head>
      <div className="mb-8 flex gap-2 overflow-x-auto pb-1" role="list" aria-label="Versions">{list.map((x) => <button key={x.id} role="listitem" aria-current={x.id === v.id} onClick={() => { setQuery({ v: x.id }); setPr({}); }} className={`shrink-0 rounded-md border px-3 py-2 text-left text-sm ${x.id === v.id ? 'border-ink' : 'border-line hover:border-line-strong'}`}><span className="block font-medium">{x.title}</span><span className="flex items-center gap-2 text-soft">{ws.hypotheses.find((y) => y.id === x.hypothesis_id)?.code}, version {x.version} <Tag tone={statusTone(x.status)}>{x.status}</Tag></span></button>)}</div>
      <VariantReview key={v.id} variant={v} hypothesis={h} evidence={f?.evidence.filter((e) => h?.supporting.includes(e.eid)) ?? []} studyId={ws.study.id} onChange={async () => { await reload(); if (v.status !== 'generated') setQuery({}); }}
        extra={<><Button look="quiet" onClick={download}>Download patch</Button>{v.status === 'approved' && <><Button look="quiet" onClick={() => api<{ url: string }>('POST', `/variants/${v.id}/pull-request`).then(setPr, (e) => setPr({ error: e.message }))}>Open pull request</Button><LinkButton to={`/app/${ws.study.id}/experiments`}>Go to experiments</LinkButton></>}</>} />
      {pr.error && <Note>{pr.error} You can download the patch instead.</Note>}
      {pr.url && <Note>Pull request opened: <a className="underline" href={pr.url}>{pr.url}</a></Note>}
    </>
  );
}
