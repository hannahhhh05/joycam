export type Product = { id: string; name: string; category: 'kitchen' | 'lighting' | 'bedroom'; price: number; stock: boolean; material: string; size: string; copy: string; art: Art; tint: string };
type Art = 'table-lamp' | 'pendant' | 'globe' | 'mug' | 'kettle' | 'bowl' | 'pillow' | 'blanket' | 'candle';

export const PRODUCTS: Product[] = [
  { id: 'harbour', name: 'Harbour table lamp', category: 'lighting', price: 62, stock: true, material: 'Ash, linen', size: '38 cm', copy: 'A small lamp with a linen shade for a desk or bedside.', art: 'table-lamp', tint: '#dfe7e2' },
  { id: 'stoneware', name: 'Stoneware mug', category: 'kitchen', price: 24, stock: true, material: 'Stoneware', size: '320 ml', copy: 'Glazed inside, bare clay outside. Dishwasher safe.', art: 'mug', tint: '#ece5db' },
  { id: 'dune', name: 'Dune wool throw', category: 'bedroom', price: 118, stock: true, material: 'Wool', size: '130 x 180 cm', copy: 'Heavy enough to stay put, woven in a loose twill.', art: 'blanket', tint: '#e9e3ea' },
  { id: 'moon', name: 'Moon globe lamp', category: 'lighting', price: 74, stock: true, material: 'Opal glass, brass', size: '24 cm', copy: 'An opal glass globe that gives an even, soft light.', art: 'globe', tint: '#e3e6ee' },
  { id: 'kettle', name: 'Pour-over kettle', category: 'kitchen', price: 86, stock: true, material: 'Steel, walnut', size: '900 ml', copy: 'A narrow spout for a slow, steady pour.', art: 'kettle', tint: '#e4e9e9' },
  { id: 'pillow', name: 'Linen pillowcase pair', category: 'bedroom', price: 48, stock: true, material: 'Washed linen', size: '50 x 75 cm', copy: 'Pre-washed, so it is soft from the first night.', art: 'pillow', tint: '#e8ebe0' },
  { id: 'arc', name: 'Arc desk lamp', category: 'lighting', price: 96, stock: true, material: 'Powder-coated steel', size: '52 cm', copy: 'An adjustable arm with a warm, focused light.', art: 'table-lamp', tint: '#efe4dd' },
  { id: 'bowl', name: 'Serving bowl', category: 'kitchen', price: 54, stock: true, material: 'Stoneware', size: '28 cm', copy: 'Wide and shallow, for salads or fruit.', art: 'bowl', tint: '#e0e6ea' },
  { id: 'pendant', name: 'Fold pendant', category: 'lighting', price: 132, stock: false, material: 'Pleated paper', size: '45 cm', copy: 'A pleated paper shade that ships flat.', art: 'pendant', tint: '#ece9df' },
  { id: 'bud', name: 'Bud night light', category: 'lighting', price: 38, stock: false, material: 'Porcelain', size: '12 cm', copy: 'A small porcelain light that dims by touch.', art: 'globe', tint: '#eee3e4' },
  { id: 'candle', name: 'Cedar candle', category: 'bedroom', price: 32, stock: true, material: 'Soy wax', size: '45 hours', copy: 'Cedar and black tea, in a reusable glass.', art: 'candle', tint: '#e2e8df' },
  { id: 'espresso', name: 'Espresso cup pair', category: 'kitchen', price: 36, stock: false, material: 'Porcelain', size: '80 ml', copy: 'Thin-walled cups that sit well in the hand.', art: 'mug', tint: '#e6e4ee' },
];

const ink = '#2c3330';
const shapes: Record<Art, React.ReactNode> = {
  'table-lamp': <><path d="M70 50h60l16 52H54z" fill="#fbf8f1" /><path d="M100 102v48" stroke={ink} strokeWidth="5" /><ellipse cx="100" cy="153" rx="28" ry="6" fill={ink} /></>,
  pendant: <><path d="M100 0v50" stroke={ink} strokeWidth="2.5" /><path d="M76 52h48l34 62H42z" fill="#fdfbf5" /><path d="M84 52 62 114M93 52l-9 62M107 52l9 62M116 52l22 62" stroke="#d8d1c0" strokeWidth="2" /></>,
  globe: <><circle cx="100" cy="88" r="44" fill="#fffdf8" /><path d="M78 132h44l6 20H72z" fill="#b98d4f" /></>,
  mug: <><path d="M62 66h62v66a14 14 0 0 1-14 14H76a14 14 0 0 1-14-14z" fill="#f8f4ec" /><path d="M124 82h10a16 16 0 0 1 0 34h-10" fill="none" stroke="#f8f4ec" strokeWidth="9" /><path d="M62 112h62v20a14 14 0 0 1-14 14H76a14 14 0 0 1-14-14z" fill="#b99c7c" /></>,
  kettle: <><path d="M66 82h62l10 64H56z" fill="#8d9896" /><path d="M58 128C34 124 42 84 26 78" fill="none" stroke="#8d9896" strokeWidth="7" /><path d="M128 90c34-6 36 40 8 44" fill="none" stroke="#6b4a34" strokeWidth="9" /><path d="M74 82q23-18 46 0z" fill={ink} /></>,
  bowl: <><path d="M36 82h128c0 40-28 62-64 62S36 122 36 82z" fill="#fbfaf6" /><ellipse cx="100" cy="82" rx="64" ry="13" fill="#c8cfcd" /></>,
  pillow: <><path d="M42 64q58-14 116 0 9 34 0 68-58 14-116 0-9-34 0-68z" fill="#fcfcf7" /><path d="M58 76q42-9 84 0" fill="none" stroke="#d5d9c9" strokeWidth="3" /></>,
  blanket: <><path d="M44 62h112v78H44z" fill="#a896ac" /><path d="M44 82h112M44 101h112M44 120h112" stroke="#c9bccc" strokeWidth="5" /><path d="M50 140v11M66 140v11M82 140v11M98 140v11M114 140v11M130 140v11M146 140v11" stroke="#a896ac" strokeWidth="3" /></>,
  candle: <><rect x="68" y="72" width="64" height="76" rx="7" fill="#fbfaf4" /><path d="M68 100h64v28H68z" fill="#647a68" /><path d="M100 72V60" stroke={ink} strokeWidth="3" /><path d="M100 38q11 13 0 23-11-10 0-23z" fill="#e0a244" /></>,
};

export function ProductArt({ product }: { product: Product }) {
  return (
    <svg viewBox="0 0 200 180" role="img" aria-label={product.name} style={{ background: product.tint, display: 'block', width: '100%' }}>
      {shapes[product.art]}
    </svg>
  );
}
