// Safe, auto-generated player names (adjective + noun + 2 digits), Xbox-style.
// No free-text names are accepted anywhere in the app.

export const ADJECTIVES = [
  'Bold', 'Brave', 'Breezy', 'Bright', 'Bubbly', 'Calm', 'Cheery', 'Clever',
  'Cosmic', 'Dapper', 'Daring', 'Dazzling', 'Dreamy', 'Eager', 'Fierce', 'Frosty',
  'Fuzzy', 'Gentle', 'Gigantic', 'Glowing', 'Gusty', 'Happy', 'Heroic', 'Honey',
  'Iron', 'Jolly', 'Kind', 'Lucky', 'Lunar', 'Mellow', 'Mighty', 'Misty',
  'Mystic', 'Nimble', 'Noble', 'Odd', 'Playful', 'Plucky', 'Proud', 'Quick',
  'Quiet', 'Rapid', 'Royal', 'Rustic', 'Sassy', 'Serene', 'Sharp', 'Shiny',
  'Silly', 'Sleek', 'Snappy', 'Snowy', 'Soft', 'Solar', 'Sparkly', 'Speedy',
  'Spry', 'Steady', 'Stellar', 'Sturdy', 'Sunny', 'Swift', 'Thrifty', 'Tidy',
  'Tiny', 'Tropical', 'Valiant', 'Velvet', 'Vivid', 'Wandering', 'Whimsical', 'Wild',
  'Wise', 'Witty', 'Zany', 'Zesty'
];

export const NOUNS = [
  'Axolotl', 'Badger', 'Beaver', 'Bison', 'Camel', 'Capybara', 'Cheetah', 'Crane',
  'Crow', 'Deer', 'Dingo', 'Dolphin', 'Duck', 'Eagle', 'Elephant', 'Elk',
  'Falcon', 'Ferret', 'Finch', 'Flamingo', 'Fox', 'Frog', 'Gecko', 'Giraffe',
  'Goose', 'Hare', 'Hedgehog', 'Heron', 'Hippo', 'Hummingbird', 'Ibex', 'Iguana',
  'Jaguar', 'Jellyfish', 'Kingfisher', 'Kiwi', 'Koala', 'Lemur', 'Leopard', 'Lion',
  'Llama', 'Lynx', 'Magpie', 'Manatee', 'Meerkat', 'Moose', 'Mouse', 'Narwhal',
  'Ocelot', 'Octopus', 'Orca', 'Osprey', 'Otter', 'Owl', 'Panda', 'Parrot',
  'Peacock', 'Pelican', 'Penguin', 'Platypus', 'Porcupine', 'Puffin', 'Quail', 'Quokka',
  'Rabbit', 'Raccoon', 'Raven', 'Robin', 'Seahorse', 'Seal', 'Shark', 'Sheep',
  'Skunk', 'Sloth', 'Squirrel', 'Stingray', 'Swan', 'Tiger', 'Toucan', 'Turtle',
  'Walrus', 'Wolf', 'Wombat', 'Yak', 'Zebra'
];

const ADJECTIVE_SET = new Set(ADJECTIVES);
const NOUN_SET = new Set(NOUNS);
const NAME_PATTERN = /^([A-Z][a-z]+)([A-Z][a-z]+)(\d{2})$/;

export function generateName(random = Math.random) {
  const adj = ADJECTIVES[Math.floor(random() * ADJECTIVES.length) % ADJECTIVES.length];
  const noun = NOUNS[Math.floor(random() * NOUNS.length) % NOUNS.length];
  const num = 10 + (Math.floor(random() * 90) % 90);
  return `${adj}${noun}${num}`;
}

export function isValidName(name) {
  if (typeof name !== 'string' || name.length > 32) return false;
  const match = NAME_PATTERN.exec(name);
  if (!match) return false;
  return ADJECTIVE_SET.has(match[1]) && NOUN_SET.has(match[2]);
}

export function sanitizeName(name, random = Math.random) {
  return isValidName(name) ? name : generateName(random);
}
