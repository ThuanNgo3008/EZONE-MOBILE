/* Dependency-free authoring/check helper. Reads backend source; writes only the
   ready-to-open prototype bundle beside this file when --build is explicit. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const entries = [
  {id: 'Anonymous Fox', species: 'Fox', role: 'User1', asset: 'assets/animals/anonymous-fox.svg'},
  {id: 'Anonymous Panda', species: 'Panda', role: 'User2', asset: 'assets/animals/anonymous-panda.svg'}
];
// Design-only keys deliberately cannot be mistaken for backend nickname IDs.
const concepts = ['Rabbit','Owl','Cat','Bear','Koala','Deer'].map(species => ({
  id: `concept:${species.toLowerCase()}`, species, category: 'concept',
  asset: `assets/animals/concept-${species.toLowerCase()}.svg`
}));
const backend = path.resolve(__dirname, '../../Backend/WebChatEIU');
const reservation = fs.readFileSync(path.join(backend, 'Services/FirebaseMatchReservationService.cs'), 'utf8');
const controller = fs.readFileSync(path.join(backend, 'Controllers/FirebaseChatRoomsController.cs'), 'utf8');
const assignments = [...reservation.matchAll(/User([12])Nickname\s*=\s*"([^"]+)"/g)].map(match => ({role: `User${match[1]}`, id: match[2]}));
assert.deepEqual(assignments, entries.map(({role,id}) => ({role,id})), 'Backend matching assignments changed. Review the authoritative animal set before updating artwork.');
assert.match(controller, /PartnerNickname\s*=\s*isUser1\s*\?\s*"Anonymous Panda"\s*:\s*"Anonymous Fox"/, 'Room-list role mapping changed.');

// Inspect current application C# literals too, rather than assuming the two
// previously known identifiers are still the whole source-defined set.
const backendIds = new Set();
function scan(directory) {
  for (const entry of fs.readdirSync(directory, {withFileTypes:true})) {
    if (['bin','obj'].includes(entry.name)) continue;
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) scan(file);
    else if (entry.name.endsWith('.cs')) {
      for (const match of fs.readFileSync(file,'utf8').matchAll(/"(Anonymous [A-Za-z][A-Za-z ]*)"/g)) backendIds.add(match[1]);
    }
  }
}
scan(backend);
assert.deepEqual([...backendIds].sort(), entries.map(entry => entry.id).sort(), 'Unreviewed backend anonymous identifier found; do not invent an animal or use a fallback.');
const catalog = [...entries.map(entry => ({...entry, category:'production'})), ...concepts];
assert.equal(new Set(catalog.map(entry => entry.id)).size, catalog.length);
assert.equal(new Set(catalog.map(entry => entry.asset)).size, catalog.length, 'Each animal must own distinct artwork.');
assert.equal(catalog.length, 8);
const artworks = catalog.map(entry => {
  const svg = fs.readFileSync(path.join(__dirname, entry.asset),'utf8').trim();
  assert(svg.includes(`aria-label="${entry.category === 'production' ? entry.id : entry.species + ' artwork concept'}"`));
  assert(svg.includes(`class="character animal ${entry.species.toLowerCase()}"`));
  assert(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert(svg.includes('viewBox="0 0 120 120"'));
  assert(svg.includes('M42 57v5M78 57v5'), 'Shared eye placement drifted.');
  assert(svg.includes('M50 85q10 9 20 0'), 'Shared face proportions drifted.');
  if (entry.species === 'Fox') {
    assert(svg.includes('m25 49-4-33 29 19'), 'Fox pointed-ear silhouette is missing.');
    assert(!svg.includes('panda-dark'), 'Panda artwork was assigned to Fox.');
  } else if (entry.species === 'Panda') {
    assert(svg.includes('cx="28" cy="30" r="16"') && svg.includes('cx="92" cy="30" r="16"'), 'Panda round ears are missing.');
    assert(svg.includes('cx="42" cy="59" rx="13" ry="16"') && svg.includes('cx="78" cy="59" rx="13" ry="16"'), 'Panda eye patches are missing.');
    assert(!svg.includes('fox-fill'), 'Fox artwork was assigned to Panda.');
  }
  if (entry.category === 'concept') {
    assert(entry.id.startsWith('concept:') && !entry.role, 'Concepts must not have backend room-role assignments.');
    assert(!backendIds.has(entry.id), 'Concept ID collided with a backend identifier.');
  }
  assert(svg.includes('class="smile"') && svg.includes('class="thinking-mouth" display="none"'), 'Both shared expressions are required.');
  assert(!/<script|foreignObject|<image|\bon\w+\s*=|(?:href|src)\s*=/i.test(svg), 'SVG must be self-contained vector artwork.');
  return {...entry, svg};
});
const output = `/* Generated from the portable SVG master assets. Run node build-animal-artwork.cjs --check. */
(() => {
  'use strict';
  const artworkEntries = Object.freeze(${JSON.stringify(artworks,null,2)}.map(entry => Object.freeze(entry)));
  const artwork = new Map(artworkEntries.map(entry => [entry.id, entry]));
  window.EZoneArtwork = Object.freeze({
    entries: artworkEntries,
    get(key) { return artwork.get(key); },
    render(key) {
      const entry = artwork.get(key);
      if (!entry) throw new RangeError('Unsupported artwork key: ' + key);
      return entry.svg;
    }
  });
  const production = Object.freeze(artworkEntries.filter(entry => entry.category === 'production'));
  const backendRegistry = new Map(production.map(entry => [entry.id, entry]));
  const roles = Object.freeze(Object.fromEntries(production.map(entry => [entry.role, entry.id])));
  window.EZoneAnimals = Object.freeze({
    entries: production,
    get(identifier) { return backendRegistry.get(identifier); },
    render(identifier) {
      const entry = backendRegistry.get(identifier);
      if (!entry) throw new RangeError('Unsupported anonymous animal identifier: ' + identifier);
      return entry.svg;
    },
    identifierForRole(role) {
      if (!Object.hasOwn(roles, role)) throw new RangeError('Unsupported participant role: ' + role);
      return roles[role];
    }
  });
})();
`;
const bundle = path.join(__dirname, 'animal-artwork.js');
assert(process.argv.length <= 3 && (!process.argv[2] || ['--build','--check'].includes(process.argv[2])), 'Use --build or --check.');
if (process.argv.includes('--build')) fs.writeFileSync(bundle, output);
else assert.equal(fs.readFileSync(bundle,'utf8'), output, 'Artwork bundle differs from its SVG masters; run --build after reviewing the changes.');
console.log(`Verified production coverage ${entries.length}/${backendIds.size}; future concepts ${concepts.length} (no backend assignments); total artwork ${artworks.length}/8. Shared proportions, expressions, exact role mapping, self-contained SVGs and bundle parity passed. Missing artwork: 0.`);
