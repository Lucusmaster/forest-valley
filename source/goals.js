import { fishSpecies } from "./fishing.js";
import { materials, recipes } from "./forage-camp.js";
import { findMapTarget } from "./map-targets.js";
import { residents } from "./residents.js";
import { localDay } from "./valley-date.js";

const residentGoals = {
  "turtle-1": ["拨响林脊竹铃", "到了风口，面向竹铃轻拨一下。"],
  "turtle-2": ["拍一张溪谷风景", "用右上角相机留影，地点随你。", "site", "overlook"],
  "turtle-3": ["把两块漂流木交给阿砚", "带上漂流木，再和阿砚说说话。"],
  "fox-2": ["制作松果喂鸟器", "在营地手作台选择松果喂鸟器。"],
  "fox-3": ["在观景石上坐一会儿", "坐下歇一会儿，听听山风。"],
  "otter-1": ["钓一条溪鱼", "等浮漂下沉，再提竿。"],
  "otter-2": ["把两块微光萤石交给阿木", "带上萤石，再和阿木说说话。"],
  "otter-3": ["放一只纸船或河灯", "去溪边的纸船点，把它交给水。"],
};

function forageGoal(goal, game, costs) {
  const { inventory } = game.save.data;
  const [material, needed] = Object.entries(costs).find(([id, amount]) =>
    (inventory.materials[id] || 0) < amount) ?? [];
  if (!material) return goal;
  const points = game.scene.forageCamp.points;
  let closest = null, distance = Infinity;
  for (const point of points) {
    if (point.material !== material || inventory.pickedIds.includes(point.id)) continue;
    const next = Math.hypot(game.x - point.x, game.z - point.z);
    if (next < distance) {
      closest = point;
      distance = next;
    }
  }
  return {
    ...goal,
    hint: `拾取${materials[material]} ${inventory.materials[material] || 0}/${needed}${!closest && points.length ? " · 今日已拾完" : ""}`,
    target: closest ? { ...closest, kind: "forage", id: inventory.dailyForageDate + ":" + closest.id } : null,
  };
}

export function currentGoal(game) {
  const data = game.save.data;
  const map = (kind, id) => findMapTarget(kind, id, data, game.scene.residentPositions);
  if (data.welcomeGuide) {
    if (!(data.affinity.turtle > 0 || data.quests["turtle-chat"])) {
      return { id: "welcome-greet", label: "初到溪谷 · 1/4", title: "去和阿砚打个招呼",
        hint: "靠近并面向阿砚，轻声问候。", target: map("resident", "turtle") };
    }
    if (!fishSpecies.some(fish => data.codex[fish.id]?.stage > 0)) {
      return { id: "welcome-fish", label: "初到溪谷 · 2/4", title: "钓起第一条溪鱼",
        hint: "到芦岸钓台抛竿，浮漂下沉再提竿。", target: map("fishing", "reeds") };
    }
    if (!data.inventory.crafted.length) {
      return forageGoal({ id: "welcome-craft", label: "初到溪谷 · 3/4", title: "做一件营地手作",
        hint: "在营地手作台制作花瓣纸船纸。", target: map("activity", "workbench") }, game, recipes["petal-boat"][1]);
    }
    if (!data.zoneProgress.skyLanternsSent && !data.codex["sky-lantern-glow"]?.stage) {
      return { id: "welcome-lantern", label: "初到溪谷 · 4/4", title: "在观景坡放一盏天灯",
        hint: "到天灯点后，可以留白直接放飞。", target: map("ritual", "sky-lantern") };
    }
  }

  let id = null, newest = -1;
  for (const key of Object.keys(residentGoals)) {
    const quest = data.quests[key];
    if (quest?.status !== "active") continue;
    if (data.navTarget?.goal === key || data.navTarget?.kind === "quest" && data.navTarget.id === key) {
      id = key;
      break;
    }
    if ((quest.at || 0) > newest) {
      id = key;
      newest = quest.at || 0;
    }
  }
  if (!id) return null;
  const [title, hint, kind = "quest", targetId = id] = residentGoals[id];
  const resident = id.split("-")[0];
  const goal = { id, label: residents[resident].name + "的委托", title, hint, target: map(kind, targetId) };
  const costs = {
    "turtle-3": { driftwood: 2 },
    "otter-2": { fluorite: 2 },
    "fox-2": recipes["pinecone-feeder"][1],
  }[id];
  return costs ? forageGoal(goal, game, costs) : goal;
}

export function goalRouteIsCurrent(nav, goal, data, today) {
  if (nav.goal !== goal?.id) return false;
  if (nav.kind !== "forage") return true;
  today ??= localDay();
  return nav.id.startsWith(today + ":") &&
    (data.inventory.dailyForageDate !== today || !data.inventory.pickedIds.includes(nav.id.split(":")[1]));
}

export class GoalHud {
  constructor(game) {
    this.game = game;
    this.goalCard = document.querySelector("#goal-card");
    this.goalToggle = document.querySelector("#goal-toggle");
    this.goalFollow = document.querySelector("#goal-follow");
    this.goalDetails = document.querySelector("#goal-details");
    this.goalLabel = document.querySelector("#goal-label");
    this.goalTitle = document.querySelector("#goal-title");
    this.goalHint = document.querySelector("#goal-hint");
    this.goalStatus = document.querySelector("#goal-status");
    this.goalRefreshAt = 0;
    this.goalFollow.addEventListener("click", () => this.follow(), { signal: game.controller.signal });
    this.goalToggle.addEventListener("click", () => {
      const data = game.save.data;
      data.goalCollapsed = !data.goalCollapsed;
      game.save.schedule();
      this.update(true);
    }, { signal: game.controller.signal });
  }
  update(force = false) {
    const { game } = this;
    if (!force && game.time < this.goalRefreshAt) return;
    this.goalRefreshAt = game.time + .25;
    const data = game.save.data;
    const goal = currentGoal(game);
    const nav = data.navTarget;
    const following = Boolean(nav?.goal && goalRouteIsCurrent(nav, goal, data));
    if (nav?.goal && !following) game.setNavTarget(null);
    this.goalCard.hidden = !goal;
    const collapsed = data.goalCollapsed;
    if (this.goalDetails.hidden !== collapsed) {
      this.goalDetails.hidden = collapsed;
      this.goalToggle.textContent = collapsed ? "+" : "−";
      this.goalToggle.setAttribute("aria-expanded", String(!collapsed));
      this.goalToggle.setAttribute("aria-label", collapsed ? "展开当前目标" : "收起当前目标");
    }
    this.goalFollow.setAttribute("aria-pressed", String(following));
    this.goalFollow.disabled = !goal?.target && !following;
    if (goal && this.goalTitle.textContent !== goal.title) this.goalTitle.textContent = goal.title;
    if (goal && this.goalHint.textContent !== goal.hint) {
      this.goalHint.textContent = goal.hint;
      this.goalFollow.title = goal.hint;
    }
    const label = collapsed ? "当前目标" : goal?.label ?? "当前目标";
    if (this.goalLabel.textContent !== label) this.goalLabel.textContent = label;
    if (this.goalAccount === data.accountId && goal?.id !== this.goalId) {
      const finishedWelcome = this.goalId === "welcome-lantern" && !goal?.id.startsWith("welcome-");
      this.goalStatus.textContent = [
        finishedWelcome ? "初到溪谷引导已完成。" : "",
        goal ? `当前目标是${goal.title}` : "",
      ].join("");
    }
    this.goalAccount = data.accountId;
    this.goalId = goal?.id;
  }
  follow() {
    const { game } = this;
    if (!game.running || game.dialog.open || game.instrument.active ||
        game.cardPicker.active || game.companionFocus.session) return;
    const goal = currentGoal(game);
    if (!goal) return;
    const nav = game.save.data.navTarget;
    if (nav?.goal && goalRouteIsCurrent(nav, goal, game.save.data)) {
      game.setNavTarget(null);
    } else if (goal.target) {
      game.setNavTarget({ ...goal.target, goal: goal.id });
    }
    game.wakeHud();
    this.update(true);
  }
}
