/**
 * HScript compatibility shims emitted into converted scripts.
 *
 * Psych Lua API calls keep their names in the converted code; the matching V-Slice
 * implementation lives here. Only the shims a script really uses are written out, so
 * small scripts stay small. Every shim is plain HScript (no type annotations on
 * locals) to keep Polymod's script parser happy.
 */

export type ScriptKind = 'module' | 'song' | 'stage';

export interface Shim {
  code: string | ((kind: ScriptKind) => string);
  needs?: string[];
  imports?: string[];
}

const IMPORTS = {
  playState: 'funkin.play.PlayState',
  sprite: 'funkin.graphics.FunkinSprite',
  character: 'funkin.play.character.BaseCharacter',
  tween: 'flixel.tweens.FlxTween',
  ease: 'flixel.tweens.FlxEase',
  timer: 'flixel.util.FlxTimer',
  color: 'flixel.util.FlxColor',
  conductor: 'funkin.Conductor',
};
export { IMPORTS as SHIM_IMPORTS };

export const SHIMS: Record<string, Shim> = {
  $asset: {
    code: `/** Psych images live under images/<mod-id>/ after conversion. */
function _asset(key:String):String {
  return MOD_ID + '/' + key;
}`,
  },
  $objects: {
    code: `var _p2vObjects:Map<String, Dynamic> = new Map<String, Dynamic>();`,
  },
  $stage: {
    code: (kind) =>
      kind === 'stage'
        ? `function _stage() {
  return this;
}`
        : `function _stage() {
  return PlayState.instance.currentStage;
}`,
    imports: [IMPORTS.playState],
  },
  $getObj: {
    needs: ['$objects', '$stage'],
    imports: [IMPORTS.playState],
    code: `/** Resolves Psych object names ('boyfriend', 'camHUD', or a sprite tag) to V-Slice objects. */
function getObj(name:String):Dynamic {
  var game = PlayState.instance;
  switch (name) {
    case 'boyfriend', 'bf': return _stage().getBoyfriend();
    case 'dad', 'opponent': return _stage().getDad();
    case 'gf', 'girlfriend': return _stage().getGirlfriend();
    case 'camGame': return game.camGame;
    case 'camHUD': return game.camHUD;
    case 'camOther': return game.camCutscene;
    case 'game': return game;
    case 'iconP1': return game.iconP1;
    case 'iconP2': return game.iconP2;
    case 'healthBar': return game.healthBar;
    default: return _p2vObjects.get(name);
  }
}`,
  },
  $cam: {
    needs: ['$getObj'],
    code: `function _cam(name:String):Dynamic {
  var n = (name == null) ? 'game' : name.toLowerCase();
  if (n.indexOf('hud') >= 0) return getObj('camHUD');
  if (n.indexOf('other') >= 0) return getObj('camOther');
  return getObj('camGame');
}`,
  },
  getProperty: {
    needs: ['$getObj'],
    code: `function getProperty(path:String):Dynamic {
  var parts = path.split('.');
  var target:Dynamic = (parts.length > 1) ? getObj(parts[0]) : PlayState.instance;
  if (target == null) target = PlayState.instance;
  var i = (parts.length > 1) ? 1 : 0;
  while (i < parts.length - 1) {
    target = Reflect.getProperty(target, parts[i]);
    i++;
  }
  var last = parts[parts.length - 1];
  return Reflect.getProperty(target, (last == 'defaultCamZoom') ? 'defaultCameraZoom' : last);
}`,
  },
  setProperty: {
    needs: ['$getObj'],
    code: `function setProperty(path:String, value:Dynamic):Void {
  var parts = path.split('.');
  var target:Dynamic = (parts.length > 1) ? getObj(parts[0]) : PlayState.instance;
  if (target == null) target = PlayState.instance;
  var i = (parts.length > 1) ? 1 : 0;
  while (i < parts.length - 1) {
    target = Reflect.getProperty(target, parts[i]);
    i++;
  }
  var last = parts[parts.length - 1];
  Reflect.setProperty(target, (last == 'defaultCamZoom') ? 'defaultCameraZoom' : last, value);
}`,
  },
  makeLuaSprite: {
    needs: ['$objects', '$asset'],
    imports: [IMPORTS.sprite],
    code: `function makeLuaSprite(tag:String, image:String, x:Float = 0, y:Float = 0):Void {
  var spr = (image == null || image == '') ? new FunkinSprite(x, y) : FunkinSprite.create(x, y, _asset(image));
  _p2vObjects.set(tag, spr);
}`,
  },
  makeAnimatedLuaSprite: {
    needs: ['$objects', '$asset'],
    imports: [IMPORTS.sprite],
    code: `function makeAnimatedLuaSprite(tag:String, image:String, x:Float = 0, y:Float = 0):Void {
  _p2vObjects.set(tag, FunkinSprite.createSparrow(x, y, _asset(image)));
}`,
  },
  makeGraphic: {
    needs: ['$getObj'],
    imports: [IMPORTS.color],
    code: `function makeGraphic(tag:String, width:Int, height:Int, color:String = 'FFFFFF'):Void {
  var o = getObj(tag);
  if (o != null) o.makeGraphic(width, height, FlxColor.fromString('#' + color));
}`,
  },
  addAnimationByPrefix: {
    needs: ['$getObj'],
    code: `function addAnimationByPrefix(tag:String, name:String, prefix:String, fps:Int = 24, loop:Bool = true):Void {
  var o = getObj(tag);
  if (o != null) o.animation.addByPrefix(name, prefix, fps, loop);
}`,
  },
  addAnimationByIndices: {
    needs: ['$getObj'],
    code: `function addAnimationByIndices(tag:String, name:String, prefix:String, indices:String, fps:Int = 24):Void {
  var o = getObj(tag);
  if (o == null) return;
  var frames = [];
  for (s in indices.split(',')) frames.push(Std.parseInt(s));
  o.animation.addByIndices(name, prefix, frames, '', fps, false);
}`,
  },
  objectPlayAnimation: {
    needs: ['$getObj'],
    code: `function objectPlayAnimation(tag:String, name:String, force:Bool = false):Void {
  var o = getObj(tag);
  if (o != null) o.animation.play(name, force);
}`,
  },
  addLuaSprite: {
    needs: ['$getObj', '$stage'],
    code: `/** Psych draws characters over sprites unless \`front\` is true; V-Slice orders by zIndex (bf 300, dad 200, gf 100). */
function addLuaSprite(tag:String, front:Bool = false):Void {
  var o = _p2vObjects.get(tag);
  if (o == null) return;
  o.zIndex = front ? 400 : 50;
  _stage().add(o);
  _stage().refresh();
}`,
  },
  removeLuaSprite: {
    needs: ['$objects', '$stage'],
    code: `function removeLuaSprite(tag:String, destroy:Bool = true):Void {
  var o = _p2vObjects.get(tag);
  if (o == null) return;
  _stage().remove(o);
  if (destroy) o.destroy();
  _p2vObjects.remove(tag);
}`,
  },
  luaSpriteExists: {
    needs: ['$objects'],
    code: `function luaSpriteExists(tag:String):Bool {
  return _p2vObjects.exists(tag);
}`,
  },
  setObjectCamera: {
    needs: ['$getObj', '$cam'],
    code: `function setObjectCamera(tag:String, camera:String = 'camGame'):Void {
  var o = getObj(tag);
  if (o != null) o.cameras = [_cam(camera)];
}`,
  },
  scaleObject: {
    needs: ['$getObj'],
    code: `function scaleObject(tag:String, x:Float = 1, y:Float = 1, updateHitbox:Bool = true):Void {
  var o = getObj(tag);
  if (o == null) return;
  o.scale.set(x, y);
  if (updateHitbox) o.updateHitbox();
}`,
  },
  setScrollFactor: {
    needs: ['$getObj'],
    code: `function setScrollFactor(tag:String, x:Float = 1, y:Float = 1):Void {
  var o = getObj(tag);
  if (o != null) o.scrollFactor.set(x, y);
}`,
  },
  screenCenter: {
    needs: ['$getObj'],
    code: `function screenCenter(tag:String, pos:String = 'xy'):Void {
  var o = getObj(tag);
  if (o == null) return;
  if (pos.indexOf('x') >= 0) o.x = (FlxG.width - o.width) / 2;
  if (pos.indexOf('y') >= 0) o.y = (FlxG.height - o.height) / 2;
}`,
  },
  playAnim: {
    needs: ['$getObj'],
    imports: [IMPORTS.character],
    code: `function playAnim(tag:String, anim:String, force:Bool = false, reverse:Bool = false, frame:Int = 0):Void {
  var o = getObj(tag);
  if (o == null) return;
  if (Std.isOfType(o, BaseCharacter)) o.playAnimation(anim, force, true);
  else o.animation.play(anim, force, reverse, frame);
}`,
  },
  characterPlayAnim: {
    needs: ['$getObj'],
    code: `function characterPlayAnim(character:String, anim:String, forced:Bool = false):Void {
  var c = getObj(character);
  if (c != null) c.playAnimation(anim, forced, forced);
}`,
  },
  $ease: {
    imports: [IMPORTS.ease],
    code: `function _ease(name:String):Dynamic {
  var f = Reflect.field(FlxEase, (name == null || name == '') ? 'linear' : name);
  return (f != null) ? f : FlxEase.linear;
}`,
  },
  $tween: {
    needs: ['$getObj', '$ease'],
    imports: [IMPORTS.tween],
    code: `function _tween(tag:String, target:String, props:Dynamic, duration:Float, ease:String):Void {
  var o = getObj(target);
  if (o == null) return;
  FlxTween.tween(o, props, duration, {ease: _ease(ease), onComplete: function(twn:FlxTween):Void { psych_onTweenCompleted(tag); }});
}`,
  },
  doTweenX: { needs: ['$tween'], code: `function doTweenX(tag:String, vars:String, value:Float, duration:Float, ease:String = 'linear'):Void { _tween(tag, vars, {x: value}, duration, ease); }` },
  doTweenY: { needs: ['$tween'], code: `function doTweenY(tag:String, vars:String, value:Float, duration:Float, ease:String = 'linear'):Void { _tween(tag, vars, {y: value}, duration, ease); }` },
  doTweenAlpha: { needs: ['$tween'], code: `function doTweenAlpha(tag:String, vars:String, value:Float, duration:Float, ease:String = 'linear'):Void { _tween(tag, vars, {alpha: value}, duration, ease); }` },
  doTweenAngle: { needs: ['$tween'], code: `function doTweenAngle(tag:String, vars:String, value:Float, duration:Float, ease:String = 'linear'):Void { _tween(tag, vars, {angle: value}, duration, ease); }` },
  doTweenZoom: { needs: ['$tween'], code: `function doTweenZoom(tag:String, vars:String, value:Float, duration:Float, ease:String = 'linear'):Void { _tween(tag, vars, {zoom: value}, duration, ease); }` },
  runTimer: {
    imports: [IMPORTS.timer],
    code: `function runTimer(tag:String, time:Float = 1, loops:Int = 1):Void {
  new FlxTimer().start(time, function(tmr:FlxTimer):Void { psych_onTimerCompleted(tag, loops, tmr.loopsLeft); }, loops);
}`,
  },
  cameraFlash: {
    needs: ['$cam'],
    imports: [IMPORTS.color],
    code: `function cameraFlash(camera:String, color:String = 'FFFFFF', duration:Float = 1, forced:Bool = true):Void {
  _cam(camera).flash(FlxColor.fromString('#' + color), duration, null, forced);
}`,
  },
  cameraShake: {
    needs: ['$cam'],
    code: `function cameraShake(camera:String, intensity:Float = 0.01, duration:Float = 0.5):Void {
  _cam(camera).shake(intensity, duration);
}`,
    },
  playSound: {
    needs: ['$asset'],
    code: `function playSound(sound:String, volume:Float = 1, tag:String = null):Void {
  FlxG.sound.play(Paths.sound(_asset(sound)), volume);
}`,
  },
};

/** Psych API functions we know about but cannot translate; calls get a `// TODO:` comment. */
export const UNSUPPORTED_API = [
  'makeLuaText', 'setTextString', 'setTextSize', 'setTextColor', 'setTextFont', 'setTextBorder', 'addLuaText',
  'removeLuaText', 'startVideo', 'runHaxeCode', 'runHaxeFunction', 'addHaxeLibrary', 'initLuaShader',
  'setSpriteShader', 'removeSpriteShader', 'setShaderFloat', 'setShaderBool', 'setShaderInt',
  'setShaderSampler2D', 'setShaderFloatArray', 'loadSong', 'startDialogue', 'setHealthBarColors',
  'setBlendMode', 'cancelTimer', 'cancelTween', 'keyboardJustPressed', 'keyJustPressed', 'keyPressed',
  'mouseClicked', 'getMouseX', 'getMouseY', 'addScore', 'addMisses', 'addHits', 'setScore', 'triggerEvent',
  'callOnLuas', 'setOnLuas', 'precacheImage', 'precacheSound', 'precacheMusic', 'noteTweenX', 'noteTweenY',
  'noteTweenAlpha', 'noteTweenAngle', 'noteTweenDirection', 'cameraSetTarget', 'startCountdown', 'endSong',
  'restartSong', 'exitSong', 'characterDance', 'getCharacterX', 'getCharacterY', 'setCharacterX',
  'setCharacterY', 'changeCharacter', 'setObjectOrder', 'getObjectOrder', 'doTweenColor', 'getPropertyFromClass',
  'setPropertyFromClass', 'getPropertyFromGroup', 'setPropertyFromGroup', 'createInstance', 'addInstance',
  'makeFlxAnimateSprite', 'loadGraphic', 'loadFrames', 'luaSoundExists', 'soundFadeIn', 'soundFadeOut',
  'playMusic', 'getSoundTime', 'setSoundTime', 'close', 'addCharacterToList', 'setHealth', 'getHealth',
  'cameraFade', 'getMidpointX', 'getMidpointY', 'getGraphicMidpointX', 'getGraphicMidpointY', 'getScreenPositionX',
  'getScreenPositionY', 'setGraphicSize', 'updateHitbox', 'updateHitboxFromGroup', 'objectsOverlap', 'stopSound',
  'pauseSound', 'resumeSound', 'luaSpritePlayAnimation', 'luaSpriteMakeGraphic', 'luaSpriteAddAnimationByPrefix',
  'luaSpriteAddAnimationByIndices', 'setLuaSpriteScrollFactor', 'scaleLuaSprite', 'setPropertyLuaSprite',
  'getPropertyLuaSprite', 'setTimeBarColors', 'setRatingPercent', 'setRatingName', 'setRatingFC', 'getSongPosition',
  'getModSetting', 'getDataFromSave', 'setDataFromSave', 'initSaveData', 'flushSaveData', 'checkFileExists',
  'saveFile', 'deleteFile', 'getTextFromFile', 'directoryFileList', 'getRandomInt', 'getRandomFloat',
  'getRandomBool', 'stringStartsWith', 'stringEndsWith', 'stringSplit', 'stringTrim', 'getColorFromHex',
  'getTextString', 'getTextSize', 'getTextFont', 'getTextWidth', 'setTextAlignment', 'setTextWidth',
  'setTextHeight', 'setTextItalic', 'mousePressed', 'mouseReleased', 'anyGamepadJustPressed',
  'gamepadJustPressed', 'gamepadPressed', 'gamepadReleased', 'gamepadAnalogX', 'gamepadAnalogY', 'keyReleased',
  'keyboardPressed', 'keyboardReleased', 'luaTextExists', 'callOnScripts', 'callOnHScript', 'setOnScripts',
  'setOnHScript', 'callScript', 'getRunningScripts', 'isRunning', 'addLuaScript', 'addHScript',
  'removeLuaScript', 'removeHScript', 'getGlobalFromScript', 'setGlobalFromScript', 'loadMultipleFrames',
  'addAnimation',
];

/** Collects a shim and everything it needs, in dependency order. */
export function resolveShims(names: Iterable<string>): string[] {
  const ordered: string[] = [];
  const visit = (n: string) => {
    if (ordered.includes(n) || !SHIMS[n]) return;
    for (const dep of SHIMS[n].needs ?? []) visit(dep);
    ordered.push(n);
  };
  for (const n of names) visit(n);
  return ordered;
}
