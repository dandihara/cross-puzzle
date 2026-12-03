import { useEffect, useState } from 'preact/hooks';
import { readCache, writeCache } from './api';
import { lobbyTransport } from './audioTransport';
import './audio.css';

type Preferences = { music: boolean; effects: boolean };
let preferences = readCache<Preferences>('hanpan:audio') ?? { music: false, effects: false };
let music: HTMLAudioElement | undefined;
let currentScene = '';
let unlocked = false;
let notice = '';
const effects = new Set<HTMLAudioElement>();
const listeners = new Set<() => void>();

function updateMusic() {
  if (!unlocked || !preferences.music || currentScene !== 'lobby' || document.hidden) {
    music?.pause(); return;
  }
  if (!music) {
    music = new Audio();
    music.src = music.canPlayType(lobbyTransport.mime) ? lobbyTransport.url : lobbyTransport.fallback;
    music.loop = true; music.volume = 0.14;
  }
  void music.play().catch(() => {
    preferences = { ...preferences, music: false };
    notice = '배경음을 재생하지 못했어요. 배경음 버튼을 다시 눌러 주세요.';
    notify();
  });
}

function notify() {
  writeCache('hanpan:audio', preferences);
  listeners.forEach(listener => listener());
}

/** Call after the authoritative server accepts a new move, never on hover or replay. */
export function playPlacement() {
  if (!unlocked || !preferences.effects || document.hidden || effects.size >= 3) return;
  const effect = new Audio('/audio/placement.wav');
  effect.volume = 0.32; effects.add(effect);
  const release = () => effects.delete(effect);
  effect.addEventListener('ended', release, { once: true });
  effect.addEventListener('error', release, { once: true });
  void effect.play().catch(release);
}

function stopEffects() {
  effects.forEach(effect => { effect.pause(); effect.currentTime = 0; }); effects.clear();
}

let arcadeSynth: AudioContext | undefined;
/** Short original synthesized effects; respects the existing effects preference. */
export function playArcadeEffect(event: string) {
  if (!unlocked || !preferences.effects || document.hidden) return;
  try {
    arcadeSynth ??= new AudioContext();
    const context = arcadeSynth;
    if (context.state === 'suspended') void context.resume();
    const voice = context.createOscillator(), gain = context.createGain();
    const now = context.currentTime, clear = event === 'clear' || event === 'honey' || event === 'boost';
    voice.type = 'triangle'; voice.frequency.setValueAtTime(clear ? 660 : 320, now);
    voice.frequency.exponentialRampToValueAtTime(clear ? 1100 : 120, now + 0.09);
    gain.gain.setValueAtTime(0.065, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    voice.connect(gain); gain.connect(context.destination); voice.start(now); voice.stop(now + 0.13);
    voice.onended = () => { voice.disconnect(); gain.disconnect(); };
  } catch { /* Optional audio never blocks gameplay. */ }
}

export function AudioControls({ scene }: { scene: 'lobby' | 'board' | 'crossword' }) {
  const [, render] = useState(0);
  useEffect(() => {
    currentScene = scene;
    const refresh = () => render(value => value + 1);
    const visibility = () => { if (document.hidden) stopEffects(); updateMusic(); };
    const gesture = () => { unlocked = true; updateMusic(); };
    listeners.add(refresh);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('pointerdown', gesture, { once: true });
    document.addEventListener('keydown', gesture, { once: true });
    updateMusic();
    return () => {
      currentScene = ''; music?.pause(); stopEffects(); listeners.delete(refresh);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('pointerdown', gesture);
      document.removeEventListener('keydown', gesture);
    };
  }, [scene]);
  function toggle(key: keyof Preferences) {
    unlocked = true;
    notice = '';
    preferences = { ...preferences, [key]: !preferences[key] };
    if (!preferences.effects) stopEffects();
    notify(); updateMusic();
  }
  return <div class="audio-controls" role="group" aria-label="소리 설정">
    {scene === 'lobby' && <button onClick={() => toggle('music')} aria-pressed={preferences.music}>♪ 배경음 {preferences.music ? '켜짐' : '꺼짐'}</button>}
    <button onClick={() => toggle('effects')} aria-pressed={preferences.effects}>효과음 {preferences.effects ? '켜짐' : '꺼짐'}</button>
    {notice && <span class="audio-notice" role="status">{notice}</span>}
  </div>;
}
