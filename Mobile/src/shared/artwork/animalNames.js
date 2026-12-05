const keys = Object.freeze({
  'Anonymous Fox': 'chat.fox',
  'Anonymous Panda': 'chat.panda',
  'Anonymous Cat': 'chat.animalCat',
  'Anonymous Bear': 'chat.animalBear',
  'Anonymous Owl': 'chat.animalOwl',
  'Anonymous Koala': 'chat.animalKoala',
  'Anonymous Bunny': 'chat.animalBunny',
  'Anonymous Hamster': 'chat.animalHamster',
  'Anonymous Penguin': 'chat.animalPenguin',
  'Anonymous Shiba': 'chat.animalShiba',
  'Anonymous Raccoon': 'chat.animalRaccoon',
  'Anonymous Red Panda': 'chat.animalRedPanda',
  'Anonymous Capybara': 'chat.animalCapybara',
});

export const anonymousAnimal = value =>
  typeof value === 'string' && Object.hasOwn(keys, value) ? value : undefined;

export const animalNameKey = value =>
  anonymousAnimal(value) ? keys[value] : 'chat.anonymous';
