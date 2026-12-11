/**
 * Controls the transition from the start screen to the game scene.
 *
 * The game markup is present from the beginning so the legacy engine can
 * initialize normally, but it stays inaccessible until the player chooses
 * Play.
 */
export function setupGameEntry(root: Pick<Document, 'getElementById' | 'querySelector'> = document): void {
  const playButton = root.getElementById('play-game');
  const game = root.getElementById('game');
  const startScreen = root.querySelector('.settings-page');

  if (!(playButton instanceof HTMLButtonElement) || !(game instanceof HTMLElement)) return;

  playButton.disabled = false;
  playButton.setAttribute('aria-controls', 'game');
  playButton.setAttribute('aria-expanded', 'false');

  playButton.addEventListener('click', () => {
    game.hidden = false;
    game.removeAttribute('aria-hidden');
    playButton.setAttribute('aria-expanded', 'true');
    playButton.disabled = true;

    if (startScreen instanceof HTMLElement) startScreen.hidden = true;
  }, { once: true });
}
