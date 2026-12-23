/**
 * "Your pet sings": the third film in Save or send. Picks a picture on the card, marks the mouth, chooses a voice (made by
 * the computer, or the pet's own, found in a sound file or a recording) and makes the film. The card is not changed; the
 * choices are kept in the project. Nothing leaves the computer, and the microphone is asked for only by its button.
 */
import { useEffect, useRef, useState } from 'react';
import { getAssetBitmap, getAssetBlob, getMaskData, putAsset } from '../../assets/assetStore';
import { soundSupport, type SoundSupport } from '../../film/support';
import '../../film/ui/sendFilm.css';
import type { AssetMeta } from '../../model/types';
import { SR } from '../../sound/dsp';
import { effectiveDefault } from '../../state/pieceDefaults';
import { useStore } from '../../state/store';
import { Button, ChoiceChips, Slider, TextInput, Toggle } from '../../ui/kit';
import { bestBarks, clip, findBarks } from '../barks';
import { decodeSound, wavBytes, wavSamples } from '../clips';
import { LOOK, suggestFace, type Face } from '../face';
import { letterings, sitters, type Sitter } from '../sitters';
import { defaultSettings, type PuppetSettings } from '../model';
import { timing, TUNES, type TuneId } from '../score';
import { FaceMarker } from './FaceMarker';
import { SoundCredits } from './SoundCredits';
import './puppet.css';

const safeName = (s: string): string => s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'card';

const STAND_IN = 'The recordings could not be read, so the computer’s voice sings instead.';

/** Where the eyes and mouth seem to be on this picture piece. */
async function guess(layer: Sitter): Promise<{ face: Face; found: boolean }> {
  const bmp = await getAssetBitmap(layer.assetId);
  const k = Math.min(1, LOOK / Math.max(layer.crop.w, layer.crop.h));
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(bmp.width * k));
  c.height = Math.max(8, Math.round(bmp.height * k));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, c.width, c.height);
  let keep: Uint8Array | undefined;
  if (layer.maskAssetId) {
    const m = await getMaskData(layer.maskAssetId);
    keep = new Uint8Array(c.width * c.height);
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) keep[y * c.width + x] = m.data[Math.min(m.height - 1, Math.floor((y * m.height) / c.height)) * m.width + Math.min(m.width - 1, Math.floor((x * m.width) / c.width))];
  }
  const fx = c.width / bmp.width, fy = c.height / bmp.height;
  const { x, y, w, h } = layer.crop;
  return suggestFace({ data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }, { x: x * fx, y: y * fy, w: w * fx, h: h * fy }, keep);
}

let player: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
function play(left: Float32Array, right: Float32Array = left): void {
  player ??= new AudioContext();
  void player.resume();
  playing?.stop();
  const buffer = player.createBuffer(2, Math.max(1, left.length), SR);
  buffer.getChannelData(0).set(left);
  buffer.getChannelData(1).set(right);
  playing = player.createBufferSource();
  playing.buffer = buffer;
  playing.connect(player.destination);
  playing.start();
}
const hush = (): void => {
  playing?.stop();
  playing = null;
};

interface Made {
  url: string;
  file: string;
  ext: string;
  size: number;
  seconds: number;
  sound: boolean;
  standIn: boolean;
}

export function PuppetFilm() {
  const project = useStore((s) => s.project);
  const update = useStore((s) => s.updateProject);
  const pictures = sitters(project);
  const saved = project.puppet && pictures.some((l) => l.id === project.puppet!.layerId) ? project.puppet : null;
  const [picked, setPicked] = useState<string | null>(null);
  // unless another was chosen: the picture that is picked out on the card, else the biggest
  const selected = useStore((s) => s.selection);
  const layer = pictures.find((l) => l.id === (picked ?? saved?.layerId)) ?? pictures.find((l) => l.id && selected.includes(l.id)) ?? pictures[0];
  const [guessed, setGuessed] = useState<{ id: string; face: Face; found: boolean } | null>(null);
  /** The picture whose file could not be read (missing from the store, or damaged). */
  const [unreadable, setUnreadable] = useState<string | null>(null);

  useEffect(() => {
    if (!layer || saved?.layerId === layer.id) return;
    let gone = false;
    guess(layer).then(
      (r) => !gone && setGuessed({ id: layer.id, ...r }),
      () => !gone && setUnreadable(layer.id),
    );
    return () => void (gone = true);
  }, [layer?.id, layer?.assetId, saved?.layerId]);

  const settings: PuppetSettings | null = !layer ? null : saved?.layerId === layer.id ? saved : guessed?.id === layer.id ? { ...(saved ? { ...saved, layerId: layer.id, face: guessed.face } : defaultSettings(layer.id, guessed.face)) } : null;
  // what a finished recording or sound file builds on: the settings as they are when it finishes, not when it began
  const latest = useRef(settings);
  latest.current = settings;

  const [sound, setSound] = useState(true);
  const [support, setSupport] = useState<SoundSupport | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [busyVoice, setBusyVoice] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const gone = useRef(false);
  /** One voice at a time: a microphone being asked for or recording, or a sound being listened to. Set before any await. */
  const voiceBusy = useRef(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let off = false;
    void soundSupport().then((s) => !off && setSupport(s));
    return () => void (off = true);
  }, []);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      job.current?.abort();
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
      hush();
    };
  }, []);
  // a changed card or choice makes the last film out of date
  useEffect(() => {
    job.current?.abort();
    setMade(null);
    setError(null);
  }, [project, sound, layer?.id]);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  if (!layer)
    return (
      <section className="film-send" aria-label="Your pet sings">
        <h3 className="pk-field-label">Your pet sings</h3>
        <p className="pk-dlg-hint">Put a photo or a drawing of your pet on the card first (File, then New card from my own photo, or drop a picture on the card). Then come back here.</p>
      </section>
    );

  const set = (patch: Partial<PuppetSettings>, label: string, coalesce?: string, asset?: AssetMeta): void => {
    const now = latest.current;
    if (!now) return;
    update(
      (d) => {
        d.puppet = { ...now, ...patch };
        if (asset) d.assets[asset.id] = asset;
      },
      { label, coalesce },
    );
  };

  const samples = async (): Promise<Float32Array> => {
    const blob = settings?.mine && getAssetBlob(settings.mine.assetId);
    return blob ? wavSamples(await blob.arrayBuffer()) : new Float32Array(0);
  };

  /** A sound file or a recording -> the barks in it. A recording that just stopped hands its claim on the voice over (`claimed`). */
  const listen = async (data: Blob, claimed = false): Promise<void> => {
    if (!claimed) {
      if (voiceBusy.current) return;
      voiceBusy.current = true;
    }
    setError(null);
    setHeard(null);
    setBusyVoice(true);
    try {
      let x: Float32Array;
      try {
        x = await decodeSound(await data.arrayBuffer());
      } catch (e) {
        throw e instanceof Error && e.message.startsWith('That recording') ? e : new Error('That file has no sound this browser can read. Try an MP3, WAV, M4A or a phone video.');
      }
      await new Promise((r) => setTimeout(r, 0));
      const barks = findBarks(x);
      if (gone.current) return;
      if (!barks.length) {
        setHeard('No single bark or meow stood out. Record closer to your pet, in a quiet room.');
        return;
      }
      const clips = barks.map((b) => clip(x, b));
      const all = new Float32Array(clips.reduce((n, c) => n + c.length, 0));
      let from = 0;
      const list = clips.map((c, i) => {
        all.set(c, from);
        from += c.length;
        return { from: from - c.length, len: c.length, hz: barks[i].hz };
      });
      const asset = await putAsset(new Blob([wavBytes(all).slice().buffer as ArrayBuffer], { type: 'audio/wav' }), 'audio', 'pet-barks.wav');
      set({ voice: 'mine', mine: { assetId: asset.id, clips: list, used: bestBarks(barks) } }, 'Use my own pet’s voice', undefined, asset);
      const bad = barks.filter((b) => b.clipped).length;
      setHeard(`Found ${barks.length} ${barks.length === 1 ? 'sound' : 'sounds'}. Listen, and keep ticked the ones that are your pet.${bad ? ' Some are distorted: hold the phone or microphone further away.' : ''}`);
    } catch (e) {
      if (!gone.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      voiceBusy.current = false;
      if (!gone.current) setBusyVoice(false);
    }
  };

  const record = async (): Promise<void> => {
    if (voiceBusy.current) return;
    voiceBusy.current = true;
    setAsking(true);
    setError(null);
    setHeard(null);
    hush();
    try {
      // the pet as it sounds: none of the clean-up meant for speech, which takes a bark for noise
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (gone.current) {
        voiceBusy.current = false;
        return stream.getTracks().forEach((t) => t.stop());
      }
      const rec = new MediaRecorder(stream);
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      const limit = setTimeout(() => rec.state === 'recording' && rec.stop(), 90_000);
      rec.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        recorder.current = null;
        if (gone.current) return void (voiceBusy.current = false);
        setRecording(false);
        void listen(new Blob(parts, { type: rec.mimeType }), true);
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      voiceBusy.current = false;
      if (!gone.current) setError('The microphone could not be used. Allow it in the browser when asked, or pick a sound file instead.');
    } finally {
      if (!gone.current) setAsking(false);
    }
  };

  const skill = effectiveDefault(project, 'skill');
  const falls = settings?.falls ?? skill < 1;
  const busy = progress !== null;
  const withSound = sound && support !== 'silent';

  const hearSong = async (): Promise<void> => {
    if (!settings) return;
    setError(null);
    try {
      const [{ soundTrack }, { singerOf }] = await Promise.all([import('../sound'), import('../film')]);
      const t = timing(settings.tune, falls);
      const who = await singerOf(settings);
      if (who.kind === 'computer' && who.standIn) setError(STAND_IN);
      const { track } = soundTrack(t, who);
      // (put together after the dialog was closed: nobody is left to press Stop)
      if (gone.current) return;
      const from = Math.round(((t.sing - 2) / 12) * SR);
      play(track[0].subarray(from), track[1].subarray(from));
    } catch (e) {
      if (!gone.current) setError(e instanceof Error ? e.message : String(e));
    }
  };

  const make = async (): Promise<void> => {
    if (!settings) return;
    const ctl = new AbortController();
    job.current = ctl;
    hush();
    setError(null);
    setMade(null);
    setProgress(0);
    try {
      const { makePuppetFilm } = await import('../film');
      const r = await makePuppetFilm({ project, settings, sound: withSound, signal: ctl.signal, onProgress: (p) => job.current === ctl && setProgress(p) });
      if (ctl.signal.aborted) return;
      // (for the look of it from outside: tests read what was measured)
      (window as unknown as { __puppetReport?: unknown }).__puppetReport = { ...r.report, ms: r.ms, frames: r.frames };
      const url = URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: r.mime }));
      setMade({ url, file: `${safeName(project.name)} - singing.${r.ext}`, ext: r.ext, size: r.bytes.length, seconds: r.seconds, sound: r.sound, standIn: r.standIn });
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (job.current === ctl) {
        job.current = null;
        setProgress(null);
      }
    }
  };

  const ownCard = letterings(project).length > 0;
  return (
    <section className="film-send" aria-label="Your pet sings">
      <h3 className="pk-field-label">Your pet sings</h3>
      <p className="pk-dlg-hint">Scissors cut the mouth out of your picture, a split pin holds it on, and it barks a song. Your card is not changed.</p>
      {pictures.length > 1 && (
        <>
          <div className="pk-field-label pk-np-label">Which picture sings?</div>
          <ChoiceChips<string> ariaLabel="Which picture sings?" value={layer.id} onChange={setPicked} columns={2} options={pictures.map((l) => ({ value: l.id, label: l.name }))} />
        </>
      )}
      <div className="pk-field-label pk-np-label">Where is the mouth?</div>
      <p className="pk-dlg-hint">
        {guessed?.id === layer.id && saved?.layerId !== layer.id
          ? guessed.found
            ? 'This is a guess: drag the red points to the two ends of the mouth and the bottom of the chin, the blue ones to the eyes.'
            : 'No face was found. Drag the red points to the two ends of the mouth and the bottom of the chin, the blue ones to the eyes.'
          : 'Red points: the two ends of the mouth and the bottom of the chin. Blue points: the eyes.'}
      </p>
      {settings ? (
        <FaceMarker layer={layer} face={settings.face} eyes={settings.eyes} onChange={(face) => set({ face }, 'Mark the mouth and eyes')} />
      ) : unreadable === layer.id ? (
        <p className="pk-dlg-error" role="alert">
          {pictures.length > 1 ? 'This picture could not be found. Choose another one.' : 'This picture could not be found. Put it on the card again.'}
        </p>
      ) : (
        <p className="pk-dlg-hint">Looking at the picture…</p>
      )}
      {settings && (
        <>
          <div className="pk-field-label pk-np-label">Voice</div>
          <ChoiceChips<PuppetSettings['voice']>
            ariaLabel="Voice"
            value={settings.voice}
            onChange={(voice) => (voice !== 'mine' || settings.mine ? set({ voice }, 'Choose the voice') : file.current?.click())}
            columns={2}
            options={[
              { value: 'dog', label: 'Dog', hint: 'Real barks' },
              { value: 'cat', label: 'Cat', hint: 'Real meows' },
              { value: 'mine', label: 'My own pet', hint: 'From a sound file or the microphone' },
              { value: 'computer', label: 'Other animal', hint: 'A voice made by the computer' },
            ]}
          />
          {(settings.voice === 'dog' || settings.voice === 'cat') && <p className="pk-dlg-hint">Recordings of real {settings.voice}s, moved to the tune.</p>}
          {settings.voice === 'computer' && <p className="pk-dlg-hint">This voice is made by the computer, not a recording.</p>}
          {settings.voice !== 'mine' && (
            <>
              <div className="pk-field-label pk-np-label">How big is your pet?</div>
              <ChoiceChips<PuppetSettings['size']>
                ariaLabel="How big is your pet?"
                value={settings.size}
                onChange={(size) => set({ size }, 'Size of the pet')}
                columns={3}
                options={[
                  { value: 'small', label: 'Small', hint: 'Sings high' },
                  { value: 'middle', label: 'In between' },
                  { value: 'big', label: 'Big', hint: 'Sings low' },
                ]}
              />
            </>
          )}
          <div className="film-row">
            <Button onClick={() => file.current?.click()} disabled={busy || busyVoice || recording || asking}>
              Use a sound file…
            </Button>
            {recording ? (
              <Button variant="primary" onClick={() => recorder.current?.stop()}>
                Stop recording
              </Button>
            ) : (
              <Button onClick={() => void record()} disabled={busy || busyVoice || asking}>
                Record my pet
              </Button>
            )}
          </div>
          <input
            ref={file}
            className="puppet-file"
            type="file"
            accept="audio/*,video/*"
            aria-label="A sound file of your pet"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void listen(f);
            }}
          />
          {recording && <p className="pk-dlg-hint" role="status">Recording. Let your pet bark, then press Stop. Nothing leaves this computer.</p>}
          {busyVoice && <p className="pk-dlg-hint" role="status">Looking for barks…</p>}
          {heard && <p className="pk-dlg-hint" role="status">{heard}</p>}
          {settings.voice === 'mine' && settings.mine && (
            <ul className="puppet-barks" aria-label="Sounds found">
              {settings.mine.clips.map((c, i) => (
                <li key={i}>
                  <Toggle
                    label={`Sound ${i + 1} (${(c.len / SR).toFixed(1)} s${c.hz ? '' : ', no clear note'})`}
                    checked={settings.mine!.used.includes(i)}
                    onChange={(on) => set({ mine: { ...settings.mine!, used: on ? [...settings.mine!.used, i].sort((a, b) => a - b) : settings.mine!.used.filter((j) => j !== i) } }, 'Choose the barks')}
                  />
                  <Button variant="plain" title={`Hear sound ${i + 1}`} onClick={() => void samples().then((x) => play(x.subarray(c.from, c.from + c.len)))}>
                    Hear {i + 1}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="pk-field-label pk-np-label">Song</div>
          <ChoiceChips<TuneId> ariaLabel="Song" value={settings.tune} onChange={(tune) => set({ tune }, 'Choose the song')} columns={1} options={(Object.keys(TUNES) as TuneId[]).map((v) => ({ value: v, label: TUNES[v].title }))} />
          <div className="film-row">
            <Button onClick={() => void hearSong()} disabled={busy}>
              Hear the song
            </Button>
            <Button variant="plain" onClick={hush}>
              Stop
            </Button>
          </div>
          <div className="pk-field-label pk-np-label">Words that jump</div>
          <TextInput ariaLabel="Words that jump" value={settings.words} onChange={(words) => set({ words: words.slice(0, 40) }, 'Change the words that jump', 'puppet-words')} placeholder={ownCard ? 'The lettering on your card' : TUNES[settings.tune].words} maxLength={40} />
          <Toggle label="The jaw falls off at the end" checked={falls} onChange={(on) => set({ falls: on }, 'Choose the ending')} />
          <Toggle label="Paper eyes" hint="Glued on, so that they can look" checked={settings.eyes} onChange={(eyes) => set({ eyes }, 'Paper eyes')} />
          {settings.eyes && <Slider label="Eye size" fx="size" value={settings.eyeSize} min={0.5} max={2} step={0.05} onChange={(eyeSize) => set({ eyeSize }, 'Eye size', 'puppet-eye-size')} format={(v) => `${Math.round(v * 100)}%`} ends={['Small', 'Big']} />}
          <Toggle label="Paper tongue" hint="For a mouth that is shut in the picture" checked={settings.tongue} onChange={(tongue) => set({ tongue }, 'Paper tongue')} />
          <Toggle label="Sound" hint="In the film only" checked={withSound} onChange={setSound} disabled={busy || support === 'silent'} />
          {support === 'silent' && <p className="pk-dlg-hint">This browser cannot put sound in a film that phones can play, so the film will be silent. An up to date Edge or Chrome on Windows or a Mac can.</p>}
          {support === 'webm' && withSound && <p className="pk-dlg-hint">This browser cannot make an MP4. The film with sound will be a WebM file, which many iPhones will not play.</p>}
          <SoundCredits />
        </>
      )}
      {busy ? (
        <div className="film-row">
          <progress max={1} value={progress} aria-label="Making the film" />
          <span role="status">{Math.round(progress * 100)}%</span>
          <Button variant="plain" onClick={() => job.current?.abort()}>
            Cancel the film
          </Button>
        </div>
      ) : (
        <div className="film-row">
          <Button variant="primary" onClick={() => void make()} disabled={!settings || recording || busyVoice}>
            {made ? 'Make it again' : 'Make the film'}
          </Button>
        </div>
      )}
      {made && (
        <div className="film-result">
          <video src={made.url} controls autoPlay loop muted playsInline aria-label="Preview of the film" />
          {made.standIn && <p className="pk-dlg-hint">{STAND_IN}</p>}
          {made.sound && <p className="pk-dlg-hint">The preview is muted. Press its speaker button to hear it.</p>}
          <p>
            <a href={made.url} download={made.file}>
              Save {made.file}
            </a>{' '}
            ({made.seconds.toFixed(0)} s, {(made.size / 1e6).toFixed(1)} MB)
          </p>
          {made.ext === 'webm' && <p className="pk-dlg-hint">This browser could not make an MP4. Some phones and message apps will not play a WebM file.</p>}
        </div>
      )}
      {error && <p className="pk-dlg-error">{error}</p>}
    </section>
  );
}
