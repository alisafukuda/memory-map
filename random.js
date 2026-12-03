// "Random memory": flies to a memory other than the last one opened, then opens it.
const randomButton = document.createElement('button');
randomButton.type = 'button';
randomButton.className = 'random';
randomButton.textContent = 'Random memory';
document.querySelector('.map-side').appendChild(randomButton);

randomButton.addEventListener('click', () => {
  const choices = entries.filter((e) => e !== current);
  const pick = choices[Math.floor(Math.random() * choices.length)] || entries[0];
  if (!pick) return;
  reset(); // Stops any constellation or earlier flight.
  document.querySelectorAll('.areas button').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.area.toLowerCase() === pick.area.toLowerCase()));
  });
  fly([pick], () => showEntry(pick));
});
