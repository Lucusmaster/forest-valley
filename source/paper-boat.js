import { bridgeX, bridgeZ, sites } from "./terrain.js";
import { segmented } from "./ui-controls.js";

export const boatSites = [
  { x: sites[1].x, z: sites[1].z, radius: 3.6 },
  { x: bridgeX - 6.5, z: bridgeZ + 3.2, radius: 3.4 }
];

export function offerCarryNote(input, note) {
  if (!note) return;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "填入刚才带进来的话";
  button.onclick = () => {
    if (input.readOnly) return;
    input.value = note;
    input.focus();
  };
  input.after(button);
  return button;
}

export function openPaperBoat(body, onSend, signal, petalAvailable = false, carryNote = "") {
  body.innerHTML = '<form class="paper-ritual"><label for="paper-message">写一件今天想先放下的小事（仅你可见，不会保存）</label><textarea id="paper-message" maxlength="60" rows="2" autocomplete="off" spellcheck="false"></textarea><div class="menu-buttons"><button class="primary" type="submit">放进溪水</button><button type="button">先不放了</button></div></form>';
  const form = body.firstElementChild;
  const input = form.querySelector("textarea");
  const buttons = [...form.querySelectorAll("button")];
  const fill = offerCarryNote(input, carryNote);
  if (fill) buttons.push(fill);
  let style;
  if (petalAvailable) {
    style = segmented("纸船样式", [["plain", "素纸船"], ["petal", "花瓣纸船"]]);
    input.after(style.element);
  }
  let timer;
  function clear() {
    clearTimeout(timer);
    input.value = "";
  }
  signal.addEventListener("abort", clear, { once: true });
  buttons[1].onclick = () => onSend(false);
  form.onsubmit = event => {
    event.preventDefault();
    if (input.readOnly) return;
    input.readOnly = true;
    const petal = style?.value === "petal";
    buttons.forEach(button => button.disabled = true);
    for (const button of style?.element.children || []) button.disabled = true;
    form.classList.add("folding");
    timer = setTimeout(() => {
      clear();
      if (!signal.aborted) onSend(petal ? "petal" : true);
    }, 500);
  };
}
