function caveImpulse(context) {
  const rate = context.sampleRate, response = context.createBuffer(2, Math.round(rate * 2.8), rate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = response.getChannelData(channel);
    const start = Math.round(rate * (.019 + channel * .003));
    let damped = 0;
    for (let index = start; index < samples.length; index++) {
      const time = (index - start) / rate;
      damped += (.24 - .17 * time / 2.8) * (Math.random() * 2 - 1 - damped);
      samples[index] = damped * Math.exp(-time * 2.25) * Math.min(1, time * 28) * .28;
    }
    for (const [lag, level] of [[.023, .7], [.047, -.47], [.091, .32], [.148, -.19]]) {
      const index = Math.round((lag + channel * .004) * rate);
      for (let tap = 0; tap < 14; tap++) samples[index + tap] += level * Math.exp(-tap / 3.3);
    }
  }
  return response;
}

export class WorldSound {
  constructor() {
    this.ctx = null;
    this.volume = 0.55;
    this.muted = false;
    this.running = false;
    this.sources = new Set();
    this.effectCleanups = new Set();
    this.stepSide = -1;
    this.voices = new Set();
    this.zone = "open";
    this.corridorMood = null;
  }
  start() {
    if (!this.ctx) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      this.ctx = new A();
      const c = this.ctx;
      this.out = c.createGain();
      this.out.gain.value = this.muted ? 0 : this.volume;
      this.out.connect(c.destination);
      this.buffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
      const samples = this.buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
      this.environmentBus = c.createGain();
      this.veilFilter = c.createBiquadFilter();
      this.veilFilter.type = "lowpass";
      this.veilFilter.frequency.value = 20000;
      this.veilWetness = 0;
      this.environmentBus.connect(this.veilFilter).connect(this.out);
      this.musicBus = c.createGain();
      this.musicBus.connect(this.out);
      const delay = c.createDelay(0.5), feedback = c.createGain(), wet = c.createGain();
      delay.delayTime.value = 0.19;
      feedback.gain.value = 0.22;
      wet.gain.value = 0.19;
      this.musicBus.connect(delay);
      delay.connect(feedback).connect(delay);
      delay.connect(wet).connect(this.out);
      const cave = c.createConvolver();
      cave.buffer = caveImpulse(c);
      this.caveReverbSend = c.createGain();
      this.caveReverbSend.gain.value = this.zone === "cave" ? .58 : 0;
      this.musicBus.connect(this.caveReverbSend).connect(cave).connect(this.out);
      this.forestFilter = c.createBiquadFilter();
      this.forestFilter.type = "highshelf";
      this.forestFilter.frequency.value = 1500;
      this.forestFilter.connect(this.environmentBus);
      this.bridgeFilter = c.createBiquadFilter();
      this.bridgeFilter.type = "lowshelf";
      this.bridgeFilter.frequency.value = 290;
      this.bridgeFilter.connect(this.environmentBus);
      this.rainFilter = c.createBiquadFilter();
      this.rainFilter.type = "lowpass";
      this.rainFilter.Q.value = .42;
      this.rainFilter.connect(this.environmentBus);
      const loop = (type, freq, gain, destination = this.environmentBus) => {
        const s = c.createBufferSource(),
          f = c.createBiquadFilter(),
          g = c.createGain();
        s.buffer = this.buffer;
        s.loop = true;
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = 0.5;
        s.connect(f).connect(g).connect(destination);
        g.gain.value = gain;
        s.start(0, Math.random() * 2);
        this.sources.add(s);
        return g.gain;
      };
      const streamBus = c.createStereoPanner?.();
      streamBus?.connect(this.bridgeFilter);
      this.streamPan = streamBus?.pan;
      this.stream = loop("bandpass", 1180, 0, streamBus || this.bridgeFilter);
      this.streamDetail = loop("bandpass", 2850, 0, streamBus || this.bridgeFilter);
      const fallsBus = c.createStereoPanner?.();
      fallsBus?.connect(this.environmentBus);
      this.fallsPan = fallsBus?.pan;
      this.fallsFilter = c.createBiquadFilter();
      this.fallsFilter.type = "lowpass";
      this.fallsFilter.frequency.value = 1400;
      this.fallsFilter.connect(fallsBus || this.environmentBus);
      this.falls = loop("bandpass", 920, 0, this.fallsFilter);
      this.fallsBody = loop("lowpass", 310, 0, this.fallsFilter);
      this.fallsSpray = loop("bandpass", 2450, 0, this.fallsFilter);
      this.wind = loop("lowpass", 180, 0.008);
      this.leaves = loop("bandpass", 3200, 0.004, this.forestFilter);
      this.crickets = loop("bandpass", 4100, 0, this.forestFilter);
      this.rain = loop("bandpass", 1800, 0, this.rainFilter);
      this.hearth = loop("lowpass", 185, 0);
      this.nextRoofDrop = c.currentTime;
      this.nextCrackle = c.currentTime + 1;
      this.nextBird = c.currentTime + 2.5;
      this.nextBabble = c.currentTime + 1.2;
      this.nextLakeLap = c.currentTime + 2.8;
    }
    this.running = true;
    this.setAcousticZone(this.zone);
    this.apply();
    this.ctx.resume().catch(() => {});
  }
  apply() {
    if (this.ctx)
      this.out.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.035,
      );
  }
  environment(distance, pan, exposure, listening, fallsDistance, fallsPan, mood = "dusk", weather = "sunny", lake = 0) {
    if (!this.ctx || !this.running) return;
    const t = this.ctx.currentTime;
    // True distance-based attenuation: river fades cleanly to 0 beyond 16m, waterfall fades cleanly to 0 beyond 24m.
    const streamNorm = Math.max(0, 1 - Math.max(0, distance) / 16);
    const nearness = streamNorm * streamNorm;
    const cave = this.zone === "cave", shelter = this.zone === "shelter";
    const rainy = weather === "rain" || weather === "thunder";
    this.rain.setTargetAtTime(weather === "rain" ? 0.098 : weather === "thunder" ? 0.058 : 0, t, 0.42);
    if (shelter && t >= this.nextRoofDrop) {
      this.noise(.085, 520 + Math.random() * 430, .036, "bandpass", Math.random() - .5, this.buffer, 0, this.rainFilter);
      this.nextRoofDrop = t + .19 + Math.random() * .54;
    }
    if (weather === "wind") exposure = Math.min(1.45, exposure + 0.45);
    // Gentle non-periodic air movement (never a loud swelling noise loop that mimics a waterfall).
    const gentleBreeze = 0.5 + 0.3 * Math.sin(t * 0.23) + 0.2 * Math.sin(t * 0.41 + 1.3);
    const streamWeight = listening ? 1.35 : 1;
    const forestWeight = listening ? 0.68 : 1;
    const lakeCalm = 1 - lake * 0.65;
    // Distinct babbling river sound (bright, light ripple, never low-end waterfall roar).
    this.stream.setTargetAtTime((0.058 * lakeCalm * nearness) * streamWeight, t, 0.22);
    this.streamDetail.setTargetAtTime((0.048 * lakeCalm * nearness * streamNorm) * streamWeight, t, 0.22);
    this.streamPan?.setTargetAtTime(pan * (0.35 + nearness * 0.45), t, 0.13);
    // Nearest waterfall: deep thunderous body + cascade hiss + close mist spray, strictly 0 beyond 24m.
    const fallsNorm = Math.max(0, 1 - Math.max(0, fallsDistance) / 24);
    const fallsNearness = fallsNorm * fallsNorm * Math.sqrt(fallsNorm);
    this.fallsFilter?.frequency.setTargetAtTime(420 + fallsNearness * 2600, t, 0.25);
    this.falls.setTargetAtTime(0.11 * fallsNearness * forestWeight, t, 0.25);
    this.fallsBody.setTargetAtTime((cave ? 0.175 : 0.105) * fallsNearness * forestWeight, t, 0.25);
    this.fallsSpray?.setTargetAtTime(0.055 * (fallsNearness * fallsNorm) * forestWeight, t, 0.25);
    this.fallsPan?.setTargetAtTime(fallsPan * 0.72, t, 0.16);
    // Subtle, airy forest breeze and crisp high canopy leaves without any roaring mid-band swell.
    this.wind.setTargetAtTime((0.008 + exposure * (0.018 + gentleBreeze * 0.014)) * forestWeight, t, 0.45);
    this.leaves.setTargetAtTime((0.003 + (0.008 + lake * 0.010 + exposure * 0.012) * gentleBreeze) * forestWeight, t, 0.40);
    const cricketPulse = 0.55 + 0.45 * Math.max(0, Math.sin(t * 5.4) * Math.sin(t * 0.65));
    const insectLevel = rainy || cave ? 0
      : mood === "twilight" ? 0.020 * cricketPulse
      : mood === "dusk" ? 0.012 * cricketPulse
      : mood === "day" ? 0.005 * (0.65 + 0.35 * gentleBreeze) : 0;
    this.crickets?.setTargetAtTime(insectLevel * forestWeight, t, 0.35);
    if (!this.muted && !cave && nearness > 0.25 && lake < 0.55 && t >= this.nextBabble) {
      this.waterBabble(nearness * (1 - lake * 0.7), pan);
      this.nextBabble = t + 0.38 + Math.random() * 0.95;
    }
    if (!this.muted && !cave && lake > 0.25 && t >= this.nextLakeLap) {
      this.noise(0.55 + Math.random() * 0.45, 340 + Math.random() * 190, 0.022 * lake, "bandpass", pan * 0.55, this.buffer, 0, this.bridgeFilter);
      this.nextLakeLap = t + 2.2 + Math.random() * 3.1;
    }
    const birdCooldown = mood === "morning" ? 4.2 : mood === "day" ? 6.4 : mood === "dusk" ? 9.5 : 24;
    if (!this.muted && !listening && !cave && !rainy && t >= this.nextBird) {
      this.bird((1 - exposure * 0.38) * (mood === "twilight" ? 0.48 : mood === "morning" ? 1.15 : 1));
      this.nextBird = t + birdCooldown + Math.random() * (mood === "twilight" ? 12 : 6.5);
    }
  }
  waterBabble(intensity, pan = 0) {
    const c = this.ctx;
    const start = c.currentTime + 0.01;
    const osc = c.createOscillator();
    const gain = c.createGain();
    const panner = c.createStereoPanner?.();
    const base = 760 + Math.random() * 880;
    osc.type = "sine";
    osc.frequency.setValueAtTime(base, start);
    osc.frequency.exponentialRampToValueAtTime(base * (1.28 + Math.random() * 0.25), start + 0.065);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.012 * intensity, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);
    if (panner) {
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan + (Math.random() - 0.5) * 0.4));
      osc.connect(gain).connect(panner).connect(this.bridgeFilter);
    } else {
      osc.connect(gain).connect(this.bridgeFilter);
    }
    osc.start(start);
    osc.stop(start + 0.095);
    this.sources.add(osc);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      panner?.disconnect();
      this.sources.delete(osc);
    };
  }
  bird(level) {
    const c = this.ctx;
    const pan = c.createStereoPanner?.();
    if (pan) {
      pan.pan.value = Math.random() * 1.6 - 0.8;
      pan.connect(this.forestFilter);
    }
    const species = Math.random();
    if (species < 0.34) {
      // Soft woodland dove / cuckoo two-note interval
      const base = 680 + Math.random() * 140;
      const notes = [base * 1.25, base];
      notes.forEach((freq, i) => {
        const start = c.currentTime + 0.02 + i * 0.34;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.96, start + 0.22);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(level * 0.022, start + 0.04);
        gain.gain.linearRampToValueAtTime(0, start + 0.24);
        osc.connect(gain).connect(pan || this.forestFilter);
        osc.start(start);
        osc.stop(start + 0.26);
        this.sources.add(osc);
        osc.onended = () => {
          osc.disconnect(); gain.disconnect();
          if (i === notes.length - 1) pan?.disconnect();
          this.sources.delete(osc);
        };
      });
      return;
    }
    const highTrill = species > 0.7;
    const pitch = (highTrill ? 2250 : 1580) + Math.random() * 520;
    const calls = highTrill ? 3 + Math.round(Math.random() * 2) : 2 + Math.round(Math.random());
    const step = highTrill ? 0.11 : 0.16;
    for (let i = 0; i < calls; i++) {
      const start = c.currentTime + 0.02 + i * step;
      const oscillator = c.createOscillator();
      const gain = c.createGain();
      oscillator.frequency.setValueAtTime(pitch - i * (highTrill ? 45 : 73), start);
      oscillator.frequency.exponentialRampToValueAtTime(pitch * (highTrill ? 1.38 : 1.58), start + 0.042);
      oscillator.frequency.exponentialRampToValueAtTime(pitch * 1.12, start + (highTrill ? 0.085 : 0.112));
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level * (highTrill ? 0.026 : 0.032), start + 0.022);
      gain.gain.linearRampToValueAtTime(0, start + (highTrill ? 0.095 : 0.125));
      oscillator.connect(gain).connect(pan || this.forestFilter);
      oscillator.start(start);
      oscillator.stop(start + (highTrill ? 0.105 : 0.135));
      this.sources.add(oscillator);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
        if (i === calls - 1) pan?.disconnect();
        this.sources.delete(oscillator);
      };
    }
  }
  noise(duration, freq, loudness, kind = "lowpass", pan, buffer = this.buffer, delay = 0, destination = this.out, cave = false) {
    if (!this.ctx || !this.running) return;
    const c = this.ctx,
      t = c.currentTime + delay,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = buffer;
    f.type = kind;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(
      Math.max(90, freq * 0.32),
      t + duration,
    );
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(loudness, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    const panner = pan === undefined ? null : c.createStereoPanner?.();
    if (panner) {
      panner.pan.value = pan;
      panner.connect(destination);
    }
    s.connect(f).connect(g).connect(panner || destination);
    if (cave && this.zone === "cave") (panner || g).connect(this.caveReverbSend);
    s.start(t, Math.random() * Math.max(0, buffer.duration - duration));
    s.stop(t + duration);
    this.sources.add(s);
    s.onended = () => {
      s.disconnect();
      g.disconnect();
      panner?.disconnect();
      f.disconnect();
      this.sources.delete(s);
    };
  }
  step(surface, fast) {
    const c = this.ctx;
    if (!c || !this.running || this.muted) return;
    this.stepSide = this.stepSide === 1 ? -1 : 1;
    const pitch = .95 + Math.random() * .10;
    const weight = (fast ? 1.15 : 1) * (1 + this.stepSide * .034);
    const time = c.currentTime + .006;
    const toe = (fast ? .037 : .052) + (Math.random() - .5) * .010;
    const panner = c.createStereoPanner?.();
    const bus = panner ?? c.createGain();
    if (panner) panner.pan.value = this.stepSide * .075;
    bus.connect(this.out);
    if (this.zone === "cave") bus.connect(this.caveReverbSend);

    const sources = [], nodes = [bus];
    let remaining = 0;
    const dispose = () => {
      for (const source of sources) {
        source.onended = null;
        this.sources.delete(source);
      }
      for (const node of nodes) node.disconnect();
      this.effectCleanups.delete(dispose);
    };
    this.effectCleanups.add(dispose);

    const play = (source, filter, level, duration, attack, at, offset = 0) => {
      const gain = c.createGain();
      const end = at + duration;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level * weight, at + attack);
      gain.gain.exponentialRampToValueAtTime(.0001, end - .005);
      gain.gain.linearRampToValueAtTime(0, end);
      if (filter) source.connect(filter).connect(gain);
      else source.connect(gain);
      gain.connect(bus);
      nodes.push(source, gain);
      if (filter) nodes.push(filter);
      sources.push(source);
      this.sources.add(source);
      remaining++;
      source.onended = () => {
        this.sources.delete(source);
        if (--remaining === 0) dispose();
      };
      if (filter) source.start(at, offset);
      else source.start(at);
      source.stop(end);
    };
    const tone = (from, to, level, duration, delay = 0, shape = "sine") => {
      const at = time + delay, oscillator = c.createOscillator();
      oscillator.type = shape;
      oscillator.frequency.setValueAtTime(from * pitch, at);
      oscillator.frequency.exponentialRampToValueAtTime(to * pitch, at + Math.min(.044, duration * .68));
      play(oscillator, null, level, duration, .005, at);
    };
    const texture = (frequency, level, duration, delay = 0, attack = .005, q = .9) => {
      const source = c.createBufferSource(), filter = c.createBiquadFilter();
      source.buffer = this.buffer;
      filter.type = "bandpass";
      filter.frequency.value = frequency * pitch;
      filter.Q.value = q;
      const offset = Math.random() * (this.buffer.duration - duration);
      play(source, filter, level, duration, attack, time + delay, offset);
    };

    switch (surface) {
      case "grass":
        tone(160, 88, .082, .044, 0, "triangle");
        texture(2150, .195, .076, .003, .010, .85);
        texture(3750, .125, .064, toe, .009, 1.0);
        break;
      case "leaves":
        tone(155, 86, .072, .042);
        texture(2400, .225, .072, .002, .007, .95);
        texture(4200, .148, .058, toe, .007, 1.1);
        break;
      case "wood":
        tone(175, 98, .118, .058, 0, "triangle");
        tone(310, 260, .046, .042, .003);
        texture(1550, .190, .048, .001, .003, 1.05);
        texture(2550, .105, .038, toe, .003, 1.15);
        break;
      case "stone":
        tone(230, 125, .105, .040, 0, "triangle");
        texture(2150, .235, .042, .001, .002, 1.3);
        texture(3800, .140, .032, toe, .002, 1.55);
        break;
      case "shallow":
        if (fast) {
          // Energetic running-through-water splash: strong kick thump + wide bright spray + double slosh + droplets
          tone(240, 105, .115, .062, 0, "triangle");
          texture(920, .275, .145, .002, .007, .70);
          texture(2200, .255, .160, .012, .009, .82);
          texture(3650, .175, .135, toe + .010, .010, .95);
          tone(680, 1040, .034, .042, toe + .018);
          tone(1080, 1480, .026, .036, toe + .046 + Math.random() * .014);
          tone(1450, 1820, .018, .028, toe + .078 + Math.random() * .018);
        } else {
          // Gentle slow wading step: soft water parting + mild ripple + crisp droplets
          tone(165, 92, .064, .048);
          texture(880, .165, .105, .005, .014, .78);
          texture(2150, .125, .090, toe, .014, .95);
          tone(760, 1020, .024, .034, toe + .020);
          tone(1140, 1390, .017, .026, toe + .048 + Math.random() * .012);
        }
        break;
      default:
        tone(175, 92, .098, .046, 0, "triangle");
        texture(1550, .215, .056, .001, .003, 1.0);
        texture(3100, .148, .046, toe, .004, 1.25);
        if (Math.random() < .28) texture(4200, .078, .022, toe + .014, .002, 1.9);
    }
    // Crisp toe-off and subtle airy coat swish without low-end boom.
    tone(195, 125, .028, .028, toe);
    texture(3900 + Math.random() * 1000, .028 + Math.random() * .014, .084,
      Math.max(0, toe - .015), .014, 1.15);
  }
  splash() {
    this.noise(0.43, 2850, 0.38, "bandpass");
    this.noise(0.17, 800, 0.19);
    // Subtle trailing skip droplets
    setTimeout(() => this.noise(0.14, 2400, 0.16, "bandpass"), 250);
    setTimeout(() => this.noise(0.11, 2650, 0.10, "bandpass"), 510);
  }
  swimStroke(fast = false) {
    if (!this.ctx || !this.running || this.muted) return;
    this.stepSide = this.stepSide === 1 ? -1 : 1;
    const pan = this.stepSide * 0.24;
    const power = fast ? 1.35 : 0.92;
    this.noise(fast ? 0.22 : 0.30, fast ? 620 : 460, 0.14 * power, "lowpass", pan);
    this.noise(fast ? 0.18 : 0.24, fast ? 1950 : 1450, 0.085 * power, "bandpass", pan * 0.8, this.buffer, 0.04);
    this.waterBabble(0.75 * power, pan);
  }
  waterJump(fromSwim = false) {
    if (!this.ctx || !this.running || this.muted) return;
    const c = this.ctx, t = c.currentTime + 0.005;
    const power = fromSwim ? 1.15 : 0.95;
    // Upward water-pull pop
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(fromSwim ? 210 : 280, t);
    osc.frequency.exponentialRampToValueAtTime(fromSwim ? 720 : 880, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.075 * power, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.15);
    this.sources.add(osc);
    osc.onended = () => { osc.disconnect(); g.disconnect(); this.sources.delete(osc); };
    // Crisp upward spray burst & dripping droplets
    this.noise(0.24, 2450, 0.21 * power, "bandpass");
    this.noise(0.16, 780, 0.12 * power, "lowpass", 0, this.buffer, 0.01);
    this.noise(0.11, 2900, 0.085 * power, "bandpass", -0.18, this.buffer, 0.14);
    this.noise(0.09, 3200, 0.062 * power, "bandpass", 0.22, this.buffer, 0.24);
  }
  waterLand(impact = 0.7) {
    if (!this.ctx || !this.running || this.muted) return;
    const c = this.ctx, t = c.currentTime + 0.005;
    const k = Math.max(0.45, Math.min(1.25, impact));
    // Deep downward plunge cavity thump
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13 * k, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.18);
    this.sources.add(osc);
    osc.onended = () => { osc.disconnect(); g.disconnect(); this.sources.delete(osc); };
    // Outward splash body + bright spray + splash-back droplets
    this.noise(0.32, 860, 0.24 * k, "lowpass");
    this.noise(0.38, 2550, 0.28 * k, "bandpass", 0, this.buffer, 0.012);
    this.noise(0.15, 2250, 0.13 * k, "bandpass", -0.25, this.buffer, 0.14);
    this.noise(0.12, 2750, 0.095 * k, "bandpass", 0.28, this.buffer, 0.26);
  }
  shutter() {
    if (!this.ctx || !this.running) return;
    this.noise(0.055, 1950, 0.16, "bandpass");
    setTimeout(() => this.noise(0.045, 1250, 0.11, "lowpass"), 45);
  }
  paperTurn() {
    if (!this.running || this.muted) return;
    if (!this.paperBuffer) {
      const { sampleRate } = this.ctx;
      this.paperBuffer = this.ctx.createBuffer(1, Math.ceil(sampleRate * .45), sampleRate);
      const samples = this.paperBuffer.getChannelData(0);
      let fast = 0, medium = 0, slow = 0;
      for (let index = 0; index < samples.length; index++) {
        const white = Math.random() * 2 - 1;
        fast = .88 * fast + .24 * white;
        medium = .97 * medium + .11 * white;
        slow = .996 * slow + .04 * white;
        samples[index] = (fast + medium + slow + .18 * white) * .4;
      }
    }
    this.noise(.31, 3150, .24, "bandpass", -.16, this.paperBuffer);
    this.noise(.12, 1900, .10, "bandpass", .14, this.paperBuffer, .11);
  }
  paperStamp() {
    if (this.muted) return;
    this.noise(.095, 450, .22);
    this.noise(.07, 1530, .085, "bandpass");
  }
  craftChime() {
    if (this.muted) return;
    this.playNote(72, "kalimba");
    const context = this.ctx;
    setTimeout(() => { if (this.ctx === context) this.playNote(77, "kalimba"); }, 95);
  }
  wings(level, pan) {
    if (this.muted || level < 0.06) return;
    this.noise(0.27, 720, 0.15 * level, "bandpass", pan);
    this.noise(0.135, 1600, 0.065 * level, "bandpass", pan);
  }
  touch(moment) {
    if (!this.ctx || !this.running) return;
    if (moment === "dew") {
      this.noise(0.26, 2300, 0.11, "bandpass");
      this.noise(0.095, 3450, 0.043, "bandpass");
      return;
    }
    const c = this.ctx;
    this.noise(0.060, 610, 0.11, "bandpass");
    [659.25, 493.88, 587.33].forEach((pitch, i) => {
      const t = c.currentTime + i * 0.12;
      const tube = c.createOscillator();
      const gain = c.createGain();
      tube.type = "triangle";
      tube.frequency.value = pitch;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.058 - i * 0.010, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
      tube.connect(gain).connect(this.out);
      tube.start(t);
      tube.stop(t + 0.7);
      this.sources.add(tube);
      tube.onended = () => {
        tube.disconnect();
        gain.disconnect();
        this.sources.delete(tube);
      };
    });
  }
  setEchoCave(inside) {
    if (this.ctx) this.caveReverbSend.gain.setTargetAtTime(inside ? .58 : 0, this.ctx.currentTime, .14);
  }
  setAcousticZone(zone) {
    this.zone = zone;
    if (!this.ctx) return;
    const time = this.ctx.currentTime;
    this.setEchoCave(zone === "cave");
    this.updateForestFilter();
    this.bridgeFilter.gain.setTargetAtTime(zone === "bridge" ? 4.5 : 0, time, .3);
    this.rainFilter.frequency.setTargetAtTime(zone === "shelter" ? 910 : 9500, time, .3);
  }
  setCorridorAcoustic(mood) {
    if (mood === this.corridorMood) return;
    this.corridorMood = mood;
    if (this.ctx) this.updateForestFilter();
  }
  updateForestFilter() {
    const corridorGain = this.corridorMood === "gorge" ? -3.5 : this.corridorMood === "bamboo" ? -2 : 0;
    const gain = this.zone === "cave" ? -7 : this.zone === "open" ? corridorGain : 0;
    this.forestFilter.gain.setTargetAtTime(gain, this.ctx.currentTime, .3);
  }
  campfire(distance, active) {
    if (!this.ctx || !this.running) return;
    const time = this.ctx.currentTime;
    const strength = active ? Math.max(0, 1 - distance / 11) ** 1.5 : 0;
    this.hearth.setTargetAtTime(.26 * strength, time, .27);
    if (strength > .025 && !this.muted && time >= this.nextCrackle) {
      this.noise(.085, 980 + Math.random() * 650, .14 * strength, "bandpass", undefined, this.buffer, 0, this.environmentBus);
      this.noise(.13, 420, .085 * strength, "lowpass", undefined, this.buffer, .016, this.environmentBus);
      this.nextCrackle = time + .6 + Math.random() * 2.25;
    }
  }
  teaChime() {
    if (!this.ctx || !this.running || this.muted) return;
    const context = this.ctx;
    for (const [pitch, level, length, delay] of [[663,.065,1.4,0], [994,.037,1.1,.075], [1714,.025,.8,.013], [2460,.01,.39,.018]]) {
      const time = context.currentTime + delay, tone = context.createOscillator(), gain = context.createGain();
      tone.frequency.value = pitch;
      gain.gain.setValueAtTime(.0001, time);
      gain.gain.exponentialRampToValueAtTime(level, time + .02);
      gain.gain.exponentialRampToValueAtTime(.0001, time + length);
      tone.connect(gain).connect(this.musicBus);
      this.sources.add(tone);
      tone.onended = () => { tone.disconnect(); gain.disconnect(); this.sources.delete(tone); };
      tone.start(time);
      tone.stop(time + length);
    }
  }
  gardenResonance(pan, notes) {
    const context = this.ctx;
    const panner = context.createStereoPanner?.();
    if (panner) {
      panner.pan.value = pan;
      panner.connect(this.out);
    }
    const voices = [];
    let remaining = notes.length;
    const dispose = () => {
      for (const [tone, gain] of voices) {
        tone.onended = null;
        tone.disconnect();
        gain.disconnect();
        this.sources.delete(tone);
      }
      panner?.disconnect();
      this.effectCleanups.delete(dispose);
    };
    this.effectCleanups.add(dispose);
    for (const [pitch, level, duration, delay] of notes) {
      const time = context.currentTime + delay, tone = context.createOscillator(), gain = context.createGain();
      tone.frequency.value = pitch;
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(level, time + .004);
      gain.gain.exponentialRampToValueAtTime(level * .003, time + duration);
      tone.connect(gain).connect(panner || this.out);
      voices.push([tone, gain]);
      this.sources.add(tone);
      tone.onended = () => {
        this.sources.delete(tone);
        if (--remaining === 0) dispose();
      };
      tone.start(time);
      tone.stop(time + duration);
    }
  }
  bambooKnock(distance, pan) {
    if (!this.ctx || !this.running || this.muted || distance >= 16) return;
    const level = (1 - distance / 16) ** 1.65;
    this.gardenResonance(pan, [[410, .34 * level, .112, 0], [680, .17 * level, .078, .002],
      [1320, .027 * level, .046, 0]]);
    if (level > .025) {
      this.noise(.038, 1850, .083 * level, "bandpass", pan);
      this.noise(.17, 2940, .045 * level, "bandpass", pan, this.buffer, .025);
    }
  }
  lanternChime(lit, pan) {
    if (!this.ctx || !this.running || this.muted) return;
    const notes = lit ? [873, 1309, 1746] : [873, 655, 1310];
    this.gardenResonance(pan, [[notes[0], .062, .31, 0], [notes[1], .043, .44, .047], [notes[2], .016, .22, .068]]);
    this.noise(.09, 3300, .028, "bandpass", pan);
  }
  setMusicActive(active) {
    if (this.ctx) this.environmentBus.gain.setTargetAtTime(active ? 0.7 : 1, this.ctx.currentTime, 0.18);
  }
  setWaterVeil(wet01) {
    if (!this.ctx || !this.veilFilter || wet01 === this.veilWetness) return;
    this.veilWetness = wet01;
    const frequency = 20000 * (650 / 20000) ** Math.max(0, Math.min(1, wet01));
    this.veilFilter.frequency.setTargetAtTime(frequency, this.ctx.currentTime, .18);
  }
  playNoteAt(midi, instrument = "handpan", startTime = null, { gainScale = 1, pan = 0 } = {}) {
    if (!this.ctx || !this.running || gainScale <= .01 || this.voices.size >= 32) return;
    const when = Math.max(this.ctx.currentTime + .005, startTime ?? this.ctx.currentTime);
    const panner = this.ctx.createStereoPanner(), gain = this.ctx.createGain();
    panner.pan.setValueAtTime(Math.max(-.85, Math.min(.85, pan)), when);
    gain.gain.setValueAtTime(gainScale, when);
    panner.connect(gain).connect(this.musicBus);
    const voice = this.playNote(midi, instrument, .17, { startTime: when, destination: panner });
    voice.nodes.push(panner, gain);
    return voice;
  }
  playNote(midi, instrument = "kalimba", duration = null, { spatial = false, startTime = null, destination = this.musicBus } = {}) {
    if (!this.ctx || !this.running) return;
    if (this.voices.size >= 32) return;
    const c = this.ctx, now = Math.max(c.currentTime, startTime ?? c.currentTime);
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    const harp = instrument === "harp", ocarina = instrument === "ocarina";
    const flute = instrument === "flute" || ocarina;
    const handpan = instrument === "handpan";
    const tail = handpan ? 3.1 : harp ? 1.8 : 1.4;
    const volume = spatial ? Math.max(.002, Math.min(1, duration)) : 1;
    if (spatial) duration = .17;
    const oneShotFlute = flute && Number.isFinite(duration) && duration > 0;
    const stopAt = oneShotFlute
      ? now + duration + (ocarina ? 1.9 : 0.29)
      : now + tail + 0.02;
    const envelope = c.createGain();
    envelope.connect(destination);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime((flute ? 0.11 : 0.17) * volume, now + (flute ? 0.065 : 0.012));
    if (!flute) envelope.gain.exponentialRampToValueAtTime(0.0001, now + tail);
    else if (oneShotFlute) {
      envelope.gain.setValueAtTime(0.11 * volume, now + Math.max(0.07, duration));
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.07, duration) + 0.24);
    }
    const voice = { flute, ocarina, envelope, sources: [], nodes: [envelope] };
    const connect = (node, destination) => {
      node.connect(destination);
      node.start(now);
      voice.sources.push(node);
      this.sources.add(node);
      node.onended = () => {
        this.sources.delete(node);
        node.disconnect();
        if (node === voice.sources[0]) {
          this.voices.delete(voice);
          for (const part of voice.nodes) part.disconnect();
        }
      };
      if (!flute || oneShotFlute) node.stop(stopAt);
    };
    if (ocarina) {
      const delay = c.createDelay(.8), feedback = c.createGain(), wet = c.createGain();
      delay.delayTime.value = .34;
      feedback.gain.value = .44;
      wet.gain.value = .29;
      envelope.connect(delay).connect(wet).connect(destination);
      delay.connect(feedback).connect(delay);
      voice.nodes.push(delay, feedback, wet);
    }
    const oscillator = (type, ratio, level, decay) => {
      const osc = c.createOscillator(), gain = c.createGain();
      osc.type = type;
      osc.frequency.value = frequency * ratio;
      gain.gain.setValueAtTime(level, now);
      if (decay) gain.gain.exponentialRampToValueAtTime(.0001, now + decay);
      gain.connect(envelope);
      voice.nodes.push(gain);
      connect(osc, gain);
      return osc;
    };
    const fundamental = oscillator(harp ? "triangle" : "sine", 1, flute ? 0.7 : 0.84);
    if (flute && !ocarina) {
      const triangle = oscillator("triangle", 1, 0.27);
      const lfo = c.createOscillator(), depth = c.createGain();
      lfo.frequency.value = 4.5;
      depth.gain.value = 8;
      depth.connect(fundamental.detune);
      depth.connect(triangle.detune);
      voice.nodes.push(depth);
      connect(lfo, depth);
    } else if (handpan) {
      oscillator("sine", 2.001, .45, 2.75);
      oscillator("sine", 2.997, .28, 2.26);
      oscillator("sine", 4.085, .16, .59);
      oscillator("sine", 6.24, .08, .19);
    } else if (!ocarina) {
      oscillator("sine", 2, 0.13);
      oscillator("sine", 3, 0.065);
    }
    const breath = c.createBufferSource(), filter = c.createBiquadFilter(), air = c.createGain();
    breath.buffer = this.buffer;
    breath.loop = true;
    filter.type = ocarina || handpan ? "bandpass" : "lowpass";
    filter.frequency.value = handpan ? 2550 : ocarina ? 1400 : flute ? 950 : 1800;
    air.gain.value = handpan ? .26 : ocarina ? .023 : harp ? .12 : flute ? .037 : .32;
    if (!flute) air.gain.exponentialRampToValueAtTime(0.0001, now + (handpan ? .044 : .012));
    filter.connect(air).connect(envelope);
    voice.nodes.push(filter, air);
    connect(breath, filter);
    this.voices.add(voice);
    return voice;
  }
  releaseNote(voice) {
    if (!voice?.flute || !this.voices.delete(voice)) return;
    this.fadeNote(voice, voice.ocarina ? 1.9 : .29);
  }
  fadeNote(voice, tail = .22) {
    if (!this.ctx || !voice) return;
    const now = this.ctx.currentTime;
    const gain = voice.envelope.gain;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.0001, now, 0.055);
    for (const source of voice.sources) {
      try { source.stop(now + tail); } catch {}
    }
  }
  releaseAllNotes() {
    for (const voice of [...this.voices]) {
      if (voice.flute) this.releaseNote(voice);
    }
  }
  thunder() {
    this.noise(2.8, 150, 0.21, "lowpass");
  }
  pause() {
    this.running = false;
    if (this.ctx) this.ctx.suspend().catch(() => {});
  }
  stop() {
    this.running = false;
    if (!this.ctx) return;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {}
    }
    for (const dispose of this.effectCleanups) dispose();
    this.sources.clear();
    this.voices.clear();
    this.ctx.close().catch(() => {});
    this.ctx = null;
    this.caveReverbSend = null;
    this.zone = "open";
  }
}
