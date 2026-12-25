import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { memoryFile } from '../src/io/vfs';
import { buildPsychMod, coolSongChart, customDad, customDadXml, customStage, PNG_1X1 } from './fixtures';
import { convert, diagnostics, jsonOf, outPaths, singleSongMod, withFile } from './helpers';

describe('character conversion', () => {
  it('converts a Psych character to the V-Slice character format', async () => {
    const { result } = await convert(buildPsychMod());
    const dad = jsonOf(result, 'data/characters/custom-dad.json');
    assert.equal(dad.version, '1.0.0');
    assert.equal(dad.name, 'Custom Dad');
    assert.equal(dad.renderType, 'sparrow');
    assert.equal(dad.assetPath, 'test-mod/characters/custom-dad');
    assert.equal(dad.scale, 1.5);
    assert.equal(dad.singTime, 4); // round(4 * 1.1)
    assert.deepEqual(dad.offsets, [10, 20]); // Psych "position"
    assert.deepEqual(dad.cameraOffsets, [5, -15]);
    assert.deepEqual(dad.healthIcon, { id: 'custom-dad', isPixel: false });
    assert.equal(dad.flipX, false);
    assert.deepEqual(
      dad.animations.map((a: { name: string; prefix: string }) => [a.name, a.prefix]),
      [['idle', 'Dad idle'], ['singLEFT', 'Dad left'], ['singDOWN', 'Dad down'], ['singUP', 'Dad up'], ['singRIGHT', 'Dad right']],
    );
    assert.deepEqual(dad.animations[1].offsets, [10, -5]);
  });

  it('copies the spritesheet below shared/images/<mod>/ and the health icon to images/icons/', async () => {
    const { result } = await convert(buildPsychMod());
    const paths = outPaths(result);
    for (const p of ['shared/images/test-mod/characters/custom-dad.png', 'shared/images/test-mod/characters/custom-dad.xml', 'images/icons/icon-custom-dad.png']) {
      assert.ok(paths.includes(p), `missing ${p}`);
    }
  });

  it('flips the sheet for the player role: a character used on both sides gets a -player twin', async () => {
    const chart = coolSongChart({ player1: 'custom-dad', player2: 'custom-dad' });
    const { result } = await convert(singleSongMod(chart, 'Mod').concat([
      memoryFile('Mod/characters/custom-dad.json', JSON.stringify(customDad)),
      memoryFile('Mod/images/characters/custom-dad.png', PNG_1X1),
      memoryFile('Mod/images/characters/custom-dad.xml', customDadXml),
    ]));
    const opponent = jsonOf(result, 'data/characters/custom-dad.json');
    const player = jsonOf(result, 'data/characters/custom-dad-player.json');
    assert.equal(opponent.flipX, false);
    assert.equal(player.flipX, true);
    assert.deepEqual(opponent.cameraOffsets, [5, -15]);
    assert.deepEqual(player.cameraOffsets, [-5, -15]);
    assert.equal(player.assetPath, opponent.assetPath, 'both variants share one spritesheet');
    const meta = jsonOf(result, 'data/songs/cool-song/cool-song-metadata.json');
    assert.equal(meta.playData.characters.player, 'custom-dad-player');
    assert.equal(meta.playData.characters.opponent, 'custom-dad');
    assert.equal(outPaths(result).filter((p) => p.endsWith('custom-dad.png') && p.startsWith('shared/')).length, 1);
  });

  it('flips a character that is only ever the player', async () => {
    const chart = coolSongChart({ player1: 'custom-dad', player2: 'dad' });
    const { result } = await convert(singleSongMod(chart, 'Mod').concat([
      memoryFile('Mod/characters/custom-dad.json', JSON.stringify(customDad)),
      memoryFile('Mod/images/characters/custom-dad.png', PNG_1X1),
      memoryFile('Mod/images/characters/custom-dad.xml', customDadXml),
    ]));
    const player = jsonOf(result, 'data/characters/custom-dad.json');
    assert.equal(player.flipX, true);
    assert.deepEqual(player.cameraOffsets, [-5, -15]);
    assert.ok(!outPaths(result).includes('data/characters/custom-dad-player.json'));
  });

  it('honours a per-character flipX override from the UI', async () => {
    const { result } = await convert(buildPsychMod(), (s) => {
      s.characters['custom-dad'] = { flipX: true };
    });
    assert.equal(jsonOf(result, 'data/characters/custom-dad.json').flipX, true);
  });

  it('never overrides base-game ids: colliding characters and songs get the mod id as prefix', async () => {
    const chart = coolSongChart({ song: 'Bopeebo', player1: 'bf', stage: 'stage' });
    const files = [
      memoryFile('M/data/bopeebo/bopeebo.json', JSON.stringify(chart)),
      memoryFile('M/songs/bopeebo/Inst.ogg', new Uint8Array(8)),
      memoryFile('M/characters/bf.json', JSON.stringify({ ...customDad, image: 'characters/bf', healthicon: 'bf' })),
      memoryFile('M/images/characters/bf.png', PNG_1X1),
      memoryFile('M/images/characters/bf.xml', customDadXml),
      memoryFile('M/images/icons/icon-bf.png', PNG_1X1),
    ];
    const { result } = await convert(files);
    const paths = outPaths(result);
    assert.ok(paths.includes('data/songs/m-bopeebo/m-bopeebo-chart.json'));
    assert.ok(paths.includes('data/characters/m-bf.json'));
    assert.ok(!paths.some((p) => p === 'data/characters/bf.json' || p.startsWith('data/songs/bopeebo/')));
    assert.ok(paths.includes('images/icons/icon-m-bf.png'));
    assert.equal(jsonOf(result, 'data/characters/m-bf.json').healthIcon.id, 'm-bf');
    assert.equal(jsonOf(result, 'data/songs/m-bopeebo/m-bopeebo-metadata.json').playData.characters.player, 'm-bf');
    assert.ok(diagnostics(result, 'info', 'character').some((d) => /renamed to "m-bf"/.test(d.message)));
  });

  it('warns when a song uses a custom character that is not in the upload', async () => {
    const { result } = await convert(singleSongMod(coolSongChart()));
    assert.ok(diagnostics(result, 'warning', 'character').some((d) => /custom-dad/.test(d.message)));
  });

  it('adds a Freeplay icon producer for opponents (generated in the browser)', async () => {
    const { result } = await convert(buildPsychMod());
    const icon = result.files.find((f) => f.path === 'images/freeplay/icons/custom-dadpixel.png');
    assert.ok(icon && icon.type === 'binary' && typeof icon.source === 'function');
    const off = await convert(buildPsychMod(), (s) => {
      s.mod.generateFreeplayIcons = false;
    });
    assert.ok(!outPaths(off.result).some((p) => p.startsWith('images/freeplay/')));
  });
});

describe('stage conversion', () => {
  it('converts character slots from top-left to feet positions', async () => {
    const { result } = await convert(buildPsychMod());
    const stage = jsonOf(result, 'data/stages/custom-stage.json');
    assert.equal(stage.version, '1.0.1');
    assert.equal(stage.cameraZoom, 0.8);
    // bf and gf are base-game characters: Psych's default stage numbers must land on V-Slice's mainStage.
    assert.deepEqual(stage.characters.bf.position, [989.5, 885]);
    assert.deepEqual(stage.characters.gf.position, [751.5, 787]);
    // The opponent is measured from its spritesheet: [100,100] + (220 * 1.5 / 2, 320 * 1.5)
    assert.deepEqual(stage.characters.dad.position, [265, 580]);
    assert.deepEqual([stage.characters.gf.zIndex, stage.characters.dad.zIndex, stage.characters.bf.zIndex], [100, 200, 300]);
    assert.equal(diagnostics(result, 'warning', 'stage').length, 0);
  });

  it('adds Psych camera offsets to V-Slice base offsets', async () => {
    const custom = { ...customStage, camera_boyfriend: [10, -20], camera_opponent: [-5, 5], camera_girlfriend: [1, 2] };
    const { result } = await convert(withFile(buildPsychMod(), 'TestMod/stages/custom-stage.json', JSON.stringify(custom)));
    const { characters } = jsonOf(result, 'data/stages/custom-stage.json');
    assert.deepEqual(characters.bf.cameraOffsets, [-90, -120]);
    assert.deepEqual(characters.dad.cameraOffsets, [145, -95]);
    assert.deepEqual(characters.gf.cameraOffsets, [1, 2]);
  });

  it('converts stage objects to props with array scale / scroll and copies their images', async () => {
    const custom = {
      ...customStage,
      objects: [
        { image: 'custom-stage/bg', position: [-600, -300], scale: [1.2, 1.2], scroll: [0.9, 0.9], alpha: 0.5 },
        { image: 'custom-stage/bg', x: 10, y: 20, scale: 2, antialiasing: false },
        { image: '' },
      ],
    };
    const { result } = await convert(withFile(buildPsychMod(), 'TestMod/stages/custom-stage.json', JSON.stringify(custom)));
    const stage = jsonOf(result, 'data/stages/custom-stage.json');
    assert.equal(stage.props.length, 2);
    assert.deepEqual(stage.props[0], {
      name: 'prop0',
      assetPath: 'test-mod/stages/custom-stage/custom-stage/bg',
      zIndex: 10,
      position: [-600, -300],
      scale: [1.2, 1.2],
      scroll: [0.9, 0.9],
      alpha: 0.5,
    });
    assert.deepEqual(stage.props[1].position, [10, 20]);
    assert.deepEqual(stage.props[1].scale, [2, 2]);
    assert.equal(stage.props[1].isPixel, true);
    assert.ok(outPaths(result).includes('shared/images/test-mod/stages/custom-stage/custom-stage/bg.png'));
  });

  it('warns when a prop image is missing from the upload', async () => {
    const custom = { ...customStage, objects: [{ image: 'does/not-exist', position: [0, 0] }] };
    const { result } = await convert(withFile(buildPsychMod(), 'TestMod/stages/custom-stage.json', JSON.stringify(custom)));
    assert.ok(diagnostics(result, 'warning', 'stage').some((d) => /images\/does\/not-exist\.png/.test(d.message)));
  });

  it('maps stock Psych stages to their V-Slice equivalents without creating a stage file', async () => {
    const { result } = await convert(singleSongMod(coolSongChart({ stage: 'spooky', player2: 'dad' })));
    const meta = jsonOf(result, 'data/songs/cool-song/cool-song-metadata.json');
    assert.equal(meta.playData.stage, 'spookyMansion');
    assert.ok(!outPaths(result).some((p) => p.startsWith('data/stages/')));
  });

  it('turns isPixelStage into the pixel note style', async () => {
    const { result } = await convert(withFile(buildPsychMod(), 'TestMod/stages/custom-stage.json', JSON.stringify({ ...customStage, isPixelStage: true })));
    assert.equal(jsonOf(result, 'data/songs/cool-song/cool-song-metadata.json').playData.noteStyle, 'pixel');
  });

  it('hides the girlfriend when the stage says so', async () => {
    const { result } = await convert(withFile(buildPsychMod(), 'TestMod/stages/custom-stage.json', JSON.stringify({ ...customStage, hide_girlfriend: true })));
    assert.equal(jsonOf(result, 'data/songs/cool-song/cool-song-metadata.json').playData.characters.girlfriend, '');
  });
});
