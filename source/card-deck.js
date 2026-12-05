export const cardDeck = [
  {"id": "l6-01", "name": "天灯", "serial": "001/006", "rarity": "hidden", "tier": 6, "tierName": "暖光", "family": "溪谷风物", "edgeColor": "#bfe9ff", "line": "可以放下一点重量。", "reading": "把一盏灯留给夜空。"},
  {"id": "l5-01", "name": "山风", "serial": "002/006", "rarity": "secret", "tier": 5, "tierName": "松影", "family": "溪谷风物", "edgeColor": "#e3b49c", "line": "停一停，听风穿过山谷。", "reading": "等肩膀轻一些，再往前走。"},
  {"id": "l4-01", "name": "溪石", "serial": "003/006", "rarity": "ultra", "tier": 4, "tierName": "浅滩", "family": "溪谷风物", "edgeColor": "#caa85c", "line": "水绕过石头，也能抵达远方。", "reading": "慢一点也走得下去。"},
  {"id": "l3-01", "name": "纸船", "serial": "004/006", "rarity": "holo", "tier": 3, "tierName": "微波", "family": "溪谷风物", "edgeColor": "#6d8ad6", "line": "让一件没想好的事先漂一会儿。", "reading": "今天可以把它写在纸上。"},
  {"id": "l2-01", "name": "木桥", "serial": "005/006", "rarity": "rare", "tier": 2, "tierName": "溪岸", "family": "溪谷风物", "edgeColor": "#6fb9a0", "line": "桥的这一头，也可以歇脚。", "reading": "脚下有木板，耳边有水声。"},
  {"id": "l1-01", "name": "松果", "serial": "006/006", "rarity": "common", "tier": 1, "tierName": "篝火", "family": "溪谷风物", "edgeColor": "#d4aa75", "line": "收起今天找到的一件小小的东西。", "reading": "等天冷了，再想起这阵火光。"},
];

const byId = new Map(cardDeck.map(card => [card.id, card]));
export const cardById = id => byId.get(id);
export const cleanOwnedCardIds = ids => Array.isArray(ids) ? [...new Set(ids.filter(id => byId.has(id)))] : [];

export function drawWindCard(ownedCardIds, rand = Math.random) {
  const owned = cleanOwnedCardIds(ownedCardIds);
  const pool = owned.length ? owned.map(cardById) : cardDeck;
  return pool[Math.floor(rand() * pool.length)];
}

const showcase = ["l6-01", "l5-01", "l4-01", "l3-01", "l2-01", "l1-01"].map(cardById);

export function resolveStandCards(ownedIds, featuredId, featuredCard) {
  const owned = cleanOwnedCardIds(ownedIds).map(cardById).sort((a, b) => b.tier - a.tier);
  const hero = cardById(featuredId) ?? cardById(featuredCard?.id) ?? owned[0] ?? showcase[0];
  return [...new Set([hero, ...owned, ...showcase])].slice(0, 5);
}
