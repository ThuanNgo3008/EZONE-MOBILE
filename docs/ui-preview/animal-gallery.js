/* External artwork review only; never changes production identity assignment. */
(() => {
  'use strict';
  const choice = document.querySelector('#animal-choice');
  const expression = document.querySelector('#animal-expression');
  const gallery = document.querySelector('#animal-gallery');
  const preview = document.querySelector('#animal-art-preview');
  const scales = document.querySelector('#animal-art-scales');
  const info = document.querySelector('#animal-art-info');
  const source = document.querySelector('#animal-art-source');
  const comparisonSize = document.querySelector('#animal-comparison-size');
  const family = document.querySelector('#animal-family-grid');
  document.querySelector('#animal-art-coverage').textContent = '8 illustrations: 2 production-assigned, 6 future concepts';
  for (const [category, label] of [['production', 'Production-assigned'], ['concept', 'Future design concepts']]) {
    const group = document.createElement('optgroup'); group.label = label;
    for (const entry of EZoneArtwork.entries.filter(item => item.category === category)) {
      group.append(new Option(entry.species, entry.id));
    }
    choice.append(group);
  }
  function renderComparison() {
    const size = Number(comparisonSize.value);
    if (![36, 55, 104].includes(size)) return;
    family.replaceChildren();
    for (const entry of EZoneArtwork.entries) {
      const figure = document.createElement('figure');
      const art = document.createElement('span');
      art.style.width = `${size}px`; art.style.height = `${size}px`;
      art.setAttribute('aria-hidden', 'true'); art.innerHTML = EZoneArtwork.render(entry.id);
      const caption = document.createElement('figcaption'); caption.textContent = entry.species;
      const category = document.createElement('small');
      category.textContent = entry.category === 'production' ? 'Production-assigned' : 'Future concept';
      caption.append(category); figure.append(art, caption); family.append(figure);
    }
  }
  function render() {
    const entry = EZoneArtwork.get(choice.value);
    preview.replaceChildren(); scales.replaceChildren();
    if (!entry) {
      info.textContent = 'No reviewed artwork exists for this selection.'; source.hidden = true; return;
    }
    gallery.classList.toggle('gallery-waiting', expression.value === 'waiting');
    preview.innerHTML = EZoneArtwork.render(entry.id);
    for (const size of [36, 55, 104]) {
      const sample = document.createElement('div'); sample.className = 'animal-size-example';
      const art = document.createElement('span'); art.setAttribute('aria-hidden', 'true');
      art.style.width = `${size}px`; art.style.height = `${size}px`;
      art.innerHTML = EZoneArtwork.render(entry.id);
      const label = document.createElement('small'); label.textContent = `${size} px`;
      sample.append(art, label); scales.append(sample);
    }
    info.textContent = entry.category === 'production'
      ? `${entry.role} uses ${entry.id}. Shared 120 × 120 vector canvas.`
      : `${entry.species} is a future artwork concept, with no backend identifier or room assignment. Shared 120 × 120 vector canvas.`;
    source.href = entry.asset; source.hidden = false;
  }
  choice.addEventListener('change', render);
  expression.addEventListener('change', render);
  comparisonSize.addEventListener('change', renderComparison);
  render(); renderComparison();
})();
