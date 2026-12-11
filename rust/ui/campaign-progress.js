'use strict';
// Client.txt'deki boss/NPC konuşmalarından bölgedeki adım ilerlemesini çıkarır.
// "Speak to / Free X" adımı X konuşunca biter; "Kill / Fight X" X konuşunca aktif olur
// (boss dövüş başında da konuşur), sonraki bir adım eşleşince biter. Eşleşen en ileri adımdan
// önceki zorunlu adımlar tamamlanmış sayılır.
window.campaignProgress = (steps, speakers) => {
  const result = { done: new Set(), active: -1 };
  if (!speakers?.length) return result;
  const heard = name => speakers.some(s => s === name || s.startsWith(name + ' ') || s.startsWith(name + ',') || s.endsWith(' ' + name) || s.includes(' ' + name + ','));
  let last = -1, lastKill = false;
  steps.forEach((step, index) => {
    const text = String(step.en || '').replace(/\[\[|\]\]/g, '').split(' — ')[0].replace(/^After [^:]+:\s*/, '');
    for (const part of text.split(' -> ')) {
      const m = part.match(/^\s*(Kill|Fight|Defeat|Speak to|Free)\s+([^()]+)/);
      if (!m) continue;
      const names = m[2].split(/\s*(?:&|,| and )\s*/).map(n => n.trim()).filter(n => n.length > 2);
      if (!names.some(heard)) continue;
      const kill = /^(Kill|Fight|Defeat)$/.test(m[1]);
      if (!kill) result.done.add(index);
      if (index >= last) { last = index; lastKill = kill && !result.done.has(index); }
    }
  });
  if (last < 0) return result;
  steps.forEach((step, index) => { if (index < last && !step.optional) result.done.add(index); });
  if (lastKill) result.active = last;
  else result.active = steps.findIndex((step, index) => index > last && !step.optional && !result.done.has(index));
  return result;
};
