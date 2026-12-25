import { memoryFile, type VFile } from '../src/io/vfs';

/** A real 1x1 PNG, so that anything that sniffs the header is happy. */
export const PNG_1X1 = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

export const fakeOgg = (n = 64): Uint8Array => new Uint8Array(n).fill(0x4f);

type Json = Record<string, unknown>;

export function section(notes: unknown[][], extra: Json = {}): Json {
  return {
    sectionNotes: notes,
    sectionBeats: 4,
    mustHitSection: true,
    gfSection: false,
    altAnim: false,
    bpm: 120,
    changeBPM: false,
    lengthInSteps: 16,
    typeOfSection: 0,
    ...extra,
  };
}

/** 120 BPM -> 150 BPM at 4000 ms; four sections. */
export function coolSongChart(extra: Json = {}, notes?: Json[]): Json {
  return {
    song: {
      song: 'Cool Song',
      notes: notes ?? [
        section([[0, 0, 0], [500, 1, 0], [1000, 4, 0], [1500, 6, 250, 'Hurt Note']], { mustHitSection: true }),
        section([[2000, 2, 0], [2500, 5, 0]], { mustHitSection: false, altAnim: true }),
        section([[4000, 0, 0]], { mustHitSection: true, bpm: 150, changeBPM: true }),
        section([[6000, 3, 0, 'Alt Animation']], { mustHitSection: false, bpm: 150 }),
      ],
      events: [
        [0, [['Camera Follow Pos', '100', '200']]],
        [3000, [['Play Animation', 'hey', 'bf'], ['Change Scroll Speed', '1.5', '2']]],
        [3500, [['Totally Custom Event', 'a', 'b']]],
      ],
      bpm: 120,
      needsVoices: true,
      speed: 2.2,
      player1: 'bf',
      player2: 'custom-dad',
      gfVersion: 'gf',
      stage: 'custom-stage',
      ...extra,
    },
  };
}

export const customDad: Json = {
  animations: [
    { anim: 'idle', name: 'Dad idle', fps: 24, loop: false, indices: [], offsets: [0, 0] },
    { anim: 'singLEFT', name: 'Dad left', fps: 24, loop: false, indices: [], offsets: [10, -5] },
    { anim: 'singDOWN', name: 'Dad down', fps: 24, loop: false, indices: [], offsets: [0, -20] },
    { anim: 'singUP', name: 'Dad up', fps: 24, loop: false, indices: [], offsets: [-4, 30] },
    { anim: 'singRIGHT', name: 'Dad right', fps: 24, loop: false, indices: [], offsets: [-10, 5] },
  ],
  vocals_file: '',
  no_antialiasing: false,
  image: 'characters/custom-dad',
  position: [10, 20],
  healthicon: 'custom-dad',
  flip_x: false,
  healthbar_colors: [175, 102, 206],
  camera_position: [5, -15],
  sing_duration: 4,
  scale: 1.5,
};

export const customDadXml = `<?xml version="1.0" encoding="utf-8"?>
<TextureAtlas imagePath="custom-dad.png">
  <SubTexture name="Dad idle0000" x="0" y="0" width="200" height="300" frameX="-10" frameY="-5" frameWidth="220" frameHeight="320"/>
  <SubTexture name="Dad left0000" x="200" y="0" width="200" height="300"/>
</TextureAtlas>
`;

export const customStage: Json = {
  directory: '',
  defaultZoom: 0.8,
  isPixelStage: false,
  boyfriend: [770, 100],
  girlfriend: [400, 130],
  opponent: [100, 100],
  hide_girlfriend: false,
  camera_boyfriend: [0, 0],
  camera_opponent: [0, 0],
  camera_girlfriend: [0, 0],
  camera_speed: 1,
};

export const coolSongLua = `
function onCreate()
  makeLuaSprite('bg', 'custom-stage/bg', -600, -300)
  setScrollFactor('bg', 0.9, 0.9)
  addLuaSprite('bg', false)
end

function onBeatHit()
  if curBeat % 4 == 0 then
    triggerEvent('Add Camera Zoom', '0.05', '0.03')
  end
end
`;

export interface ModOptions {
  /** Omit the instrumental to test the "missing Inst.ogg" error. */
  noInst?: boolean;
  /** Replace the normal chart text (for malformed JSON tests). */
  normalChartText?: string;
  withHard?: boolean;
  withScripts?: boolean;
  folder?: string;
}

/** A small but complete Psych mod laid out like a real one, as in-memory files. */
export function buildPsychMod(opts: ModOptions = {}): VFile[] {
  const { folder = 'TestMod', withHard = true, withScripts = true } = opts;
  const files: VFile[] = [];
  const add = (path: string, content: string | Uint8Array) => files.push(memoryFile(`${folder}/${path}`, content));
  const json = (path: string, value: unknown) => add(path, JSON.stringify(value));

  json('pack.json', { name: 'Test Mod', description: 'A mod used by the unit tests.', restart: false, runsGlobally: false, color: [255, 0, 0] });
  add('pack.png', PNG_1X1);

  add('data/cool-song/cool-song.json', opts.normalChartText ?? JSON.stringify(coolSongChart()));
  if (withHard) {
    json(
      'data/cool-song/cool-song-hard.json',
      coolSongChart({ speed: 2.8 }, [
        section([[0, 0, 0], [250, 1, 0], [500, 2, 0], [750, 3, 0]], { mustHitSection: true }),
        section([[2000, 6, 0]], { mustHitSection: false }),
      ]),
    );
  }
  json('data/cool-song/events.json', {
    song: { events: [[1000, [['Hey!', 'BF', '0.6']]]] },
  });
  if (!opts.noInst) add('songs/cool-song/Inst.ogg', fakeOgg(100));
  add('songs/cool-song/Voices.ogg', fakeOgg(80));

  json('characters/custom-dad.json', customDad);
  add('images/characters/custom-dad.png', PNG_1X1);
  add('images/characters/custom-dad.xml', customDadXml);
  add('images/icons/icon-custom-dad.png', PNG_1X1);

  json('stages/custom-stage.json', customStage);
  add('images/custom-stage/bg.png', PNG_1X1);

  json('weeks/custom-week.json', {
    songs: [['cool-song', 'custom-dad', [175, 102, 206]]],
    weekCharacters: ['custom-dad', 'bf', 'gf'],
    weekBackground: 'stage',
    storyName: 'Tutorial Week',
    weekName: 'Custom Week',
    startUnlocked: true,
    hideStoryMode: false,
    hideFreeplay: false,
    difficulties: '',
  });
  add('images/storymenu/custom-week.png', PNG_1X1);

  if (withScripts) {
    add('data/cool-song/script.lua', coolSongLua);
    add('stages/custom-stage.lua', "function onCreate()\n  makeLuaSprite('fg', 'custom-stage/bg', 0, 0)\n  addLuaSprite('fg', true)\nend\n");
    add('scripts/global-helper.lua', 'function onUpdate(elapsed)\n  setProperty(\'camHUD.alpha\', 1)\nend\n');
  }
  add('sounds/hit.ogg', fakeOgg(10));
  add('music/menu.ogg', fakeOgg(10));
  add('shaders/foo.frag', 'void main() {}');
  add('videos/intro.mp4', fakeOgg(10));
  add('.DS_Store', 'junk');
  return files;
}
