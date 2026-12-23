// Runs before the first paint: the saved theme and language, and whether this session has seen the opening.
try {
  const page = document.documentElement
  if (localStorage.getItem('sentinel-public-theme') === 'light') page.dataset.theme = 'light'
  page.lang = localStorage.getItem('sentinel-public-language') === 'fr' ? 'fr' : 'en'
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (still || sessionStorage.getItem('sentinel-opened')) page.dataset.opened = ''
  else {
    const started = performance.now()
    const close = () => {
      sessionStorage.setItem('sentinel-opened', '1')
      setTimeout(() => { page.dataset.opened = '' }, Math.max(0, 900 - (performance.now() - started)))
    }
    window.addEventListener('sentinel-ready', close, { once: true })
    // A slow connection never waits behind the opening.
    setTimeout(close, 4000)
  }
} catch {
  document.documentElement.dataset.opened = ''
}
