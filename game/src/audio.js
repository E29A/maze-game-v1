// Tiny synthesized sound effects and a soft music bed, WebAudio only.
// No audio files: every tone is an oscillator with an envelope.

export class LanternAudio {
  constructor() {
    this.context = null;
    this.enabled = true;
    this.musicTimer = null;
    this.chordStep = 0;
  }

  ensureStarted() {
    if (!this.context) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      this.context = new AudioCtor();
    }
    if (this.context.state === 'suspended') this.context.resume();
    if (this.enabled && !this.musicTimer) this.startMusicBed();
  }

  tone(frequency, seconds, type, volume, delaySeconds) {
    if (!this.context || !this.enabled) return;
    const start = this.context.currentTime + (delaySeconds || 0);
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type || 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume || 0.08, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.05);
  }

  playStep() { this.tone(190 + Math.random() * 40, 0.07, 'triangle', 0.018); }
  playGem() { this.tone(1175, 0.16, 'sine', 0.07); this.tone(1568, 0.22, 'sine', 0.06, 0.07); }
  playKey() { [784, 988, 1319].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.07, i * 0.09)); }
  playGate() { this.tone(196, 0.5, 'sawtooth', 0.035); this.tone(392, 0.5, 'triangle', 0.05, 0.12); }
  playCaught() { this.tone(311, 0.35, 'square', 0.045); this.tone(233, 0.45, 'square', 0.045, 0.16); }
  playDash() { this.tone(520, 0.14, 'sine', 0.04); this.tone(780, 0.16, 'sine', 0.03, 0.05); }
  playWin() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.08, i * 0.13)); }

  startMusicBed() {
    const chords = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]];
    const playChord = () => {
      if (!this.enabled) return;
      const chord = chords[this.chordStep % chords.length];
      this.chordStep++;
      chord.forEach((f) => this.tone(f, 2.6, 'sine', 0.016));
    };
    playChord();
    this.musicTimer = setInterval(playChord, 2700);
  }

  toggleEnabled() {
    this.enabled = !this.enabled;
    if (!this.enabled && this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
    if (this.enabled) this.ensureStarted();
    return this.enabled;
  }
}
