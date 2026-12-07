document.addEventListener('DOMContentLoaded', function() {
  const headerInner = document.querySelector('.md-header__inner');
  if (!headerInner) return;

  // Determine current language from URL
  const isEnglish = window.location.pathname.includes('/en/');
  const currentLang = isEnglish ? 'en' : 'ru';
  const otherLang = isEnglish ? 'ru' : 'en';
  const otherLangName = isEnglish ? 'Русский' : 'English';

  // Build link to other language version of current page
  let otherLink;
  if (isEnglish) {
    // On English page, remove /en/ from path to get Russian version
    otherLink = window.location.pathname.replace(/\/en\//, '/');
    if (otherLink.endsWith('/en/README.md') || otherLink.endsWith('/en/')) {
      otherLink = otherLink.replace(/\/en\/README\.md$/, '/').replace(/\/en\/$/, '/');
    }
  } else {
    // On Russian page, add /en/ after domain
    const path = window.location.pathname;
    if (path === '/' || path === '') {
      otherLink = '/en/';
    } else {
      otherLink = '/en' + path;
    }
  }

  // Get absolute URL
  const baseUrl = window.location.origin;
  const absoluteLink = baseUrl + otherLink;

  // Create language switcher button
  const langSwitcher = document.createElement('div');
  langSwitcher.className = 'md-header__option md-language';
  langSwitcher.innerHTML = `
    <a href="${absoluteLink}" class="md-header__button md-icon" title="${otherLangName}" aria-label="${otherLangName}">
      <svg class="md-icon" viewBox="0 0 24 24" width="24" height="24">
        <path d="M0 0h24v24H0z" fill="currentColor"/>
        <path d="M2 6h20v12H2z" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M6 6h6v6H6z" fill="currentColor"/>
        <path d="M18 18h-6v-6h6z" fill="currentColor"/>
      </svg>
    </a>
  `;

  // Insert after palette toggle
  const paletteForm = headerInner.querySelector('.md-header__option[data-md-component="palette"]');
  if (paletteForm) {
    paletteForm.parentNode.insertBefore(langSwitcher, paletteForm.nextSibling);
  } else {
    // Fallback: append before search
    const searchLabel = headerInner.querySelector('.md-header__button[for="__search"]');
    if (searchLabel) {
      searchLabel.parentNode.insertBefore(langSwitcher, searchLabel);
    } else {
      headerInner.appendChild(langSwitcher);
    }
  }

  // Add styles for the language switcher
  const style = document.createElement('style');
  style.textContent = `
    .md-language .md-icon {
      width: 20px;
      height: 20px;
    }
    .md-language svg {
      display: block;
    }
  `;
  document.head.appendChild(style);
});
