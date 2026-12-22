window.addEventListener('load', () => {
  const preloader = document.querySelector('.cs-page-loading');
  if (!preloader) return;
  preloader.classList.remove('active');
  setTimeout(() => preloader.remove(), 1000);
});
