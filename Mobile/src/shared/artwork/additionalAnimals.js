// Original EZone profile avatars on the same 120-unit canvas as Fox and Panda.
const ink = '#32215f';
const fur = '#a184eb';
const light = '#e9ddfc';
const dark = '#7153bb';
const cream = '#f8efff';

const draw = (shapes, eyeY, mouthY, beak = false) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  ${shapes}
  <path d="M43 ${eyeY}v5m34-5v5" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
  ${beak ? '' : `<path fill="${ink}" d="M55 ${mouthY - 9}q5-4 10 0l-5 5Z"/>`}
  <path class="smile" d="M53 ${mouthY}q7 7 14 0" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>
  <path class="thinking-mouth" display="none" d="M56 ${
    mouthY + 2
  }h8" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>
</svg>`;

export const additionalAnimals = Object.freeze({
  'Anonymous Bunny': draw(
    `
    <path fill="${fur}" d="M35 53C24 37 25 8 37 8c10 0 16 23 17 41m12 0C67 30 73 8 83 8c12 0 13 29 2 45"/>
    <path fill="#d4baf5" d="M39 49C32 36 31 16 37 16c6 0 10 18 12 32m22 0c2-14 6-32 12-32 6 0 5 20-2 33"/>
    <path fill="${light}" d="M23 75c0-23 16-37 37-37s37 14 37 37c0 19-17 30-37 30S23 94 23 75Z"/>
    <path fill="${cream}" d="M51 83q9-7 18 0v10q-9 6-18 0Z"/>
    <path d="M24 76l12 2m-11 6 11-1m60-7-12 2m11 6-11-1" stroke="${dark}" stroke-width="2" stroke-linecap="round"/>
  `,
    62,
    84,
  ),
  'Anonymous Hamster': draw(
    `
    <circle cx="32" cy="34" r="15" fill="${dark}"/><circle cx="88" cy="34" r="15" fill="${dark}"/>
    <circle cx="32" cy="34" r="8" fill="#d3b5ed"/><circle cx="88" cy="34" r="8" fill="#d3b5ed"/>
    <path fill="${fur}" d="M60 24c21 0 34 11 37 30 7 7 10 14 10 24 0 18-17 26-47 26S13 96 13 78c0-10 3-17 10-24 3-19 16-30 37-30Z"/>
    <path fill="${cream}" d="M21 77c0-12 16-16 23-9l16 9 16-9c7-7 23-3 23 9 0 15-16 23-39 23s-39-8-39-23Z"/>
    <path d="M29 81h7m48 0h7" stroke="#c6a1e8" stroke-width="3" stroke-linecap="round"/>
  `,
    56,
    84,
  ),
  'Anonymous Penguin': draw(
    `
    <path fill="${dark}" d="M23 62q-14 7-11 26 3 7 13-2m72-24q14 7 11 26-3 7-13-2"/>
    <path fill="${fur}" d="M60 15c26 0 40 23 40 49 0 27-15 41-40 41S20 91 20 64c0-26 14-49 40-49Z"/>
    <path fill="${cream}" d="M30 64c0-21 17-30 30-18 13-12 30-3 30 18 0 20-11 34-30 34S30 84 30 64Z"/>
    <path fill="#bb7a54" d="M51 68q9-5 18 0l-9 10Z"/><path fill="#c58a60" d="M36 99q8-5 17 2l-4 6H31Zm48 0q-8-5-17 2l4 6h18Z"/>
  `,
    56,
    80,
    true,
  ),
  'Anonymous Shiba': draw(
    `
    <path fill="#b58ae1" d="M24 53Q17 21 28 14l28 23m8 0 28-23q11 7 4 39"/>
    <path fill="#e8cbf3" d="M31 40l-2-17 16 13m44 4 2-17-16 13"/>
    <path fill="#b58ae1" d="M19 68c0-25 20-38 41-38s41 13 41 38c0 21-18 34-41 34S19 89 19 68Z"/>
    <path fill="${cream}" d="M20 72c14 4 20-6 31 4l9 3 9-3c11-10 17 0 31-4-4 18-18 28-40 28S24 90 20 72Z"/>
    <path d="M38 49l7-2m30 0 7 2" stroke="${cream}" stroke-width="4" stroke-linecap="round"/>
  `,
    58,
    84,
  ),
  'Anonymous Raccoon': draw(
    `
    <path fill="${dark}" d="M27 52Q17 26 28 19q14-4 25 15m14 0q11-19 25-15 11 7 1 33"/>
    <path fill="${fur}" d="M60 29c26 0 43 18 43 41 0 10-7 19-18 22l-25 11-25-11c-11-3-18-12-18-22 0-23 17-41 43-41Z"/>
    <path fill="${light}" d="M23 68c4-22 25-25 37-12 12-13 33-10 37 12-3 16-21 26-37 30-16-4-34-14-37-30Z"/>
    <path fill="${dark}" d="M23 60q16-13 33 0-1 14-19 16l-18-6Zm74 0q-16-13-33 0 1 14 19 16l18-6Z"/>
    <circle cx="43" cy="63" r="7" fill="#d4c3f7"/><circle cx="77" cy="63" r="7" fill="#d4c3f7"/>
  `,
    59,
    86,
  ),
  'Anonymous Red Panda': draw(
    `
    <path fill="#a976ca" d="M23 55Q11 25 25 18q14-8 32 21m6 0q18-29 32-21 14 7 2 37"/>
    <path fill="#efd4ed" d="M28 42q-7-18 0-17 7-1 17 13m47 4q7-18 0-17-7-1-17 13"/>
    <path fill="#bd8ad6" d="M60 29c26 0 43 17 43 42 0 21-18 32-43 32S17 92 17 71c0-25 17-42 43-42Z"/>
    <path fill="#f9e8f4" d="M24 62q13 9 19 8l8 7q-21 14-28-5Zm72 0q-13 9-19 8l-8 7q21 14 28-5ZM44 83q16-12 32 0-2 13-16 13T44 83Z"/>
    <path d="M34 52q5-5 12-3m28 0q7-2 12 3" stroke="#f9e8f4" stroke-width="5" stroke-linecap="round"/>
  `,
    58,
    86,
  ),
  'Anonymous Capybara': draw(
    `
    <path fill="#9471b3" d="M34 43q-9-23 1-26 11-2 15 20m21 0q4-22 15-20 10 3 1 26"/>
    <path fill="#bb9bcf" d="M60 27c25 0 37 16 37 29v19c0 18-11 29-37 29S23 93 23 75V56c0-13 12-29 37-29Z"/>
    <path fill="#e0c6e4" d="M29 77c0-9 12-14 31-14s31 5 31 14v8c0 10-14 16-31 16s-31-6-31-16Z"/>
    <path d="M37 75l3 2m43-2-3 2" stroke="#9471b3" stroke-width="2.5" stroke-linecap="round"/>
  `,
    54,
    87,
  ),
});
