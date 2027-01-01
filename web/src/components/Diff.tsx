export default function Diff({ diff }: { diff: string }) {
  const lines = diff.trimEnd().split('\n').slice(2);
  return (
    <div className="overflow-x-auto rounded-lg border border-line font-mono text-[12.5px] leading-5" tabIndex={0} role="region" aria-label="Code changes">
      <table className="w-full border-collapse"><tbody>
        {lines.map((l, i) => {
          const kind = l[0] === '+' ? 'bg-good-wash' : l[0] === '-' ? 'bg-bad-wash' : l[0] === '@' ? 'bg-wash text-soft' : '';
          return <tr key={i} className={kind}><td className="w-6 select-none pl-3 text-soft">{'+-'.includes(l[0]) ? l[0] : ''}</td><td className="whitespace-pre pr-4">{l[0] === '@' ? l : l.slice(1) || ' '}</td></tr>;
        })}
      </tbody></table>
    </div>
  );
}
