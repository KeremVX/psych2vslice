import type { ModSettings } from '../types/project';
import type { PolymodMeta } from '../types/vslice';

/** `_polymod_meta.json`. V-Slice rejects mods whose `api_version` is older than 0.6.3. */
export function buildPolymodMeta(mod: ModSettings): PolymodMeta {
  return {
    title: mod.title,
    description: mod.description,
    contributors: mod.author.trim() ? [{ name: mod.author.trim() }] : [],
    api_version: mod.apiVersion,
    mod_version: mod.modVersion,
    license: mod.license,
  };
}
