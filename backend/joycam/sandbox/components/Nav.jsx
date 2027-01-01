import { useShop, SearchBox } from '@shop/kit';

const LINKS = [
  { id: 'kitchen', label: 'Gather' },
  { id: 'lighting', label: 'Glow' },
  { id: 'bedroom', label: 'Rest' },
];

export default function Nav() {
  const { go, category, browse, itemCount } = useShop();
  return (
    <header className="nav">
      <button className="brand" data-jc="brand" data-jc-label="Logo" onClick={() => browse(null)}>
        Oda &amp; Fern
      </button>
      <nav className="nav-links" aria-label="Departments">
        {LINKS.map((link) => (
          <button
            key={link.id}
            data-jc={'nav-' + link.id}
            data-jc-label={'"' + link.label + '" menu link'}
            data-jc-role="nav"
            className={category === link.id ? 'nav-link is-active' : 'nav-link'}
            onClick={() => browse(link.id)}
          >
            {link.label}
          </button>
        ))}
      </nav>
      <SearchBox />
      <button
        className="nav-link"
        data-jc="nav-cart"
        data-jc-label="Cart link"
        data-jc-role="nav"
        onClick={() => go('cart')}
      >
        Your Edit
      </button>
    </header>
  );
}
