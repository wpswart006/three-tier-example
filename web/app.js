const menu = {
  Burgers: ['🍔', '#fff0cc', '#f1b438'],
  Pizza: ['🍕', '#ffe5d8', '#f27c50'],
  Sushi: ['🍣', '#ffe5ed', '#e882a0'],
  Tacos: ['🌮', '#e4f3d9', '#78b44f']
};

const statusLabel = document.querySelector('#status');
const reset = document.querySelector('#reset');
const error = document.querySelector('#error');
const nameInput = document.querySelector('#name');
const rows = new Map();
let busy = false;

function createRow(name) {
  const [icon, tint, accent] = menu[name];
  const row = document.querySelector('template').content.firstElementChild.cloneNode(true);
  row.style.setProperty('--tint', tint);
  row.style.setProperty('--accent', accent);
  row.querySelector('.icon').textContent = icon;
  row.querySelector('b').textContent = name;
  const button = row.querySelector('button');
  button.setAttribute('aria-label', 'Vote for ' + name);
  button.onclick = () => {
    const voterName = nameInput.value.trim();
    if (!voterName) {
      error.textContent = 'Enter your name to vote.';
      nameInput.focus();
      return;
    }
    enqueue('vote/' + name, voterName);
  };
  document.querySelector('#choices').append(row);
  rows.set(name, row);
  return row;
}

function render(results) {
  const total = results.reduce((sum, item) => sum + item.votes, 0);
  document.querySelector('#total').textContent = total + (total === 1 ? ' vote' : ' votes');
  reset.disabled = !total;
  for (const { name, votes } of results) {
    const row = rows.get(name) || createRow(name);
    const percent = total ? Math.round(100 * votes / total) : 0;
    row.querySelector('.label span').textContent = votes + ' · ' + percent + '%';
    row.querySelector('.track div').style.width = percent + '%';
  }
}

// Serialize clicks so a slower background refresh cannot overwrite a new vote.
async function update(action = 'results', voterName) {
  busy = true;
  try {
    const options = {
      method: action === 'results' ? 'GET' : 'POST',
      signal: AbortSignal.timeout(6000)
    };
    if (voterName !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify({ name: voterName });
    }

    const response = await fetch('/api/' + action, options);
    const data = await response.json();
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) {
        error.textContent = data.error || 'Your vote couldn’t be counted.';
        return;
      }
      throw new Error('Request failed');
    }
    render(data);
    statusLabel.textContent = 'Live results';
    statusLabel.classList.add('live');
    error.textContent = '';
  } catch {
    statusLabel.textContent = 'Reconnecting…';
    statusLabel.classList.remove('live');
    error.textContent = 'Couldn’t reach the poll. Check the totals when it reconnects.';
  } finally {
    busy = false;
  }
}

let pending = update();
function enqueue(action, voterName) {
  pending = pending.then(() => update(action, voterName));
}
nameInput.addEventListener('input', () => {
  error.textContent = '';
});
reset.onclick = () => {
  if (confirm('Clear all votes and voter names for everyone?')) enqueue('reset');
};
setInterval(() => {
  if (!busy) enqueue('results');
}, 2000);
