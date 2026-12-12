// Keyboard, mouse and touch input.
// Held movement keys are tracked as a stack so the most recently pressed
// direction wins and releasing it falls back to the previous key — that is
// what makes cornering feel smooth instead of sticky.

const KEY_DIRECTIONS = {
  ArrowUp: 'n', KeyW: 'n',
  ArrowRight: 'e', KeyD: 'e',
  ArrowDown: 's', KeyS: 's',
  ArrowLeft: 'w', KeyA: 'w',
};

const KEY_ACTIONS = {
  Space: 'flare',
  KeyC: 'chalk',
  KeyQ: 'compass',
  KeyE: 'compass',
  KeyP: 'pause',
  KeyR: 'restart',
  KeyM: 'mute',
  Enter: 'confirm',
  Escape: 'pause',
};

// callbacks: { onDirection(dirIdOrNull), onAction(action), onCanvasPoint(x, y), onAnyGesture() }
export function attachInput(canvas, callbacks) {
  const heldStack = [];

  function currentDirection() {
    return heldStack.length ? heldStack[heldStack.length - 1] : null;
  }

  window.addEventListener('keydown', (event) => {
    callbacks.onAnyGesture();
    const direction = KEY_DIRECTIONS[event.code];
    if (direction) {
      event.preventDefault();
      if (!heldStack.includes(direction)) heldStack.push(direction);
      callbacks.onDirection(currentDirection());
      return;
    }
    const action = KEY_ACTIONS[event.code];
    if (action) {
      if (event.code === 'Space') event.preventDefault();
      if (!event.repeat) callbacks.onAction(action);
    }
  });

  window.addEventListener('keyup', (event) => {
    const direction = KEY_DIRECTIONS[event.code];
    if (!direction) return;
    const index = heldStack.indexOf(direction);
    if (index !== -1) heldStack.splice(index, 1);
    callbacks.onDirection(currentDirection());
  });

  window.addEventListener('blur', () => {
    heldStack.length = 0;
    callbacks.onDirection(null);
  });

  // Mouse: click a corridor cell and the lantern keeper walks there.
  canvas.addEventListener('pointerdown', (event) => {
    callbacks.onAnyGesture();
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    callbacks.onCanvasPoint(x, y);
  });

  // Touch: swipe to steer, tap to walk to a cell.
  let touchStart = null;
  canvas.addEventListener('touchstart', (event) => {
    callbacks.onAnyGesture();
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  canvas.addEventListener('touchend', (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.hypot(dx, dy) > 28) {
      const direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n');
      callbacks.onDirection(direction);
      window.setTimeout(() => callbacks.onDirection(null), 420);
    }
  }, { passive: true });
}
