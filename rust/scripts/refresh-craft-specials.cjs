'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = process.argv[2];
if (!source) throw Error('Pass the directory containing RePoE base_items.json, mods.json and uniques.json');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const bases = read(path.join(source, 'base_items.json'));
const raw = Object.entries(read(path.join(source, 'mods.json')));
const modsById = new Map(raw);
const uniques = Object.values(read(path.join(source, 'uniques.json')));
const directory = path.resolve(__dirname, '../src/craft-data');
const classes = read(path.join(directory, 'craft-index.json')).classes;
const lords = { ulaman_mod: 'Ulaman', amanamu_mod: 'Amanamu', kurgal_mod: 'Kurgal' };
const advanced = raw.filter(([, mod]) => mod.text && (
  mod.domain === 'desecrated' && ['prefix', 'suffix'].includes(mod.generation_type)
  || mod.domain === 'item' && mod.generation_type === 'corrupted'
));

for (const itemClass of classes) {
  const file = path.join(directory, 'craft-' + itemClass.id + '.json');
  const data = read(file);
  const known = new Map(data.mods.map((mod, index) => [mod.id + ':' + mod.w, index]));
  const classPage = path.join(source, itemClass.en.replaceAll(' ', '_') + '.html');
  const uniqueBases = new Map();
  if (fs.existsSync(classPage)) {
    const decode = text => text.replace(/&#(x?[\da-f]+);|&(amp|quot|apos|lt|gt);/gi, (_, reference, name) =>
      reference ? String.fromCodePoint(reference[0].toLowerCase() === 'x' ? parseInt(reference.slice(1),16) : Number(reference))
      : ({ amp:'&', quot:'"', apos:"'", lt:'<', gt:'>' })[name.toLowerCase()]);
    const html = fs.readFileSync(classPage,'utf8');
    for (const match of html.matchAll(/<span class="uniqueName">([^<]+)<\/span>\s*<span class="uniqueTypeLine">([^<]+)<\/span>/g)) {
      const [name, base] = match.slice(1).map(text => decode(text.trim()));
      if (!uniqueBases.has(base)) uniqueBases.set(base, new Set());
      uniqueBases.get(base).add(name);
    }
  }
  let abyss = 0;
  let corruption = 0;
  for (const base of data.bases) {
    const sourceBase = bases[base.pool];
    if (!sourceBase) continue;
    base.uniques = [...(uniqueBases.get(base.n) || [])].sort();
    const pool = data.pools[base.pool];
    const tags = new Set(sourceBase.tags);
    if (itemClass.id === 'waystone') {
      // RePoE's tier tags provide the spawn weight for waystone modifiers.
      for (const affix of ['p', 's']) {
        pool[affix] = pool[affix].map(index => {
          const mod = data.mods[index];
          const weight = modsById.get(mod.id)?.spawn_weights.find(entry => tags.has(entry.tag))?.weight;
          if (!(weight > 0) || mod.w === weight) return index;
          const key = mod.id + ':' + weight;
          if (!known.has(key)) {
            known.set(key, data.mods.length);
            data.mods.push({ ...mod, w: weight });
          }
          return known.get(key);
        });
      }
      pool.incomplete = [...pool.p, ...pool.s].some(index => !(data.mods[index].w > 0));
    }
    pool.ab = { p: [], s: [] };
    pool.cor = [];
    for (const [id, mod] of advanced) {
      const weight = mod.spawn_weights.find(entry => tags.has(entry.tag))?.weight;
      if (!(weight > 0)) continue;
      const side = { prefix: 'p', suffix: 's' }[mod.generation_type] || 'c';
      const identity = id + ':' + weight;
      if (!known.has(identity)) {
        known.set(identity, data.mods.length);
        const lord = mod.implicit_tags.map(tag => lords[tag]).find(Boolean);
        data.mods.push({id, n:mod.name, g:side, l:mod.required_level,
          gr:mod.groups[0] || id, ty:mod.type, tg:mod.implicit_tags, t:mod.text, w:weight,
          ...(lord ? {ab:lord} : {})});
      }
      const index = known.get(identity);
      if (side === 'c') {
        pool.cor.push(index);
        corruption++;
      } else {
        pool.ab[side].push(index);
        abyss++;
      }
    }
  }
  const sample = bases[data.bases[0]?.pool];
  data.class_uniques = [...new Set(uniques
    .filter(unique => unique.item_class === sample?.item_class && !unique.is_alternate_art)
    .map(unique => unique.name))].sort();
  fs.writeFileSync(file, JSON.stringify(data));
  console.log(itemClass.id, { abyss, corruption });
}
