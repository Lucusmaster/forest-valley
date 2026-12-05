const paths = {
  music: '<path d="M9 17V6l11-2v11M9 8l11-2"/><ellipse cx="6.5" cy="17.5" rx="2.5" ry="1.5"/><ellipse cx="17.5" cy="15.5" rx="2.5" ry="1.5"/>',
  mountainBrand:
    '<path d="m2 17 7-11 5 7 3-5 6 9H2Z"/><path d="m7 10 2 2 2-2m5 1 2 2"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16.5 7.5-3 6-6 3 3-6Z"/>',
  map: '<path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2V5Zm6-2v15m6-12v15"/>',
  book: '<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/>',
  sound:
    '<path d="M4 9h4l5-4v14l-5-4H4Zm12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4Zm12 0 5 6m0-6-5 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
  play: '<path d="M6 3.8 20 12 6 20.2Z" fill="currentColor" stroke="none"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  rose: '<circle cx="12" cy="12" r="9" stroke-width=".5"/><path d="m12 1 1.3 9.5 9.7 1.5-9.7 1.5L12 23l-1.4-9.5L1 12l9.6-1.5Z" stroke-width=".5"/><path d="m12 1 0 11-1.4-1.5Zm11 11H12l1.3-1.5ZM12 23V12l1.3 1.5ZM1 12h11l-1.4 1.5Z" fill="currentColor" stroke="none"/>',
  expand: '<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/>',
  gamepad:
    '<path d="M7 6h10c3 0 4 3 5 10 0 3-2 4-4 2l-3-3H9l-3 3c-2 2-4 1-4-2 1-7 2-10 5-10Z"/><path d="M7 9v4m-2-2h4m6-1h.01m3 2h.01"/>',
  monitor:
    '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/>',
  phone:
    '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  move: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>',
  mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 3v6"/>',
  hand: '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v6c0 5-3 8-7 8-3 0-5-1-7-4l-3-5c-1-2 1-3 3-2l2 2Z"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  leaf: '<path d="M4 18c-2-11 6-13 16-14 0 11-5 17-14 15m-3 3 12-13"/>',
  x: '<path d="m5 5 14 14M19 5 5 19"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  tree: '<path d="m12 2-6 8h3l-5 7h7v5h2v-5h7l-5-7h3Z"/>',
  water: '<path d="M2 9q3-4 6 0t6 0t6 0M2 15q3-4 6 0t6 0t6 0"/>',
  mountain: '<path d="m2 20 9-16 11 16H2Zm6-10 3 2 3-3"/>',
  bridge: '<path d="M2 17h20M3 20V7m18 13V7M3 9q9 7 18 0M7 12v5m5-4v4m5-5v5"/>',
  fishing: '<path d="m3 20 9-12c2.8-3.4 5.5-4.6 8.6-4.2L19 13"/><path d="M19 13v3.3a2.2 2.2 0 0 1-4.4 0l.2-1.2"/><circle cx="9.1" cy="15.9" r="1.6"/>',
  backpack: '<path d="M9 6V4.5a3 3 0 0 1 6 0V6M5 12a7 7 0 0 1 14 0v7.2a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z"/><path d="M8.4 20v-5.2h7.2V20M8.5 11h7"/>',
  fish: '<path d="M2.5 12C6 6.4 12 4.2 17.3 10l4.2-3v10l-4.2-3C11.8 19.6 6.2 17.6 2.5 12Z"/><circle cx="7" cy="11" r=".72" fill="currentColor" stroke="none"/><path d="M9 8.1c1.4 2.3 1.4 5.5 0 7.8"/>',
  sunset: '<path d="M12 3v3m-6.4 1.6 2.1 2.1m10.7-2.1-2.1 2.1M4 17h16M7 17a5 5 0 0 1 10 0M6 21h12"/>',
  camera: '<path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z"/><circle cx="12" cy="13" r="3.5"/>',
  sliders: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="18" r="2" fill="currentColor"/>',
  feather: '<path d="M4 21 17 8M7 17c-2-3-1-6 2-9 4-4 8-5 12-5 0 4-1 8-5 12-3 3-6 4-9 2Zm4-4h7m-4-3V5"/>',
  jumpArc: '<path d="M3 18c3-8 9-12 16-12m-4-3 5 3-3 5M3 21h6m6-2h4"/><path d="M11 12l2 2" stroke-opacity=".55"/>',
  boat: '<path d="m2 13 5 6h10l5-6-8 2-3-9-4 7-5 0Zm5 0 7 2m-2 4h.01M3 22q3-2 6 0m6 0q3-2 6 0"/>',
  lantern: '<path d="M10 3h4m-6 3h8l4 7-5 6H9l-5-6 4-7Zm2 13v3m4-3v3M10 7l-2 6 3 5m3-11 2 6-3 5"/>',
  sparkle: '<path d="M12 3c0 6 3 9 9 9-6 0-9 3-9 9 0-6-3-9-9-9 6 0 9-3 9-9ZM5 3v4M3 5h4m12 13v4m-2-2h4"/>',
  chime: '<path d="m4 7 8-4 8 4H4Zm3 2v7m5-7v10m5-10v7M5 16h4m1 3h4m1-3h4m-7 5v1"/>',
  campfire: '<path d="M12 3c2 5-1 7 3 9l2-4c5 6 2 11-5 11-5 0-8-3-7-7l3 2c-1-4 1-7 4-11Zm-7 18 3-1m11 1-3-1"/>',
  bottle: '<path d="m11 4 5 3m-6-1 5 3-2 3c0 2 2 4 0 7-1 2-3 2-5 1l-4-2c-2-1-2-3-1-5 2-3 5-2 6-4l1-3Zm-5 8 7 4"/>',
  waterDrop: '<path d="M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12Zm-3 12c0 1.6 1 2.7 2 3m9 2 2 1M2 21l2-1"/>',
  paw: '<path d="M7 16c3-5 7-5 10 0s-1 6-5 4c-4 2-8 1-5-4Z"/><ellipse cx="4.8" cy="10.8" rx="1.7" ry="2.4"/><ellipse cx="9.2" cy="6.7" rx="1.8" ry="2.5"/><ellipse cx="14.8" cy="6.7" rx="1.8" ry="2.5"/><ellipse cx="19.2" cy="10.8" rx="1.7" ry="2.4"/>',
  seat: '<path d="M5 21v-9m14 9v-9M3 16h18M5 12h14V6a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v6Zm4-7v7m6-7v7"/>',
  forage: '<path d="M4 12h16l-2 8H6l-2-8Zm3 0 4-8m6 8-4-8M9 15v2m3-2v2m3-2v2"/>',
};
export function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || "") +
    "</svg>"
  );
}
export function paintIcons(root = document) {
  root
    .querySelectorAll("[data-icon]")
    .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
}
