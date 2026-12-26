/* Clicking a publication figure enlarges it in place. */
const viewer = document.querySelector('#publication-viewer');

if (viewer?.showModal) {
  const picture = viewer.querySelector('img');
  for (const link of document.querySelectorAll('.pub-fig')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      const image = link.querySelector('img');
      picture.src = image.currentSrc || image.src;
      viewer.querySelector('p').textContent = image.alt;
      viewer.showModal();
    });
  }
  viewer.querySelector('button').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  viewer.addEventListener('close', () => picture.removeAttribute('src'));
}
