export function segmented(label, options, value = options[0]?.[0], onChange) {
  const element = document.createElement("div");
  element.className = "segmented";
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", label);
  let renderedOptions;
  const control = {
    element,
    get value() { return value; },
    set value(next) {
      value = next;
      for (const button of element.children) {
        button.setAttribute("aria-pressed", String(button.value === value));
      }
    },
    setOptions(items) {
      const signature = JSON.stringify(items);
      if (signature === renderedOptions) return;
      renderedOptions = signature;
      element.replaceChildren(...items.map(([id, name, available = true]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.value = id;
        button.textContent = name;
        button.disabled = !available;
        button.setAttribute("aria-pressed", String(id === value));
        button.onclick = () => {
          if (id === value) return;
          control.value = id;
          control.onchange?.();
        };
        return button;
      }));
    },
    onchange: onChange,
  };
  control.setOptions(options);
  return control;
}

let pickerId = 0;

export function popoverPicker(label, options) {
  const element = document.createElement("div");
  element.className = "valley-picker";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  const list = document.createElement("div");
  list.id = "valley-picker-" + ++pickerId;
  list.className = "picker-list";
  list.popover = "auto";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", label);
  trigger.setAttribute("aria-controls", list.id);
  const anchor = "--" + list.id;
  trigger.style.setProperty("anchor-name", anchor);
  list.style.setProperty("position-anchor", anchor);
  element.append(trigger, list);
  let value = options[0]?.[0];
  let renderedOptions;
  const control = {
    element,
    get value() { return value; },
    set value(next) {
      value = next;
      const selected = [...list.children].find(button => button.value === next);
      trigger.textContent = selected?.textContent || label;
      trigger.setAttribute("aria-label", label + " · " + trigger.textContent);
      for (const button of list.children) button.setAttribute("aria-selected", String(button === selected));
    },
    setOptions(items) {
      const signature = JSON.stringify(items);
      if (signature === renderedOptions) return;
      renderedOptions = signature;
      list.replaceChildren(...items.map(([id, name]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.value = id;
        button.tabIndex = -1;
        button.textContent = name;
        button.setAttribute("role", "option");
        button.onclick = () => {
          const changed = value !== id;
          control.value = id;
          control.close();
          trigger.focus();
          if (changed) control.onchange?.();
        };
        return button;
      }));
      control.value = value;
    },
    close() { if (list.matches(":popover-open")) list.hidePopover(); },
  };
  const open = () => {
    list.showPopover();
    (list.querySelector('[aria-selected="true"]') || list.firstElementChild)?.focus();
  };
  trigger.onclick = () => list.matches(":popover-open") ? control.close() : open();
  list.addEventListener("toggle", () => trigger.setAttribute("aria-expanded", String(list.matches(":popover-open"))));
  trigger.onkeydown = event => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    open();
  };
  list.onkeydown = event => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      control.close();
      trigger.focus();
      return;
    }
    const direction = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    const items = [...list.children];
    items[(items.indexOf(event.target) + direction + items.length) % items.length]?.focus();
  };
  control.setOptions(options);
  return control;
}
