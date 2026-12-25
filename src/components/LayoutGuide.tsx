const TREE = `my-mod/
  _polymod_meta.json
  data/
    levels/my-mod.json
    songs/<song>/<song>-metadata.json
    songs/<song>/<song>-chart.json
    characters/<character>.json
    stages/<stage>.json
  songs/<song>/Inst.ogg
  songs/<song>/Voices-<character>.ogg
  images/icons/icon-<character>.png
  images/freeplay/icons/<character>pixel.png
  scripts/my-mod/<Script>.hxc`;

const MAPPING: [string, string][] = [
  ['Charts', 'One chart (v2.0.0) and one metadata file (v2.2.2) per song, with every difficulty, BPM change and event.'],
  ['Freeplay', 'A level file that lists your songs, plus ratings, album and preview range for each capsule.'],
  ['Characters and stages', 'Animation offsets, health icons and stage positions, converted to V-Slice JSON.'],
  ['Lua scripts', 'Rule-based HScript (.hxc) with a "// TODO:" wherever a person still has to finish the job.'],
];

/** Shown next to the drop zone: what ends up in the zip. */
export function LayoutGuide() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">What the zip contains</h2>
        </div>
        <pre className="overflow-x-auto p-4 font-mono text-xs leading-5 text-fg-muted">{TREE}</pre>
        <p className="border-t border-line px-4 py-3 text-xs text-fg-subtle">
          Extract it into the game&apos;s <code className="font-mono">mods/</code> folder.
        </p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">What gets converted</h2>
        </div>
        <dl className="divide-y divide-line-muted">
          {MAPPING.map(([term, text]) => (
            <div key={term} className="px-4 py-3">
              <dt className="text-[13px] font-medium text-fg">{term}</dt>
              <dd className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
