export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true;
    this.bgmEnabled = true;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  playTone(freq, duration, type = 'square', gainVal = 0.08, endFreq = null, delay = 0) {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playNoise(duration = 0.12, gainVal = 0.08, delay = 0) {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  punchWhoosh() { this.playTone(360, 0.05, 'triangle', 0.07, 150); this.playNoise(0.04, 0.04); }
  kickWhoosh() { this.playTone(250, 0.09, 'sawtooth', 0.07, 90); this.playNoise(0.07, 0.06); }
  sweepSlide() { this.playNoise(0.16, 0.07); this.playTone(200, 0.12, 'triangle', 0.06, 70); }
  floorSlam() { this.playTone(115, 0.18, 'sine', 0.16, 40); this.playNoise(0.13, 0.11); }
  whipMouse() { this.playTone(880, 0.08, 'sawtooth', 0.07, 260); this.playNoise(0.08, 0.06); }
  tauntFinger() { this.playTone(520, 0.09, 'square', 0.09, 260); this.playTone(1000, 0.16, 'square', 0.08, 1000, 0.08); }
  dumbbellClang() { this.playTone(620, 0.14, 'square', 0.08, 310); this.playTone(180, 0.18, 'triangle', 0.12, 80); }
  kettleSteam() { this.playNoise(0.28, 0.09); this.playTone(1240, 0.22, 'sine', 0.05, 860); }
  woodBlock() { this.playTone(760, 0.08, 'triangle', 0.15, 520); this.playTone(1120, 0.05, 'sine', 0.08, 700); }
  officeClick() { this.playTone(980, 0.045, 'square', 0.06, 420); this.playNoise(0.035, 0.05); }
  officeSlam() { this.playTone(170, 0.19, 'sawtooth', 0.12, 58); this.playNoise(0.12, 0.1); }
  officeSend() { this.playTone(480, 0.1, 'triangle', 0.09, 920); this.playTone(720, 0.08, 'sine', 0.06, 1180, 0.04); }
  milkWave() { this.playTone(280, 0.22, 'sawtooth', 0.07, 110); this.playNoise(0.18, 0.08); }
  lotusCast() { this.playTone(523, 0.18, 'triangle', 0.1, 784); this.playTone(659, 0.22, 'sine', 0.08, 1046, 0.05); }
  bobaPop() { this.playTone(320, 0.06, 'sine', 0.11, 760); }
  block() {
    // Tiếng chạm cứng, cao và gọn để phân biệt với tiếng đòn đánh trúng.
    this.playTone(1280, 0.065, 'triangle', 0.13, 630);
    this.playTone(2040, 0.035, 'sine', 0.085, 940);
    this.playNoise(0.025, 0.055);
  }
  buddhaGong() { this.playTone(196, 1.4, 'sine', 0.18, 192); this.playTone(392, 1.1, 'triangle', 0.08, 385); }
  censorBeep() {
    this.playTone(1000, 0.18, 'square', 0.11, 1000, 0.72);
    this.playTone(1000, 0.14, 'square', 0.11, 1000, 0.97);
    this.playTone(1000, 0.28, 'square', 0.12, 1000, 1.18);
  }
  officeSuperCrash() {
    this.playTone(330, 0.22, 'sawtooth', 0.09, 660, 0);
    this.playTone(440, 0.22, 'sawtooth', 0.09, 880, 0.18);
    this.playTone(165, 0.5, 'square', 0.11, 55, 0.42);
    this.playNoise(0.32, 0.1, 0.45);
  }
  drawGong() { this.playTone(300, 0.26, 'triangle', 0.12, 220); this.playTone(220, 0.42, 'sawtooth', 0.09, 140, 0.18); }
  throwBreak() {
    // Cùng họ với tiếng đỡ nhưng dội hai nhịp, vì cả hai bên cùng bật ra.
    this.playTone(1100, 0.07, 'triangle', 0.13, 560);
    this.playTone(1480, 0.09, 'triangle', 0.12, 720, 0.07);
    this.playNoise(0.05, 0.07);
  }
  hit(isHeavy = false, move = 'punch') {
    if (move === 'throw') {
      this.playTone(92, 0.3, 'sine', 0.26, 32);
      this.playTone(190, 0.12, 'triangle', 0.14, 60);
      this.playNoise(0.2, 0.16);
    } else if (move === 'sweep') {
      this.playNoise(0.15, 0.1);
      this.playTone(300, 0.13, 'sawtooth', 0.07, 85);
      this.playTone(140, 0.14, 'triangle', 0.17, 50, 0.03);
    } else if (move === 'kick') {
      this.playTone(isHeavy ? 118 : 160, isHeavy ? 0.2 : 0.13, 'triangle', isHeavy ? 0.22 : 0.17, 44);
      this.playNoise(isHeavy ? 0.12 : 0.07, isHeavy ? 0.13 : 0.1);
    } else if (move === 'projectile') {
      this.playTone(720, 0.06, 'square', 0.075, 260);
      this.playTone(isHeavy ? 170 : 320, isHeavy ? 0.13 : 0.06, 'triangle', 0.13, 80);
      this.playNoise(0.04, 0.08);
    } else if (isHeavy) {
      this.playTone(145, 0.15, 'triangle', 0.20, 48);
      this.playTone(410, 0.044, 'triangle', 0.095, 130);
      this.playNoise(0.095, 0.13);
    } else {
      this.playTone(235, 0.075, 'triangle', 0.15, 84);
      this.playNoise(0.044, 0.09);
    }
  }
  koFanfare() { this.playTone(220, 0.28, 'sawtooth', 0.11, 110); this.playTone(165, 0.45, 'sawtooth', 0.12, 65, 0.2); }
  victoryJingle() { [523, 659, 784, 1046].forEach((n, idx) => this.playTone(n, 0.22, 'triangle', 0.1, n, idx * 0.13)); }

  announce(text) {
    if (!this.sfxEnabled || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 1.15;
      u.volume = 0.75;
      window.speechSynthesis.speak(u);
    } catch { /* Bỏ qua */ }
  }

  handleEvent(ev) {
    if (!ev) return;
    switch (ev.type) {
      case 'melee_swing':
        if (ev.sfx === 'sweep_slide') this.sweepSlide();
        else if (ev.sfx === 'kick_whoosh') this.kickWhoosh();
        else this.punchWhoosh();
        break;
      case 'floor_slam': this.floorSlam(); break;
      case 'special_cast':
        if (ev.windup) {
          this.playTone(650, ev.windup, 'triangle', 0.075, 980);
          break;
        }
        // Chiêu phát ngay dùng cùng tiếng phóng.
      case 'special_release':
      case 'projectile_pop':
        if (ev.sfx === 'whip_mouse') this.whipMouse();
        else if (ev.sfx === 'taunt_finger') this.tauntFinger();
        else if (ev.sfx === 'dumbbell_clang') this.dumbbellClang();
        else if (ev.sfx === 'kettle_steam') this.kettleSteam();
        else if (ev.sfx === 'wood_block') this.woodBlock();
        else if (ev.sfx === 'click') this.officeClick();
        else if (ev.sfx === 'slam') this.officeSlam();
        else if (ev.sfx === 'lotus_cast') this.lotusCast();
        else if (ev.sfx === 'milk_wave') this.milkWave();
        else if (ev.sfx === 'boba_pop') this.bobaPop();
        else if (ev.sfx === 'censor_beep') this.playTone(1000, 0.16, 'square', 0.08);
        else this.officeSend();
        break;
      case 'hit': this.hit(ev.isHeavy, ev.move); break;
      case 'block': this.block(); break;
      case 'throw_break': this.throwBreak(); break;
      case 'fight_start': this.playTone(440, 0.12, 'square', 0.09, 660); this.announce('Fight!'); break;
      case 'finish_him_alert': this.playTone(180, 0.3, 'sawtooth', 0.12, 120); this.announce('Finish him!'); break;
      case 'super_trigger':
        if (ev.style === 'buddha_palm') this.buddhaGong();
        else if (ev.style === 'mute_mic_rage') this.censorBeep();
        else this.officeSuperCrash();
        break;
      case 'draw': this.drawGong(); this.announce('Draw!'); break;
      case 'ko': this.koFanfare(); this.announce('K.O.!'); break;
      case 'match_over': this.victoryJingle(); break;
      default: break;
    }
  }

  startBgm() {
    this.stopBgm();
    if (!this.bgmEnabled) return;
    const bassLine = [110, 110, 130.8, 110, 146.8, 130.8, 98, 110];
    const leadLine = [440, 0, 523.3, 440, 587.3, 523.3, 392, 440];
    this.bgmTimer = setInterval(() => {
      if (!this.bgmEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const i = this.bgmStep % bassLine.length;
      const now = this.ctx.currentTime;
      const oscB = this.ctx.createOscillator();
      const gB = this.ctx.createGain();
      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(bassLine[i], now);
      gB.gain.setValueAtTime(0.032, now);
      gB.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      oscB.connect(gB);
      gB.connect(this.ctx.destination);
      oscB.start(now);
      oscB.stop(now + 0.17);
      if (leadLine[i] > 0) {
        const oscL = this.ctx.createOscillator();
        const gL = this.ctx.createGain();
        oscL.type = 'square';
        oscL.frequency.setValueAtTime(leadLine[i], now);
        gL.gain.setValueAtTime(0.014, now);
        gL.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        oscL.connect(gL);
        gL.connect(this.ctx.destination);
        oscL.start(now);
        oscL.stop(now + 0.12);
      }
      this.bgmStep += 1;
    }, 185);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
