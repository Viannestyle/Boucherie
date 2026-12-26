const state = {
  products: [],
  allProducts: [],
  catalog: [],
  catalogCategory: 'Tous',
  catalogSearch: '',
  selectedCatalogItem: null,
  ticket: [],
  paymentMode: 'cash',
  pinEnabled: true,
  dashboard: null,
  searchQuery: '',
  activePopoverProductId: null
};

function fmtXaf(n) {
  const v = Math.round(Number(n) || 0);
  return `${v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
}

function showToast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 3200);
}

async function api(url, options = {}) {
  if (state.staticMode) {
    return window.StaticApiAdapter.handleStaticApi(url, options);
  }
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('STATIC_HOST');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Erreur serveur');
    }
    return data;
  } catch (err) {
    if (err.message === 'STATIC_HOST' || err.name === 'TypeError') {
      state.staticMode = true;
      const footerSpan = document.querySelector('.panel-footer span:last-child');
      if (footerSpan) footerSpan.textContent = 'Mode Navigateur (GitHub)';
      return window.StaticApiAdapter.handleStaticApi(url, options);
    }
    throw err;
  }
}

/**
 * Icônes SVG propres et réalistes pour chaque découpe / espèce vendue en boucherie.
 */
function getProductIconSvg(name, iconType = '') {
  const key = (iconType || '').toLowerCase() || inferIconType(name);

  switch (key) {
    // Poulet entier prêt à cuire (silhouette anatomique nette)
    case 'poulet_entier':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="gPouletBody" cx="45%" cy="38%" r="60%">
            <stop offset="0%" stop-color="#fde0ba"/>
            <stop offset="65%" stop-color="#e39d5c"/>
            <stop offset="100%" stop-color="#b45c25"/>
          </radialGradient>
        </defs>
        <path d="M22 14C22 10 26 8 32 8C38 8 42 10 42 14L40 20H24L22 14Z" fill="#e8ab70" stroke="#8c3f14" stroke-width="1.6"/>
        <path d="M18 24C18 19 24 17 32 17C40 17 46 19 46 24L48 39C48 47 41 52 32 52C23 52 16 47 16 39L18 24Z" fill="url(#gPouletBody)" stroke="#8c3f14" stroke-width="1.8"/>
        <path d="M18 27C13 28 11 33 13 39C14 43 17 45 20 44" fill="#d98341" stroke="#8c3f14" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M46 27C51 28 53 33 51 39C50 43 47 45 44 44" fill="#d98341" stroke="#8c3f14" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M21 46L16 54M43 46L48 54" stroke="#f1f5f9" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="15" cy="55" r="2.3" fill="#ffffff" stroke="#94a3b8" stroke-width="1.2"/>
        <circle cx="49" cy="55" r="2.3" fill="#ffffff" stroke="#94a3b8" stroke-width="1.2"/>
      </svg>`;

    // Cuisse de poulet / dinde (quartier de cuisse complet : haut de cuisse + pilon + os)
    case 'cuisse_poulet':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="gCuisse" cx="40%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#f7c58e"/>
            <stop offset="60%" stop-color="#d97b38"/>
            <stop offset="100%" stop-color="#8c3b12"/>
          </radialGradient>
        </defs>
        <path d="M19 42L10 51C7.5 53.5 5 51 7 48C5 46 8 43 11 45L19 37Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.4"/>
        <circle cx="8" cy="50.5" r="2.8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
        <circle cx="11.5" cy="53.5" r="2.6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
        <path d="M24 14C34 8 49 11 53 22C56 30 49 38 39 40L24 44C17 44 14 37 16 29C17 22 20 17 24 14Z" fill="url(#gCuisse)" stroke="#7c2d12" stroke-width="1.8"/>
        <path d="M28 18C35 14 43 16 46 21" stroke="#fde68a" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.7"/>
      </svg>`;

    // Pilon de poulet / dinde
    case 'pilon_poulet':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="gPilon" cx="45%" cy="35%" r="60%">
            <stop offset="0%" stop-color="#f8ca96"/>
            <stop offset="60%" stop-color="#d67632"/>
            <stop offset="100%" stop-color="#883810"/>
          </radialGradient>
        </defs>
        <path d="M22 40L12 50L15 53L25 43Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.4"/>
        <circle cx="11" cy="51" r="3" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
        <circle cx="14.5" cy="54" r="2.8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
        <path d="M31 12C40 9 50 14 51 23C52 32 42 39 31 41C24 42 19 39 19 33C19 26 24 15 31 12Z" fill="url(#gPilon)" stroke="#7c2d12" stroke-width="1.8"/>
        <path d="M34 16C40 14 45 17 46 22" stroke="#fde68a" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.7"/>
      </svg>`;

    // Aile de poulet
    case 'aile_poulet':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gAileP" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f7be82"/>
            <stop offset="60%" stop-color="#d97b38"/>
            <stop offset="100%" stop-color="#8b3a10"/>
          </linearGradient>
        </defs>
        <path d="M10 38C11 26 22 15 37 14C46 13 54 17 53 23C52 29 45 33 37 35L24 46C16 49 10 45 10 38Z" fill="url(#gAileP)" stroke="#7c2d12" stroke-width="1.8"/>
        <path d="M18 33C25 24 35 20 46 21" stroke="#fed7aa" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.75"/>
        <path d="M23 39L32 31L43 27" stroke="#7c2d12" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.4"/>
      </svg>`;

    // Aile de dinde (plus grande, plus charnue avec manchon distinct)
    case 'aile_dinde':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gAileD" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f2b279"/>
            <stop offset="65%" stop-color="#c46224"/>
            <stop offset="100%" stop-color="#7c2d12"/>
          </linearGradient>
        </defs>
        <path d="M8 40C8 27 19 13 38 11C48 10 56 14 56 22C56 29 48 35 38 38L23 50C14 53 8 48 8 40Z" fill="url(#gAileD)" stroke="#6c230c" stroke-width="2"/>
        <path d="M17 34C25 23 37 18 49 19" stroke="#fde68a" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.7"/>
        <ellipse cx="17" cy="43" rx="6" ry="4.5" fill="#e59b61" stroke="#6c230c" stroke-width="1.4"/>
      </svg>`;

    // Filet / Escalope de volaille
    case 'filet_volaille':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 34C14 22 25 14 38 15C47 16 52 22 50 30C48 39 39 48 27 48C18 48 14 42 14 34Z" fill="#fecdd3" stroke="#e11d48" stroke-width="1.6"/>
        <path d="M21 26C28 21 37 21 43 24" stroke="#fff1f2" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      </svg>`;

    // Croupion / Cou de dinde
    case 'croupion':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M18 42C14 33 19 20 31 16C41 13 50 18 50 28C50 38 41 47 30 48C23 49 20 46 18 42Z" fill="#e89c5e" stroke="#8c3f14" stroke-width="1.8"/>
        <path d="M25 24C31 21 38 22 42 26" stroke="#fde68a" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      </svg>`;

    // Poisson Ceinture (long rubané argenté caractéristique)
    case 'poisson_ceinture':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gCeinture" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#94a3b8"/>
            <stop offset="48%" stop-color="#f8fafc"/>
            <stop offset="100%" stop-color="#64748b"/>
          </linearGradient>
        </defs>
        <path d="M6 34C15 22 35 20 59 29C53 35 44 39 32 41C18 42 10 39 6 34Z" fill="url(#gCeinture)" stroke="#334155" stroke-width="1.8"/>
        <path d="M16 24C28 19 43 20 54 26" stroke="#cbd5e1" stroke-width="2" fill="none"/>
        <path d="M14 32H49" stroke="#64748b" stroke-width="1.2" stroke-dasharray="3 2" fill="none" opacity="0.65"/>
        <path d="M17 26C16 30 16 35 17 39" stroke="#475569" stroke-width="1.6" fill="none"/>
        <circle cx="12" cy="31" r="2.5" fill="#ffffff" stroke="#0f172a" stroke-width="1.2"/>
        <circle cx="12" cy="31" r="1.1" fill="#0f172a"/>
      </svg>`;

    // Carpe rouge / Dorade rose
    case 'carpe_rouge':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gCarpeR" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#e11d48"/>
            <stop offset="55%" stop-color="#fb7185"/>
            <stop offset="100%" stop-color="#ffe4e6"/>
          </linearGradient>
        </defs>
        <path d="M46 32L58 19V45L46 32Z" fill="#f43f5e" stroke="#9f1239" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M22 18L31 10L38 19Z" fill="#fb7185" stroke="#9f1239" stroke-width="1.5"/>
        <path d="M8 32C13 19 27 14 40 19C45 22 48 27 49 32C48 37 45 42 40 45C27 50 13 45 8 32Z" fill="url(#gCarpeR)" stroke="#9f1239" stroke-width="1.8"/>
        <path d="M20 20C18 28 18 36 20 44" stroke="#9f1239" stroke-width="1.6" fill="none"/>
        <circle cx="14.5" cy="29" r="2.6" fill="#ffffff" stroke="#0f172a" stroke-width="1.2"/>
        <circle cx="14.5" cy="29" r="1.1" fill="#0f172a"/>
      </svg>`;

    // Carpe blanche / grise / Tilapia
    case 'carpe_grise':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gCarpeG" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#64748b"/>
            <stop offset="50%" stop-color="#cbd5e1"/>
            <stop offset="100%" stop-color="#f8fafc"/>
          </linearGradient>
        </defs>
        <path d="M46 32L58 19V45L46 32Z" fill="#94a3b8" stroke="#334155" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M22 18L31 10L38 19Z" fill="#94a3b8" stroke="#334155" stroke-width="1.5"/>
        <path d="M8 32C13 19 27 14 40 19C45 22 48 27 49 32C48 37 45 42 40 45C27 50 13 45 8 32Z" fill="url(#gCarpeG)" stroke="#334155" stroke-width="1.8"/>
        <path d="M20 20C18 28 18 36 20 44" stroke="#475569" stroke-width="1.6" fill="none"/>
        <circle cx="14.5" cy="29" r="2.6" fill="#ffffff" stroke="#0f172a" stroke-width="1.2"/>
        <circle cx="14.5" cy="29" r="1.1" fill="#0f172a"/>
      </svg>`;

    // Chinchard / Maquereau / Capitaine
    case 'poisson_chinchard':
    case 'poisson_capitaine':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gFish" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#334155"/>
            <stop offset="45%" stop-color="#94a3b8"/>
            <stop offset="100%" stop-color="#f1f5f9"/>
          </linearGradient>
        </defs>
        <path d="M46 32L58 20V44L46 32Z" fill="#64748b" stroke="#334155" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M24 18L31 11L37 19Z" fill="#64748b" stroke="#334155" stroke-width="1.5"/>
        <path d="M8 32C13 21 27 17 39 21C44 23 47 28 48 32C47 36 44 41 39 43C27 47 13 43 8 32Z" fill="url(#gFish)" stroke="#1e293b" stroke-width="1.8"/>
        <path d="M20 22C18 28 18 36 20 42" stroke="#334155" stroke-width="1.6" fill="none"/>
        <path d="M27 25C29 27 29 30 27 32M33 25C35 27 35 30 33 32M39 26C41 28 41 30 39 32" stroke="#475569" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.65"/>
        <circle cx="14.5" cy="29.5" r="2.6" fill="#ffffff" stroke="#0f172a" stroke-width="1.3"/>
        <circle cx="14.5" cy="29.5" r="1.1" fill="#0f172a"/>
      </svg>`;

    // Makayabu (Poisson salé / fumé doré)
    case 'poisson_sale':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gSale" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#b45309"/>
            <stop offset="50%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#fef3c7"/>
          </linearGradient>
        </defs>
        <path d="M46 32L57 21V43L46 32Z" fill="#d97706" stroke="#78350f" stroke-width="1.6"/>
        <path d="M9 32C14 21 28 17 40 21C44 23 47 28 48 32C47 36 44 41 40 43C28 47 14 43 9 32Z" fill="url(#gSale)" stroke="#78350f" stroke-width="1.8"/>
        <path d="M19 23V41M26 22V42M33 22V42" stroke="#92400e" stroke-width="1.4" opacity="0.45"/>
        <circle cx="15" cy="29.5" r="2.2" fill="#fff" stroke="#78350f" stroke-width="1.2"/>
      </svg>`;

    // Crevettes / Calamar
    case 'crevette':
    case 'calamar':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M44 18C34 12 20 16 15 27C11 36 16 46 26 48C32 49 36 45 34 40C32 36 27 36 25 38C22 36 22 29 27 25C32 21 40 22 44 26L52 21L44 18Z" fill="#fb7185" stroke="#9f1239" stroke-width="1.8"/>
        <path d="M44 18C49 14 54 12 58 13M46 21C51 20 56 21 59 24" stroke="#9f1239" stroke-width="1.5" stroke-linecap="round" fill="none"/>
        <path d="M21 22L25 26M16 30L22 31M18 39L24 38" stroke="#ffe4e6" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="41" cy="20" r="1.7" fill="#0f172a"/>
      </svg>`;

    // Crabe
    case 'crabe':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <ellipse cx="32" cy="36" rx="15" ry="11" fill="#ef4444" stroke="#991b1b" stroke-width="1.8"/>
        <path d="M18 28C11 22 10 14 16 11C20 13 21 19 18 23M46 28C53 22 54 14 48 11C44 13 43 19 46 23" fill="#f87171" stroke="#991b1b" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M17 36H8M18 41H10M47 36H56M46 41H54" stroke="#991b1b" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="26" cy="28" r="2.1" fill="#0f172a"/>
        <circle cx="38" cy="28" r="2.1" fill="#0f172a"/>
      </svg>`;

    // Makoso (Pieds de porc / bœuf)
    case 'makoso':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M21 14H41L43 37L38 49H24L19 37L21 14Z" fill="#fecdd3" stroke="#be123c" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M24 49L21 54H29L31 49M33 49L35 54H43L40 49" fill="#f43f5e" stroke="#881337" stroke-width="1.5" stroke-linejoin="round"/>
        <ellipse cx="31" cy="14" rx="10" ry="3.5" fill="#fb7185" stroke="#be123c" stroke-width="1.5"/>
        <circle cx="31" cy="14" r="2.5" fill="#ffffff"/>
      </svg>`;

    // Peau de porc (Couenne)
    case 'peau_porc':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 24C18 16 44 15 52 24C54 32 49 44 39 46C25 48 12 41 12 24Z" fill="#fde2e4" stroke="#e11d48" stroke-width="1.8"/>
        <path d="M17 28C26 22 40 22 47 28" stroke="#fda4af" stroke-width="2.4" stroke-linecap="round" fill="none"/>
        <path d="M19 36C27 32 39 32 44 36" stroke="#fecdd3" stroke-width="2" stroke-linecap="round" fill="none"/>
      </svg>`;

    // Côtelettes de porc
    case 'porc_cote':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 28C14 18 24 13 36 14C46 15 52 22 50 32C48 41 40 48 29 49C19 50 14 39 14 28Z" fill="#fb7185" stroke="#be123c" stroke-width="1.8"/>
        <path d="M18 21C24 15 35 14 43 17" stroke="#fff1f2" stroke-width="4" stroke-linecap="round" fill="none"/>
        <circle cx="24" cy="36" r="4.5" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
      </svg>`;

    // Bœuf sans os / avec os / haché
    case 'boeuf_steak':
    case 'boeuf_ragout':
    case 'boeuf_hache':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="gBoeuf" cx="45%" cy="40%" r="65%">
            <stop offset="0%" stop-color="#ef4444"/>
            <stop offset="65%" stop-color="#b91c1c"/>
            <stop offset="100%" stop-color="#7f1d1d"/>
          </radialGradient>
        </defs>
        <path d="M11 32C11 20 22 14 36 15C47 16 54 22 53 33C52 44 42 50 28 49C17 48 11 42 11 32Z" fill="url(#gBoeuf)" stroke="#7f1d1d" stroke-width="1.8"/>
        <path d="M15 26C21 19 33 17 44 20" stroke="#fee2e2" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.85"/>
        <path d="M23 31C28 29 33 31 36 35M28 40C33 39 39 38 43 34" stroke="#fecaca" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.8"/>
        <ellipse cx="22" cy="36" rx="4" ry="3" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
      </svg>`;

    // Mabumu (Tripes), Gésiers, Foie
    case 'tripes':
    case 'gesier':
    case 'foie':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M15 35C13 24 22 16 33 18C43 20 51 28 48 39C45 48 34 51 24 47C18 45 16 40 15 35Z" fill="#9f1239" stroke="#4c0519" stroke-width="1.8"/>
        <path d="M24 24C29 22 36 24 39 29" stroke="#fda4af" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.65"/>
        <circle cx="33" cy="37" r="4.8" fill="#881337" stroke="#4c0519" stroke-width="1.4"/>
      </svg>`;

    // Saucisses / Merguez
    case 'saucisse':
    case 'merguez':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M13 20C13 14 21 11 32 11C43 11 51 14 51 20C51 25 43 28 32 28C21 28 13 25 13 20Z" fill="#c2410c" stroke="#7c2d12" stroke-width="1.6"/>
        <path d="M10 34C10 28 19 25 32 25C45 25 54 28 54 34C54 39 45 42 32 42C19 42 10 39 10 34Z" fill="#dc2626" stroke="#7c2d12" stroke-width="1.6"/>
        <path d="M14 48C14 43 22 40 32 40C42 40 50 43 50 48C50 53 42 55 32 55C22 55 14 53 14 48Z" fill="#b91c1c" stroke="#7c2d12" stroke-width="1.6"/>
        <path d="M20 16H40M18 30H42M21 44H39" stroke="#fed7aa" stroke-width="2" stroke-linecap="round" opacity="0.65"/>
      </svg>`;

    // Saucisson
    case 'saucisson':
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <rect x="10" y="20" width="34" height="22" rx="11" fill="#991b1b" stroke="#450a0a" stroke-width="1.8"/>
        <path d="M16 20V42M24 20V42M32 20V42" stroke="#fca5a5" stroke-width="1.4" opacity="0.45"/>
        <ellipse cx="44" cy="31" rx="9" ry="11" fill="#dc2626" stroke="#f1f5f9" stroke-width="2.2"/>
        <circle cx="42" cy="27" r="1.5" fill="#fef2f2"/>
        <circle cx="46" cy="31" r="1.7" fill="#fef2f2"/>
        <circle cx="42" cy="35" r="1.4" fill="#fef2f2"/>
      </svg>`;

    default:
      return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <path d="M32 10L52 21V43L32 54L12 43V21L32 10Z" fill="#e2e8f0" stroke="#475569" stroke-width="1.8"/>
        <path d="M12 21L32 32L52 21M32 32V54" stroke="#475569" stroke-width="1.6"/>
      </svg>`;
  }
}

function inferIconType(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('makoso') || n.includes('pied')) return 'makoso';
  if (n.includes('peau') || n.includes('couenne') || n.includes('oreille')) return 'peau_porc';
  if (n.includes('carpe rouge') || n.includes('dorade rose')) return 'carpe_rouge';
  if (n.includes('carpe') || n.includes('tilapia') || n.includes('disque')) return 'carpe_grise';
  if (n.includes('ceinture') || n.includes('sabre') || n.includes('sole')) return 'poisson_ceinture';
  if (n.includes('makayabu') || n.includes('salé') || n.includes('fumé')) return 'poisson_sale';
  if (n.includes('pilon')) return 'pilon_poulet';
  if (n.includes('cuisse') || n.includes('patte')) return 'cuisse_poulet';
  if (n.includes('aile') && n.includes('dinde')) return 'aile_dinde';
  if (n.includes('aile') || n.includes('manchon')) return 'aile_poulet';
  if (n.includes('blanc') || n.includes('escalope') || n.includes('filet de poulet') || n.includes('filet /')) return 'filet_volaille';
  if (n.includes('poulet') || n.includes('poule') || n.includes('coq') || n.includes('canard') || n.includes('pintade') || n.includes('lapin')) return 'poulet_entier';
  if (n.includes('croupion') || n.includes('cou de dinde')) return 'croupion';
  if (n.includes('crevette') || n.includes('gambas') || n.includes('calamar') || n.includes('seiche') || n.includes('poulpe')) return 'crevette';
  if (n.includes('crabe') || n.includes('langouste')) return 'crabe';
  if (n.includes('poisson') || n.includes('chinchard') || n.includes('maquereau') || n.includes('capitaine') || n.includes('ngolo') || n.includes('makouala') || n.includes('sardine') || n.includes('thon') || n.includes('merlu') || n.includes('cabillaud')) return 'poisson_chinchard';
  if (n.includes('saucisson') || n.includes('cervelas') || n.includes('mortadelle')) return 'saucisson';
  if (n.includes('saucisse') || n.includes('merguez') || n.includes('chipolata')) return 'saucisse';
  if (n.includes('porc')) return 'porc_cote';
  if (n.includes('mabumu') || n.includes('tripe')) return 'tripes';
  if (n.includes('gésier') || n.includes('gesier') || n.includes('foie') || n.includes('cœur')) return 'gesier';
  if (n.includes('bœuf') || n.includes('boeuf') || n.includes('mouton') || n.includes('cabri') || n.includes('steak')) return 'boeuf_steak';
  return 'carton_congele';
}

// ==================== SIDEBAR & THEME ====================
const sidebar = document.getElementById('sidebar');
const btnToggleSidebar = document.getElementById('btnToggleSidebar');

function applySidebarState(collapsed) {
  sidebar.classList.toggle('collapsed', collapsed);
  localStorage.setItem('boucherie_sidebar_collapsed', collapsed ? '1' : '0');
}

applySidebarState(localStorage.getItem('boucherie_sidebar_collapsed') === '1');
btnToggleSidebar.addEventListener('click', () => {
  applySidebarState(!sidebar.classList.contains('collapsed'));
});

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('boucherie_theme', theme);
  const isLight = theme === 'light';
  document.getElementById('themeIconSun').classList.toggle('hidden', isLight);
  document.getElementById('themeIconMoon').classList.toggle('hidden', !isLight);
}

applyTheme(localStorage.getItem('boucherie_theme') || 'light');
document.getElementById('btnThemeToggle').addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'light' ? 'dark' : 'light');
});

// ==================== NAVIGATION ====================
function switchTab(tabName) {
  closePricePopover();
  document.querySelectorAll('.nav-item, .rail-icon-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
  document.getElementById(`tab-${tabName}`).classList.add('active');

  if (tabName === 'closing') loadDashboard();
  if (tabName === 'pos') loadPosProducts();
  if (tabName === 'stock') loadStockData();
  if (tabName === 'prices') loadPricesTab();
}

document.querySelectorAll('.nav-item, .rail-icon-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.querySelectorAll('[data-jump]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.jump));
});

document.getElementById('productSearchInput').addEventListener('input', (e) => {
  state.searchQuery = e.target.value.trim().toLowerCase();
  renderPosGrid();
});

// ==================== TAB 1: DASHBOARD & CLÔTURE ====================
async function loadDashboard() {
  const [dash, salesRes, prodRes] = await Promise.all([
    api('/api/closing/dashboard'),
    api('/api/sales'),
    api('/api/products')
  ]);
  state.dashboard = dash;

  document.getElementById('posDateLabel').textContent = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const totalXaf = dash.sales_summary.total_xaf || 0;
  document.getElementById('kpiTotal').textContent = fmtXaf(totalXaf);
  document.getElementById('kpiCount').textContent = `${dash.sales_summary.total_count} tickets`;
  document.getElementById('kpiCash').textContent = fmtXaf(dash.sales_summary.cash_xaf);
  document.getElementById('kpiMomo').textContent = fmtXaf(dash.sales_summary.momo_xaf);
  document.getElementById('kpiCredit').textContent = fmtXaf(dash.sales_summary.credit_xaf);

  const denom = totalXaf > 0 ? totalXaf : 1;
  const pctCash = totalXaf > 0 ? Math.round((dash.sales_summary.cash_xaf / denom) * 100) : 0;
  const pctMomo = totalXaf > 0 ? Math.round((dash.sales_summary.momo_xaf / denom) * 100) : 0;
  const pctCredit = totalXaf > 0 ? Math.round((dash.sales_summary.credit_xaf / denom) * 100) : 0;

  const totalProds = prodRes.products.length || 1;
  const okProds = prodRes.products.filter((p) => (p.stock?.remaining_kg ?? 0) > 5).length;
  const pctStock = Math.round((okProds / totalProds) * 100);

  document.getElementById('pctCash').textContent = `${pctCash}%`;
  document.getElementById('pctMomo').textContent = `${pctMomo}%`;
  document.getElementById('pctCredit').textContent = `${pctCredit}%`;
  document.getElementById('pctStock').textContent = `${pctStock}%`;
  document.getElementById('kpiStockOk').textContent = `${okProds}/${prodRes.products.length}`;
  document.getElementById('cntEntries').textContent = String(dash.stock_entries_today.length);
  document.getElementById('cntLosses').textContent = String(dash.closures_today.length);

  document.getElementById('donutCash').style.setProperty('--pct', `${pctCash}%`);
  document.getElementById('donutMomo').style.setProperty('--pct', `${pctMomo}%`);
  document.getElementById('donutCredit').style.setProperty('--pct', `${pctCredit}%`);
  document.getElementById('donutStock').style.setProperty('--pct', `${pctStock}%`);
  document.getElementById('donutEntries').style.setProperty('--pct', dash.stock_entries_today.length ? '100%' : '15%');
  document.getElementById('donutLosses').style.setProperty('--pct', dash.closures_today.length ? '65%' : '10%');

  const productTotals = new Map();
  for (const s of salesRes.sales) {
    for (const it of s.items || []) {
      productTotals.set(it.product_name, (productTotals.get(it.product_name) || 0) + it.line_total_xaf);
    }
  }
  let bars = Array.from(productTotals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (bars.length === 0) {
    bars = prodRes.products.slice(0, 6).map((p) => [p.name, 0]);
  }
  const maxBar = Math.max(1, ...bars.map((b) => b[1]));
  document.getElementById('barChartContainer').innerHTML = bars
    .map(([label, val]) => {
      const hPct = val > 0 ? Math.max(14, Math.round((val / maxBar) * 100)) : 8;
      const shortVal = val >= 1000 ? `${Math.round(val / 1000)}k` : `${val}`;
      return `
        <div class="bar-col">
          <span class="bar-val">${shortVal}</span>
          <div class="bar-track">
            <div class="bar-fill" style="height:${hPct}%"></div>
          </div>
          <span class="bar-lbl" title="${label}">${label.split(' ')[0]}</span>
        </div>`;
    })
    .join('');

  document.getElementById('openingCashInput').value = dash.opening_cash_xaf;
  document.getElementById('expectedCashDisplay').textContent = fmtXaf(dash.expected_cash_xaf);
  updateVarianceDisplay();

  const combinedRows = [
    ...dash.credit_sales.map((c) => ({
      badge: 'CR',
      title: `${c.credit_client} (Crédit)`,
      sub: c.created_at,
      amount: fmtXaf(c.total_xaf)
    })),
    ...salesRes.sales.slice(0, 6).map((s) => ({
      badge: `#${s.id}`,
      title: `Ticket #${s.id} • ${s.payment_mode.toUpperCase()}`,
      sub: s.created_at,
      amount: fmtXaf(s.total_xaf)
    }))
  ].slice(0, 5);

  document.getElementById('todaySalesAndCredits').innerHTML = combinedRows.length
    ? combinedRows
        .map(
          (r) => `
          <div class="person-row">
            <div class="person-left">
              <span class="circle-badge">${r.badge}</span>
              <div>
                <strong>${r.title}</strong><br>
                <small class="muted">${r.sub}</small>
              </div>
            </div>
            <strong>${r.amount}</strong>
          </div>`
        )
        .join('')
    : '<p class="empty-msg">Aucune vente enregistrée aujourd\'hui.</p>';

  document.getElementById('closingsHistoryList').innerHTML = dash.closings.length
    ? dash.closings
        .slice(0, 5)
        .map(
          (cl) => `
          <div class="event-row">
            <div class="person-left">
              <span class="circle-badge">#${cl.closing_number}</span>
              <div>
                <strong>Clôture #${cl.closing_number}</strong><br>
                <small class="muted">${cl.closing_date} • ${cl.sha256_hash.slice(0, 10)}…</small>
              </div>
            </div>
            <a class="btn btn-ghost btn-sm" href="/api/closing/${cl.id}/pdf" target="_blank">PDF</a>
          </div>`
        )
        .join('')
    : '<p class="empty-msg">Aucune clôture générée.</p>';

  // Shop name in sidebar
  if (dash.shop_info?.shop_name) {
    document.getElementById('shopTitle').textContent = dash.shop_info.shop_name;
  }

  // Open credits list
  const openCredits = dash.open_credits || [];
  document.getElementById('openCreditsCount').textContent = String(openCredits.length);
  document.getElementById('openCreditsList').innerHTML = openCredits.length
    ? openCredits
        .map(
          (c) => `
          <div class="person-row">
            <div>
              <strong>${c.credit_client || 'Client'}</strong><br>
              <small class="muted">Reste : ${fmtXaf(c.remaining_xaf)} (${c.sale_date})</small>
            </div>
            <div class="inline-row">
              <button type="button" class="btn btn-primary btn-sm pay-credit-btn" data-sid="${c.id}" data-mode="cash" data-rem="${c.remaining_xaf}">Cash</button>
              <button type="button" class="btn btn-ghost btn-sm pay-credit-btn" data-sid="${c.id}" data-mode="momo" data-rem="${c.remaining_xaf}">MoMo</button>
            </div>
          </div>`
        )
        .join('')
    : '<p class="empty-msg">Aucun crédit en attente.</p>';

  document.querySelectorAll('.pay-credit-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api(`/api/closing/credits/${btn.dataset.sid}/pay`, {
          method: 'POST',
          body: JSON.stringify({ amount_xaf: Number(btn.dataset.rem), payment_mode: btn.dataset.mode })
        });
        showToast(`Crédit encaissé en ${btn.dataset.mode.toUpperCase()} !`);
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // Low stock alerts
  const lowStock = dash.low_stock || [];
  document.getElementById('lowStockCount').textContent = String(lowStock.length);
  document.getElementById('lowStockList').innerHTML = lowStock.length
    ? lowStock
        .map(
          (s) => `
          <div class="person-row">
            <strong>${s.name}</strong>
            <span class="stock-badge low">${s.remaining_cartons} cart. • ${s.remaining_kg} kg</span>
          </div>`
        )
        .join('')
    : '<p class="empty-msg">Tous les stocks sont suffisants.</p>';

  // Expenses list
  document.getElementById('expensesTotalTag').textContent = fmtXaf(dash.expenses_total_xaf || 0);
  const expenses = dash.expenses_today || [];
  document.getElementById('expensesList').innerHTML = expenses.length
    ? expenses
        .map(
          (ex) => `
          <div class="event-row">
            <div>
              <strong>${ex.category}</strong><br>
              <small class="muted">${ex.description || ex.created_at}</small>
            </div>
            <div class="inline-row">
              <strong>-${fmtXaf(ex.amount_xaf)}</strong>
              <button type="button" class="qty-btn del del-exp-btn" data-eid="${ex.id}" title="Supprimer">×</button>
            </div>
          </div>`
        )
        .join('')
    : '<p class="empty-msg">Aucune dépense aujourd\'hui.</p>';

  document.querySelectorAll('.del-exp-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/closing/expenses/${btn.dataset.eid}`, { method: 'DELETE' });
      showToast('Dépense supprimée.');
      await loadDashboard();
    });
  });
}

function updateVarianceDisplay() {
  if (!state.dashboard) return;
  const openVal = Number(document.getElementById('openingCashInput').value) || 0;
  const cashSales = state.dashboard.sales_summary.cash_xaf || 0;
  const creditCash = state.dashboard.credit_cash_collected || 0;
  const expensesTotal = state.dashboard.expenses_total_xaf || 0;
  const expected = openVal + cashSales + creditCash - expensesTotal;
  document.getElementById('expectedCashDisplay').textContent = fmtXaf(expected);

  const declared = Number(document.getElementById('declaredCashInput').value) || 0;
  const variance = declared - expected;
  const el = document.getElementById('varianceDisplay');
  el.textContent = `${variance >= 0 ? '+' : ''}${fmtXaf(variance)}`;
  el.style.color = variance === 0 ? '#10b981' : variance > 0 ? '#0284c7' : '#e11d48';
}

document.getElementById('expenseForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/closing/expenses', {
      method: 'POST',
      body: JSON.stringify({
        category: document.getElementById('expenseCategory').value,
        description: document.getElementById('expenseDescInput').value,
        amount_xaf: Number(document.getElementById('expenseAmountInput').value)
      })
    });
    document.getElementById('expenseAmountInput').value = '';
    document.getElementById('expenseDescInput').value = '';
    showToast('Dépense enregistrée.');
    await loadDashboard();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('openingCashInput').addEventListener('input', updateVarianceDisplay);
document.getElementById('declaredCashInput').addEventListener('input', updateVarianceDisplay);

document.getElementById('btnSaveOpeningCash').addEventListener('click', async () => {
  const val = Number(document.getElementById('openingCashInput').value) || 0;
  await api('/api/closing/opening-cash', {
    method: 'POST',
    body: JSON.stringify({ opening_cash_xaf: val })
  });
  showToast('Fond de caisse du matin enregistré.');
  await loadDashboard();
});

document.getElementById('btnGenerateClosingPdf').addEventListener('click', async () => {
  const openingCash = Number(document.getElementById('openingCashInput').value) || 0;
  const declaredCashInput = document.getElementById('declaredCashInput').value;
  if (declaredCashInput === '') {
    return showToast('Veuillez saisir le cash compté en caisse.', true);
  }
  try {
    const res = await api('/api/closing/generate', {
      method: 'POST',
      body: JSON.stringify({
        opening_cash_xaf: openingCash,
        declared_cash_xaf: Number(declaredCashInput)
      })
    });
    showToast(`Clôture #${res.closing_number} générée !`);
    window.open(res.download_url, '_blank');
    await loadDashboard();
  } catch (err) {
    showToast(err.message, true);
  }
});

// ==================== TAB 2: VENTE EXPRESS + POPOVER ====================
async function loadPosProducts() {
  const data = await api('/api/products');
  state.products = data.products;
  renderPosGrid();
}

function renderPosGrid() {
  const grid = document.getElementById('posProductGrid');
  const filtered = state.products.filter(
    (p) => !state.searchQuery || p.name.toLowerCase().includes(state.searchQuery)
  );

  if (!filtered.length) {
    grid.innerHTML = '<p class="empty-msg">Aucun produit trouvé.</p>';
    return;
  }

  grid.innerHTML = filtered
    .map((p) => {
      const remCartons = p.stock?.remaining_cartons ?? 0;
      const remKg = p.stock?.remaining_kg ?? 0;
      const lowClass = remKg <= 5 ? 'low' : '';
      const selectedClass = state.activePopoverProductId === p.id ? 'selected' : '';

      return `
        <button type="button" class="product-tile ${selectedClass}" data-pid="${p.id}">
          <div class="product-icon-wrap">${getProductIconSvg(p.name, p.icon_type)}</div>
          <span class="product-tile-name">${p.name}</span>
          <span class="stock-badge ${lowClass}">${remCartons} cart. • ${remKg} kg</span>
        </button>`;
    })
    .join('');

  grid.querySelectorAll('.product-tile').forEach((tile) => {
    tile.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = Number(tile.dataset.pid);
      const product = state.products.find((p) => p.id === pid);
      if (product) openPricePopover(product, tile);
    });
  });
}

function openPricePopover(product, anchorEl) {
  const popover = document.getElementById('pricePopover');
  state.activePopoverProductId = product.id;

  document.getElementById('popoverIcon').innerHTML = getProductIconSvg(product.name, product.icon_type);
  document.getElementById('popoverTitle').textContent = product.name;
  document.getElementById('popoverStock').textContent =
    `${product.stock?.remaining_cartons ?? 0} cart. • ${product.stock?.remaining_kg ?? 0} kg`;

  const formatsContainer = document.getElementById('popoverFormats');
  if (!product.prices.length) {
    formatsContainer.innerHTML = '<p class="empty-msg">Aucun tarif configuré.</p>';
  } else {
    formatsContainer.innerHTML = product.prices
      .map(
        (pr) => `
        <button type="button" class="popover-fmt-btn" data-fmt="${pr.format_label}" data-price="${pr.price_xaf}">
          <span>${pr.format_label}</span>
          <strong>${fmtXaf(pr.price_xaf)}</strong>
        </button>`
      )
      .join('');

    formatsContainer.querySelectorAll('.popover-fmt-btn').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        addToTicket({
          product_id: product.id,
          product_name: product.name,
          format_label: btn.dataset.fmt,
          unit_price_xaf: Number(btn.dataset.price)
        });
        closePricePopover();
      });
    });
  }

  popover.classList.remove('hidden');

  const rect = anchorEl.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();
  let left = rect.right + 10;
  if (left + popRect.width > window.innerWidth - 12) {
    left = rect.left - popRect.width - 10;
  }
  if (left < 12) {
    left = Math.max(12, Math.min(rect.left, window.innerWidth - popRect.width - 12));
  }
  let top = Math.max(12, Math.min(rect.top, window.innerHeight - popRect.height - 12));

  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
  renderPosGrid();
}

function closePricePopover() {
  const popover = document.getElementById('pricePopover');
  if (!popover.classList.contains('hidden')) {
    popover.classList.add('hidden');
    state.activePopoverProductId = null;
    renderPosGrid();
  }
}

document.getElementById('btnClosePopover').addEventListener('click', (e) => {
  e.stopPropagation();
  closePricePopover();
});
document.addEventListener('click', (e) => {
  const popover = document.getElementById('pricePopover');
  if (!popover.classList.contains('hidden') && !popover.contains(e.target)) {
    closePricePopover();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closePricePopover();
    closeAddFoodModal();
  }
});

// ==================== MODAL AJOUTER UN ALIMENT (160 ALIMENTS + PERSONNALISATION) ====================
async function openAddFoodModal() {
  closePricePopover();
  try {
    const data = await api('/api/products/catalog');
    state.catalog = data.catalog || [];
    if (!state.selectedCatalogItem && state.catalog.length > 0) {
      selectCatalogItem(state.catalog[0]);
    }
    renderCatalogModalCategories();
    renderCatalogPicker();
    document.getElementById('addFoodModal').classList.remove('hidden');
  } catch (err) {
    showToast(err.message || 'Impossible de charger les 160 aliments.', true);
  }
}

function selectCatalogItem(item) {
  state.selectedCatalogItem = item;
  document.getElementById('selectedFoodIcon').innerHTML = getProductIconSvg(item.name, item.icon_type);
  document.getElementById('selectedFoodHint').textContent = `${item.category} • Icône prête`;
  document.getElementById('customFoodName').value = item.name;
  document.getElementById('customFoodUnit').value = item.unit_type;
  document.getElementById('priceCartonInput').value = item.prices['Carton entier'] || '';
  document.getElementById('priceKgInput').value = item.prices['1 kg'] || '';
  document.getElementById('priceHalfKgInput').value = item.prices['0,5 kg'] || '';
  document.getElementById('priceSachetInput').value = item.prices['Sachet'] || '';
}

function closeAddFoodModal() {
  document.getElementById('addFoodModal').classList.add('hidden');
}

function renderCatalogModalCategories() {
  const categories = ['Tous', ...new Set(state.catalog.map((c) => c.category))];
  document.getElementById('catalogCategoryTabs').innerHTML = categories
    .map(
      (cat) =>
        `<button type="button" class="cat-pill ${state.catalogCategory === cat ? 'active' : ''}" data-cat="${cat}">${cat}</button>`
    )
    .join('');

  document.querySelectorAll('#catalogCategoryTabs .cat-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.catalogCategory = btn.dataset.cat;
      renderCatalogModalCategories();
      renderCatalogPicker();
    });
  });
}

function renderCatalogPicker() {
  const grid = document.getElementById('catalogPickerGrid');
  const q = state.catalogSearch;
  const items = state.catalog.filter((c) => {
    const matchCat = state.catalogCategory === 'Tous' || c.category === state.catalogCategory;
    const matchSearch = !q || c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  if (!items.length) {
    grid.innerHTML = '<p class="empty-msg">Aucun aliment ne correspond à votre recherche.</p>';
    return;
  }

  grid.innerHTML = items
    .map((item) => {
      const sel = state.selectedCatalogItem?.name === item.name ? 'selected' : '';
      return `
        <div class="catalog-pick-tile ${sel}" data-idx="${item.index}" role="button" tabindex="0">
          <button type="button" class="quick-add-badge" data-quick-idx="${item.index}" title="Ajouter directement en 1 clic">+</button>
          ${getProductIconSvg(item.name, item.icon_type)}
          <span>${item.name}</span>
        </div>`;
    })
    .join('');

  grid.querySelectorAll('.catalog-pick-tile').forEach((tile) => {
    tile.addEventListener('click', () => {
      const item = state.catalog[Number(tile.dataset.idx)];
      if (!item) return;
      selectCatalogItem(item);
      renderCatalogPicker();
    });
  });

  grid.querySelectorAll('.quick-add-badge').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const item = state.catalog[Number(btn.dataset.quickIdx)];
      if (!item) return;
      try {
        const created = await api('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            name: item.name,
            unit_type: item.unit_type,
            icon_type: item.icon_type,
            prices: item.prices
          })
        });
        showToast(`"${item.name}" ajouté à la vente !`);
        await loadPosProducts();
        if (document.getElementById('tab-prices').classList.contains('active')) {
          await loadPricesTab();
        }
        if (document.getElementById('tab-stock').classList.contains('active')) {
          await loadStockData();
          if (created?.id) {
            document.getElementById('entryProductSelect').value = String(created.id);
          }
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });
}

document.getElementById('btnOpenAddFoodModal').addEventListener('click', openAddFoodModal);
document.getElementById('btnOpenAddFoodFromPrices').addEventListener('click', openAddFoodModal);
document.getElementById('btnOpenAddFoodFromStock').addEventListener('click', openAddFoodModal);
document.getElementById('btnCloseAddFoodModal').addEventListener('click', closeAddFoodModal);
document.getElementById('addFoodModal').addEventListener('click', (e) => {
  if (e.target.id === 'addFoodModal') closeAddFoodModal();
});
document.getElementById('catalogSearchInput').addEventListener('input', (e) => {
  state.catalogSearch = e.target.value.trim().toLowerCase();
  renderCatalogPicker();
});

document.getElementById('addFoodForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('customFoodName').value.trim();
  const unitType = document.getElementById('customFoodUnit').value;
  const iconType = state.selectedCatalogItem ? state.selectedCatalogItem.icon_type : inferIconType(name);

  const prices = {};
  const pCarton = Number(document.getElementById('priceCartonInput').value);
  const pKg = Number(document.getElementById('priceKgInput').value);
  const pHalf = Number(document.getElementById('priceHalfKgInput').value);
  const pSachet = Number(document.getElementById('priceSachetInput').value);
  if (pCarton > 0) prices['Carton entier'] = pCarton;
  if (pKg > 0) prices['1 kg'] = pKg;
  if (pHalf > 0) prices['0,5 kg'] = pHalf;
  if (pSachet > 0) prices['Sachet'] = pSachet;

  if (Object.keys(prices).length === 0) {
    return showToast('Indiquez au moins un prix en FCFA.', true);
  }

  try {
    const created = await api('/api/products', {
      method: 'POST',
      body: JSON.stringify({
        name,
        unit_type: unitType,
        icon_type: iconType,
        prices
      })
    });
    showToast(`"${name}" ajouté à la vente !`);
    closeAddFoodModal();
    await loadPosProducts();
    if (document.getElementById('tab-prices').classList.contains('active')) {
      await loadPricesTab();
    }
    if (document.getElementById('tab-stock').classList.contains('active')) {
      await loadStockData();
      if (created?.id) {
        document.getElementById('entryProductSelect').value = String(created.id);
      }
    }
  } catch (err) {
    showToast(err.message, true);
  }
});

// ==================== TICKET & VENTES ====================
function addToTicket(item) {
  const existing = state.ticket.find(
    (t) => t.product_id === item.product_id && t.format_label === item.format_label
  );
  if (existing) existing.qty += 1;
  else state.ticket.push({ ...item, qty: 1 });
  renderTicket();
}

function getTicketTotal() {
  return state.ticket.reduce((sum, it) => sum + Math.round(it.qty * it.unit_price_xaf), 0);
}

function renderTicket() {
  const container = document.getElementById('ticketItems');
  const total = getTicketTotal();
  document.getElementById('ticketTotal').textContent = fmtXaf(total);

  if (!state.ticket.length) {
    container.innerHTML = '<p class="empty-msg">Appuyez sur un aliment pour commencer.</p>';
  } else {
    container.innerHTML = state.ticket
      .map(
        (it, idx) => `
        <div class="ticket-row">
          <div class="ticket-row-info">
            <strong>${it.product_name} (${it.format_label})</strong>
            <small>${it.qty} × ${fmtXaf(it.unit_price_xaf)} = ${fmtXaf(it.qty * it.unit_price_xaf)}</small>
          </div>
          <div class="ticket-row-actions">
            <button type="button" class="qty-btn" data-idx="${idx}" data-op="dec">-</button>
            <span>${it.qty}</span>
            <button type="button" class="qty-btn" data-idx="${idx}" data-op="inc">+</button>
            <button type="button" class="qty-btn del" data-idx="${idx}" data-op="del">×</button>
          </div>
        </div>`
      )
      .join('');

    container.querySelectorAll('.qty-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const op = btn.dataset.op;
        if (op === 'inc') state.ticket[idx].qty += 1;
        if (op === 'dec') {
          state.ticket[idx].qty -= 1;
          if (state.ticket[idx].qty <= 0) state.ticket.splice(idx, 1);
        }
        if (op === 'del') state.ticket.splice(idx, 1);
        renderTicket();
      });
    });
  }
  updateChangeDisplay();
}

function updateChangeDisplay() {
  const total = getTicketTotal();
  const received = Number(document.getElementById('cashReceivedInput').value) || 0;
  document.getElementById('changeDueDisplay').textContent = fmtXaf(Math.max(0, received - total));

  const mCash = Number(document.getElementById('mixedCashInput').value) || 0;
  const mMomo = Number(document.getElementById('mixedMomoInput').value) || 0;
  document.getElementById('mixedChangeDisplay').textContent = fmtXaf(Math.max(0, mCash + mMomo - total));
}

document.getElementById('btnClearTicket').addEventListener('click', () => {
  state.ticket = [];
  document.getElementById('cashReceivedInput').value = '';
  document.getElementById('mixedCashInput').value = '';
  document.getElementById('mixedMomoInput').value = '';
  document.getElementById('creditClientInput').value = '';
  renderTicket();
});

document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.paymentMode = btn.dataset.mode;

    document.getElementById('payCashBox').classList.toggle('hidden', state.paymentMode !== 'cash');
    document.getElementById('payMomoBox').classList.toggle('hidden', state.paymentMode !== 'momo');
    document.getElementById('payMixedBox').classList.toggle('hidden', state.paymentMode !== 'mixed');
    document.getElementById('payCreditBox').classList.toggle('hidden', state.paymentMode !== 'credit');
  });
});

document.querySelectorAll('#payCashBox .bill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const val = btn.dataset.bill === 'exact' ? getTicketTotal() : Number(btn.dataset.bill);
    document.getElementById('cashReceivedInput').value = val;
    updateChangeDisplay();
  });
});

document.getElementById('cashReceivedInput').addEventListener('input', updateChangeDisplay);
document.getElementById('mixedCashInput').addEventListener('input', () => {
  const total = getTicketTotal();
  const cashVal = Number(document.getElementById('mixedCashInput').value) || 0;
  if (cashVal <= total) document.getElementById('mixedMomoInput').value = total - cashVal;
  updateChangeDisplay();
});
document.getElementById('mixedMomoInput').addEventListener('input', updateChangeDisplay);

document.getElementById('btnValidateSale').addEventListener('click', async () => {
  if (!state.ticket.length) return showToast('Ajoutez au moins un article au ticket.', true);
  const total = getTicketTotal();
  const payload = { items: state.ticket, payment_mode: state.paymentMode };

  if (state.paymentMode === 'cash') {
    const rec = document.getElementById('cashReceivedInput').value;
    payload.amount_received_xaf = rec === '' ? total : Number(rec);
  } else if (state.paymentMode === 'mixed') {
    payload.cash_xaf = Number(document.getElementById('mixedCashInput').value) || 0;
    payload.momo_xaf = Number(document.getElementById('mixedMomoInput').value) || 0;
  } else if (state.paymentMode === 'credit') {
    payload.credit_client = document.getElementById('creditClientInput').value.trim();
  }

  try {
    const soldItems = state.ticket.map((t) => ({ ...t }));
    const res = await api('/api/sales', { method: 'POST', body: JSON.stringify(payload) });
    state.lastSale = { sale: res, items: soldItems };
    document.getElementById('btnPrintLastTicket').classList.remove('hidden');
    showToast(`Vente #${res.id} validée (${fmtXaf(res.total_xaf)})`);
    state.ticket = [];
    document.getElementById('cashReceivedInput').value = '';
    document.getElementById('mixedCashInput').value = '';
    document.getElementById('mixedMomoInput').value = '';
    document.getElementById('creditClientInput').value = '';
    renderTicket();
    await loadPosProducts();
  } catch (err) {
    showToast(err.message, true);
  }
});

function printTicket80mm(sale, items) {
  const shop = state.dashboard?.shop_info || {
    shop_name: document.getElementById('shopTitle')?.textContent || 'Boucherie Congelée Brazza',
    shop_address: 'Brazzaville, Congo',
    shop_phone: ''
  };
  const rowsHtml = items
    .map(
      (it) => `
      <tr>
        <td colspan="2"><strong>${it.product_name}</strong> (${it.format_label})</td>
      </tr>
      <tr>
        <td>${it.qty} x ${fmtXaf(it.unit_price_xaf)}</td>
        <td style="text-align:right">${fmtXaf(it.qty * it.unit_price_xaf)}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Ticket #${sale.id}</title>
  <style>
    @page { size: 80mm auto; margin: 2mm; }
    body { width: 74mm; margin: 0 auto; font-family: 'Courier New', monospace; font-size: 12px; color: #000; }
    .center { text-align: center; }
    .line { border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .big { font-size: 15px; font-weight: bold; }
  </style></head><body>
    <div class="center">
      <div class="big">${shop.shop_name}</div>
      <div>${shop.shop_address || ''}</div>
      ${shop.shop_phone ? `<div>Tél: ${shop.shop_phone}</div>` : ''}
    </div>
    <div class="line"></div>
    <div>Ticket : #${sale.id}</div>
    <div>Date   : ${sale.created_at}</div>
    <div>Mode   : ${sale.payment_mode.toUpperCase()}${sale.credit_client ? ` (${sale.credit_client})` : ''}</div>
    <div class="line"></div>
    <table>${rowsHtml}</table>
    <div class="line"></div>
    <table>
      <tr class="big"><td>TOTAL</td><td style="text-align:right">${fmtXaf(sale.total_xaf)}</td></tr>
      <tr><td>Reçu</td><td style="text-align:right">${fmtXaf(sale.amount_received_xaf)}</td></tr>
      <tr><td>Monnaie</td><td style="text-align:right">${fmtXaf(sale.change_due_xaf)}</td></tr>
    </table>
    <div class="line"></div>
    <div class="center">Merci pour votre confiance !</div>
    <script>window.onload = function(){ window.print(); };</script>
  </body></html>`;

  const w = window.open('', '_blank', 'width=340,height=600');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}

document.getElementById('btnPrintLastTicket').addEventListener('click', () => {
  if (!state.lastSale) return;
  printTicket80mm(state.lastSale.sale, state.lastSale.items);
});

// ==================== TAB 3: STOCK ====================
async function loadStockData() {
  const [prodData, stockData] = await Promise.all([api('/api/products?all=1'), api('/api/stock')]);
  state.allProducts = prodData.products;

  const opts = state.allProducts
    .filter((p) => p.active)
    .map((p) => `<option value="${p.id}">${p.name}</option>`)
    .join('');
  document.getElementById('entryProductSelect').innerHTML = opts;
  document.getElementById('closureProductSelect').innerHTML = opts;

  document.getElementById('stockSummaryBody').innerHTML = stockData.summary
    .map(
      (s) => `
      <tr>
        <td><strong>${s.name}</strong></td>
        <td>${s.cartons_in} cart. / ${s.weight_kg_in} kg</td>
        <td>${s.cartons_sold} cart. / ${s.kg_sold} kg</td>
        <td>${s.cartons_finished} cart. / -${s.loss_kg} kg</td>
        <td><strong>${s.remaining_cartons} cart. • ${s.remaining_kg} kg</strong></td>
      </tr>`
    )
    .join('');

  document.getElementById('recentEntriesList').innerHTML = stockData.recent_entries.length
    ? stockData.recent_entries
        .map(
          (e) =>
            `<div class="mini-item"><strong>${e.product_name}</strong> : +${e.cartons_in} cart. (${e.weight_kg_in} kg) • ${e.cold_room} <br><small class="muted">${e.entry_date}${e.note ? ` — ${e.note}` : ''}</small></div>`
        )
        .join('')
    : '<p class="empty-msg">Aucune entrée.</p>';

  document.getElementById('recentClosuresList').innerHTML = stockData.recent_closures.length
    ? stockData.recent_closures
        .map(
          (c) =>
            `<div class="mini-item"><strong>${c.product_name}</strong> : ${c.cartons_finished} cart. finis, perte ${c.loss_kg} kg (${c.reason}) <br><small class="muted">${c.closed_at}</small></div>`
        )
        .join('')
    : '<p class="empty-msg">Aucune déclaration.</p>';
}

document.querySelectorAll('.quick-cartons').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById('entryCartonsInput');
    input.value = (Number(input.value) || 0) + Number(btn.dataset.add);
  });
});

document.getElementById('stockEntryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/stock/entries', {
      method: 'POST',
      body: JSON.stringify({
        product_id: Number(document.getElementById('entryProductSelect').value),
        cartons_in: Number(document.getElementById('entryCartonsInput').value),
        weight_kg_in: document.getElementById('entryWeightInput').value,
        cold_room: document.getElementById('entryColdRoom').value,
        purchase_price_xaf: Number(document.getElementById('entryPurchasePrice').value) || 0,
        note: document.getElementById('entryNote').value
      })
    });
    showToast('Entrée de stock enregistrée.');
    document.getElementById('entryWeightInput').value = '';
    document.getElementById('entryNote').value = '';
    await loadStockData();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('stockClosureForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/stock/closures', {
      method: 'POST',
      body: JSON.stringify({
        product_id: Number(document.getElementById('closureProductSelect').value),
        cartons_finished: Number(document.getElementById('closureCartonsInput').value) || 0,
        loss_kg: Number(document.getElementById('closureLossInput').value) || 0,
        reason: document.getElementById('closureReason').value
      })
    });
    showToast('Fin de carton / perte enregistrée.');
    await loadStockData();
  } catch (err) {
    showToast(err.message, true);
  }
});

// ==================== TAB 4: MES PRIX ====================
async function loadPricesTab() {
  const [prodData, histData, settingsData] = await Promise.all([
    api('/api/products?all=1'),
    api('/api/products/price-history'),
    api('/api/products/settings')
  ]);
  state.allProducts = prodData.products;
  state.pinEnabled = settingsData.pin_enabled;
  document.getElementById('btnTogglePin').textContent = state.pinEnabled ? 'PIN : Actif' : 'PIN : Désactivé';
  document.getElementById('shopNameInput').value = settingsData.shop_name || '';
  document.getElementById('shopAddressInput').value = settingsData.shop_address || '';
  document.getElementById('shopPhoneInput').value = settingsData.shop_phone || '';
  document.getElementById('shopTitle').textContent = settingsData.shop_name || 'Boucherie';

  const grid = document.getElementById('pricesGrid');
  grid.innerHTML = state.allProducts
    .map((p) => {
      const rows = p.prices
        .map(
          (pr) => `
          <div class="price-item-row">
            <span>${pr.format_label}</span>
            <input type="number" min="50" step="50" value="${pr.price_xaf}" data-price-input="${p.id}-${pr.format_label}" />
            <button type="button" class="btn btn-primary btn-sm save-price-btn" data-pid="${p.id}" data-fmt="${pr.format_label}">OK</button>
          </div>`
        )
        .join('');

      return `
        <div class="card">
          <div class="product-card-top">
            <div class="person-left">
              <span style="width:36px;height:36px;display:inline-flex">${getProductIconSvg(p.name, p.icon_type)}</span>
              <h3>${p.name}</h3>
            </div>
            <button type="button" class="btn btn-ghost btn-sm toggle-prod-btn" data-pid="${p.id}">
              ${p.active ? 'Actif' : 'Inactif'}
            </button>
          </div>
          ${rows}
          <div class="inline-row mt-md">
            <input type="text" placeholder="Nouveau format" data-new-fmt="${p.id}" />
            <input type="number" min="50" step="50" placeholder="Prix" data-new-price="${p.id}" />
            <button type="button" class="btn btn-ghost btn-sm add-fmt-btn" data-pid="${p.id}">+</button>
          </div>
        </div>`;
    })
    .join('');

  grid.querySelectorAll('.save-price-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pid = Number(btn.dataset.pid);
      const fmt = btn.dataset.fmt;
      const input = grid.querySelector(`input[data-price-input="${pid}-${fmt}"]`);
      const pin = document.getElementById('managerPinInput').value;
      try {
        await api(`/api/products/${pid}/price`, {
          method: 'POST',
          body: JSON.stringify({ format_label: fmt, price_xaf: Number(input.value), pin })
        });
        showToast(`Tarif mis à jour : ${fmt} -> ${fmtXaf(input.value)}`);
        await loadPricesTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  grid.querySelectorAll('.add-fmt-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pid = Number(btn.dataset.pid);
      const fmt = grid.querySelector(`input[data-new-fmt="${pid}"]`).value.trim();
      const price = Number(grid.querySelector(`input[data-new-price="${pid}"]`).value);
      const pin = document.getElementById('managerPinInput').value;
      try {
        await api(`/api/products/${pid}/price`, {
          method: 'POST',
          body: JSON.stringify({ format_label: fmt, price_xaf: price, pin })
        });
        showToast(`Format ${fmt} ajouté.`);
        await loadPricesTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  grid.querySelectorAll('.toggle-prod-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/products/${btn.dataset.pid}/toggle`, { method: 'PATCH' });
      await loadPricesTab();
    });
  });

  document.getElementById('priceHistoryBody').innerHTML = histData.history
    .map(
      (h) => `
      <tr>
        <td>${h.effective_from}</td>
        <td>${h.product_name}</td>
        <td>${h.format_label}</td>
        <td><strong>${fmtXaf(h.price_xaf)}</strong></td>
        <td>${h.changed_by_pin || '-'}</td>
      </tr>`
    )
    .join('');
}

document.getElementById('btnTogglePin').addEventListener('click', async () => {
  const pin = document.getElementById('managerPinInput').value;
  try {
    const res = await api('/api/products/settings/pin', {
      method: 'POST',
      body: JSON.stringify({ current_pin: pin, pin_enabled: !state.pinEnabled })
    });
    state.pinEnabled = res.pin_enabled;
    showToast(state.pinEnabled ? 'Protection PIN activée.' : 'Protection PIN désactivée.');
    await loadPricesTab();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('shopSettingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pin = document.getElementById('managerPinInput').value;
  try {
    const res = await api('/api/products/settings/shop', {
      method: 'POST',
      body: JSON.stringify({
        shop_name: document.getElementById('shopNameInput').value,
        shop_address: document.getElementById('shopAddressInput').value,
        shop_phone: document.getElementById('shopPhoneInput').value,
        pin
      })
    });
    document.getElementById('shopTitle').textContent = res.shop_name;
    showToast('Informations de la boucherie enregistrées !');
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btnDownloadBackup').addEventListener('click', () => {
  if (state.staticMode) {
    const raw = localStorage.getItem('boucherie_static_db_v1') || '{}';
    const blob = new Blob([raw], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sauvegarde-boucherie-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('Sauvegarde téléchargée.');
  } else {
    window.open('/api/closing/backup', '_blank');
  }
});

// Initial load
loadDashboard();
