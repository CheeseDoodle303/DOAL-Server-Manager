/// <reference types="vite/client" />

import sword from './assets/inventory/sword.png';
import axe from './assets/inventory/axe.png';
import bow from './assets/inventory/bow.png';
import helmet from './assets/inventory/helmet.png';
import armor from './assets/inventory/chest-armor.png';
import boots from './assets/inventory/boots.png';
import book from './assets/inventory/spell-book.png';
import bread from './assets/inventory/bread.png';

const specificIcons = import.meta.glob<string>('./assets/inventory/item-sprites/*.png', {
  eager: true, import: 'default', query: '?url',
});

const variants = [
  [/_sword$/, sword], [/_axe$/, axe], [/_helmet$/, helmet],
  [/_chestplate$/, armor], [/_boots$/, boots],
] as const;
const items = new Map([
  ['bow', bow], ['crossbow', bow], ['book', book], ['enchanted_book', book], ['bread', bread],
]);

export function inventoryIcon(id: string) {
  const key = id.toLowerCase().replace(/^minecraft:/, '');
  if (key.includes(':')) return undefined;
  return specificIcons['./assets/inventory/item-sprites/' + key + '.png'] ??
    items.get(key) ?? variants.find(([pattern]) => pattern.test(key))?.[1];
}
