import { segmented } from "./ui-controls.js";

export const constellations = [
  { id: "egret", name: "白鹭座", stars: [[.19,.66],[.34,.48],[.52,.63],[.61,.33],[.76,.24]], story: "白鹭从水边起飞时，最后一滴水跟着它升起来。到了天上，那滴水留在了翅尖。" },
  { id: "boat", name: "纸船座", stars: [[.14,.55],[.33,.73],[.67,.73],[.86,.55],[.57,.55],[.46,.24],[.32,.55]], story: "有一只纸船顺水到了看不见的地方。抬头的人说，它把河道接到夜空里了。" },
  { id: "chime", name: "竹铃座", stars: [[.49,.12],[.49,.34],[.27,.48],[.25,.71],[.46,.77],[.71,.67],[.68,.47],[.49,.34 + .18]], story: "最轻的那声铃响落到了星星之间。山里静下来的时候，好像还能听见它。" }
];

export function openConstellations(container, save) {
  const selector = segmented("选择溪谷星座", constellations.map(star => [star.id, star.name]));
  const chart = document.createElement("div");
  chart.className = "star-chart";
  const status = document.createElement("p");
  status.setAttribute("aria-live", "polite");
  container.append(selector.element, chart, status);
  function show() {
    chart.replaceChildren();
    const shape = constellations.find(item => item.id === selector.value);
    let index = 0;
    status.textContent = save.data.stats.constellations.includes(shape.id) ? shape.story : "轻触闪亮的星星，按顺序连起它们。";
    const points = shape.stars.map(([x, y], i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chart-star";
      button.style.left = x * 100 + "%";
      button.style.top = y * 100 + "%";
      button.textContent = "✦";
      button.setAttribute("aria-label", "第 " + (i + 1) + " 颗星");
      button.disabled = i !== 0;
      button.onclick = () => {
        button.dataset.lit = "true";
        button.disabled = true;
        if (i) {
          const [ax, ay] = shape.stars[i - 1];
          const rect = chart.getBoundingClientRect();
          const dx = (x - ax) * rect.width, dy = (y - ay) * rect.height;
          const line = document.createElement("i");
          line.className = "star-line";
          line.style.cssText = "left:" + ax * 100 + "%;top:" + ay * 100 + "%;width:" + Math.hypot(dx,dy) + "px;transform:rotate(" + Math.atan2(dy,dx) + "rad)";
          chart.prepend(line);
        }
        index++;
        if (points[index]) {
          points[index].disabled = false;
          points[index].focus();
          return;
        }
        const unlocked = save.data.stats.constellations;
        if (!unlocked.includes(shape.id)) { unlocked.push(shape.id); save.schedule(); }
        status.textContent = shape.story;
      };
      chart.append(button);
      return button;
    });
  }
  selector.onchange = show;
  show();
}

export function skipCount(crafted, random = Math.random) {
  return crafted ? 4 + Math.floor(random() * 6) : 2 + Math.floor(random() * 5);
}
