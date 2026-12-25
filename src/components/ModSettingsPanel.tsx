import { useMemo } from 'react';
import { resolveFlipX, type CharacterRole } from '../converters/characterConverter';
import type { Analysis, ConversionResult, ModSettings } from '../types/project';
import { capitalize } from '../utils/format';
import { slugify } from '../utils/ids';
import { readReport } from '../utils/resultView';
import { apiVersionProblem, isVersion } from '../utils/version';
import { Panel, TextAreaField, TextField, Toggle } from './fields';

const LICENSES = ['MIT', 'Apache-2.0', 'GPL-3.0', 'CC BY 4.0', 'CC BY-NC 4.0', 'All Rights Reserved'];

interface ModSettingsPanelProps {
  analysis: Analysis;
  mod: ModSettings;
  characters: Record<string, { flipX?: boolean }>;
  result: ConversionResult | null;
  onPatch(patch: Partial<ModSettings>): void;
  onFlip(id: string, flipX: boolean | undefined): void;
}

type Facing = 'auto' | 'mirror' | 'plain';

export function ModSettingsPanel({ analysis, mod, characters, result, onPatch, onFlip }: ModSettingsPanelProps) {
  const report = useMemo(() => readReport(result), [result]);
  const slug = slugify(mod.modId, 'psych-mod');

  return (
    <Panel title="Mod settings" description="Written to _polymod_meta.json and the Freeplay level.">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Mod id"
          code
          value={mod.modId}
          onChange={(modId) => onPatch({ modId })}
          error={mod.modId.trim() === '' ? 'A mod id is required.' : null}
          hint={
            slug !== mod.modId ? (
              <>
                Saved as <span className="font-mono">{slug}</span>
              </>
            ) : (
              'Folder name inside mods/ and prefix for converted files.'
            )
          }
        />
        <TextField
          label="Title"
          value={mod.title}
          onChange={(title) => onPatch({ title })}
          error={mod.title.trim() === '' ? 'A title is required.' : null}
        />
        <TextAreaField label="Description" className="sm:col-span-2" value={mod.description} onChange={(description) => onPatch({ description })} />
        <TextField label="Author" value={mod.author} onChange={(author) => onPatch({ author })} hint="Listed as the mod's contributor." />
        <TextField label="License" list="license-options" value={mod.license} onChange={(license) => onPatch({ license })} />
        <TextField
          label="API version"
          code
          value={mod.apiVersion}
          onChange={(apiVersion) => onPatch({ apiVersion })}
          error={apiVersionProblem(mod.apiVersion)}
          hint="V-Slice 0.8.x reads 0.8.0."
        />
        <TextField
          label="Mod version"
          code
          value={mod.modVersion}
          onChange={(modVersion) => onPatch({ modVersion })}
          error={isVersion(mod.modVersion.trim()) ? null : 'Use three numbers, like 1.0.0.'}
        />
        <TextField
          label="Level name"
          className="sm:col-span-2"
          value={mod.levelName}
          onChange={(levelName) => onPatch({ levelName })}
          hint="Name of the generated level. It appears in the Story menu when that is switched on below."
        />
      </div>

      <datalist id="license-options">
        {LICENSES.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>

      <fieldset className="mt-5 grid min-w-0 gap-3 border-t border-line pt-4">
        <legend className="sr-only">Conversion options</legend>
        <Toggle
          checked={mod.showInStoryMenu}
          onChange={(showInStoryMenu) => onPatch({ showInStoryMenu })}
          label="Show the level in the Story menu"
          hint="Needs a week image from your mod. Off keeps the songs in Freeplay only."
        />
        {analysis.weeks.length > 0 ? (
          <Toggle
            checked={mod.preserveWeeks}
            onChange={(preserveWeeks) => onPatch({ preserveWeeks })}
            label="Keep Psych weeks as separate levels"
            hint="One level per week instead of one level for the whole mod."
          />
        ) : null}
        <Toggle
          checked={mod.generateFreeplayIcons}
          onChange={(generateFreeplayIcons) => onPatch({ generateFreeplayIcons })}
          label="Draw Freeplay capsule icons"
          hint="Built from the health icons in this tab. Turn it off if you make your own."
        />
        <Toggle
          checked={mod.includeUnusedImages}
          onChange={(includeUnusedImages) => onPatch({ includeUnusedImages })}
          label="Copy images that no JSON file refers to"
          hint="Converted Lua scripts often load sprites by name."
        />
        {analysis.scripts.length > 0 ? (
          <Toggle
            checked={mod.transpileLua}
            onChange={(transpileLua) => onPatch({ transpileLua })}
            label="Convert Lua scripts to HScript"
            hint="Gives you a starting point, not a finished script. Review every // TODO: before you ship."
          />
        ) : null}
      </fieldset>

      {analysis.characters.length > 0 ? (
        <details className="mt-5 border-t border-line pt-4">
          <summary className="cursor-pointer text-[13px] font-medium text-fg">Character facing ({analysis.characters.length})</summary>
          <p className="mt-2 text-xs text-fg-subtle">
            Psych Engine mirrors player sprites while the game runs. V-Slice reads the flag as written, so the converter applies that rule for you.
            Override it only when a character faces the wrong way in game.
          </p>
          <ul className="mt-3 space-y-2">
            {analysis.characters.map((c) => {
              const roles = [...new Set(report.characters.filter((r) => r.psych === c.id).map((r) => r.role))] as CharacterRole[];
              const override = characters[c.id]?.flipX;
              const value: Facing = override === undefined ? 'auto' : override ? 'mirror' : 'plain';
              const auto =
                roles.length === 1
                  ? resolveFlipX(c.data.flip_x === true, roles[0]!)
                    ? 'Automatic (mirrored)'
                    : 'Automatic (not mirrored)'
                  : 'Automatic';
              return (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs text-fg">{c.id}</p>
                    {roles.length > 0 ? <p className="text-xs text-fg-subtle">{roles.map(capitalize).join(' and ')}</p> : null}
                  </div>
                  <select
                    className="input w-52 pr-8"
                    aria-label={`Facing of ${c.id}`}
                    value={value}
                    onChange={(e) => {
                      const next = e.target.value as Facing;
                      onFlip(c.id, next === 'auto' ? undefined : next === 'mirror');
                    }}
                  >
                    <option value="auto">{auto}</option>
                    <option value="mirror">Mirrored</option>
                    <option value="plain">Not mirrored</option>
                  </select>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </Panel>
  );
}
