export const weatherLabels = {
  sunny: "晴朗", cloudy: "多云", rain: "下雨", wind: "大风", fog: "起雾", thunder: "闷雷"
};

export const WEATHER_SLOT_MS = 10 * 60 * 1000;
export const ROOM_WEATHER_COOLDOWN_MS = 10_000;
export const ROOM_WEATHER_COOLDOWN_MIN_PEERS = 4; // Triggered when room population > 3

const WEATHER_SCHEDULE = [
  "sunny", "cloudy", "wind", "sunny",
  "rain", "fog", "cloudy", "sunny",
  "thunder", "rain", "fog", "sunny",
];

export function weatherTimeSlot(nowMs = Date.now()) {
  return Math.floor(Math.max(0, nowMs) / WEATHER_SLOT_MS);
}

export function computeScheduledWeather(nowMs = Date.now()) {
  const slot = weatherTimeSlot(nowMs);
  return WEATHER_SCHEDULE[slot % WEATHER_SCHEDULE.length];
}

export const WEATHER_PROFILES = {
  sunny: {
    cloudCover: 0.28,
    cloudDarkness: 0.02,
    cloudSpeed: 1.0,
    fogVeil: 0.0,
    fogDensityMul: 0.96,
    fogTint: null,
    fogTintMix: 0.0,
    rainStrength: 0.0,
    windStrength: 0.24,
    clearSky: 1.0,
    sunMul: 1.0,
    hemiMul: 1.0,
    mistMul: 0.95,
  },
  cloudy: {
    cloudCover: 0.58,
    cloudDarkness: 0.22,
    cloudSpeed: 1.28,
    fogVeil: 0.12,
    fogDensityMul: 1.08,
    fogTint: "#8f9fa8",
    fogTintMix: 0.22,
    rainStrength: 0.0,
    windStrength: 0.38,
    clearSky: 0.42,
    sunMul: 0.70,
    hemiMul: 1.14,
    mistMul: 1.14,
  },
  wind: {
    cloudCover: 0.48,
    cloudDarkness: 0.10,
    cloudSpeed: 2.85,
    fogVeil: 0.06,
    fogDensityMul: 0.88,
    fogTint: null,
    fogTintMix: 0.0,
    rainStrength: 0.0,
    windStrength: 1.0,
    clearSky: 0.88,
    sunMul: 0.96,
    hemiMul: 1.04,
    mistMul: 0.82,
  },
  rain: {
    cloudCover: 0.86,
    cloudDarkness: 0.56,
    cloudSpeed: 1.75,
    fogVeil: 0.48,
    fogDensityMul: 1.38,
    fogTint: "#6e8291",
    fogTintMix: 0.42,
    rainStrength: 1.0,
    windStrength: 0.56,
    clearSky: 0.08,
    sunMul: 0.48,
    hemiMul: 1.18,
    mistMul: 1.52,
  },
  fog: {
    cloudCover: 0.76,
    cloudDarkness: 0.20,
    cloudSpeed: 0.55,
    fogVeil: 0.88,
    fogDensityMul: 1.88,
    fogTint: "#b6c8cd",
    fogTintMix: 0.46,
    rainStrength: 0.0,
    windStrength: 0.16,
    clearSky: 0.14,
    sunMul: 0.58,
    hemiMul: 1.22,
    mistMul: 2.05,
  },
  thunder: {
    cloudCover: 0.94,
    cloudDarkness: 0.78,
    cloudSpeed: 2.35,
    fogVeil: 0.54,
    fogDensityMul: 1.48,
    fogTint: "#46566e",
    fogTintMix: 0.52,
    rainStrength: 0.86,
    windStrength: 0.78,
    clearSky: 0.04,
    sunMul: 0.38,
    hemiMul: 1.12,
    mistMul: 1.58,
  },
};

export function getWeatherProfile(id) {
  return WEATHER_PROFILES[id] || WEATHER_PROFILES.sunny;
}

const aliases = {
  clear: "sunny", overcast: "cloudy", rainy: "rain", windy: "wind",
  mist: "fog", foggy: "fog", storm: "thunder", thunderstorm: "thunder",
  "晴朗": "sunny", "晴天": "sunny", "多云": "cloudy", "下雨": "rain", "雨天": "rain",
  "大风": "wind", "起雾": "fog", "闷雷": "thunder"
};
export function normalizeWeather(value) {
  const id = typeof value === "string" ? value.trim().toLowerCase() : "";
  return Object.hasOwn(weatherLabels, id) ? id : Object.hasOwn(aliases, id) ? aliases[id] : null;
}

export class ValleyWeather {
  current = "sunny";
  nextThunder = Infinity;
  flashStart = -Infinity;
  flashDuration = 0.64;
  lightningDir = [0.24, 0.27, -0.93];
  strikeCount = 0;

  set(id, time) {
    if (!Object.hasOwn(weatherLabels, id) || id === this.current) return;
    this.current = id;
    this.nextThunder = id === "thunder" ? time + 10 + Math.random() * 14 : Infinity;
    this.flashStart = -Infinity;
  }

  triggerThunder(time, azimuth = null) {
    const angle = azimuth ?? (-Math.PI * 0.85 + Math.random() * Math.PI * 1.7);
    const elev = 0.22 + Math.random() * 0.20;
    const horiz = Math.cos(elev);
    this.lightningDir = [Math.sin(angle) * horiz, Math.sin(elev), -Math.cos(angle) * horiz];
    this.flashStart = time;
    this.strikeCount++;
    if (this.current === "thunder") {
      this.nextThunder = time + 16 + Math.random() * 18;
    }
  }

  update(time, reduceMotion, onThunder) {
    if (time >= this.nextThunder) {
      this.triggerThunder(time);
      onThunder?.();
    }
    if (reduceMotion) return 0;
    const age = time - this.flashStart;
    if (age < 0 || age > this.flashDuration) return 0;
    // Double-pulse natural sheet-lightning envelope: crisp primary peak + rebound flicker.
    const primary = age < 0.20 ? Math.sin(Math.min(1, age / 0.045) * Math.PI * 0.5) * Math.exp(-Math.max(0, age - 0.03) * 14.5) : 0;
    const secondary = age > 0.19 ? Math.exp(-Math.pow((age - 0.28) / 0.065, 2)) * 0.68 : 0;
    const afterglow = Math.exp(-age * 4.2) * 0.22;
    return Math.min(1, primary + secondary + afterglow);
  }
}
