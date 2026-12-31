const menu = {
  Burgers: ['🍔', '#fff0cc', '#f1b438'],
  Pizza: ['🍕', '#ffe5d8', '#f27c50'],
  Sushi: ['🍣', '#ffe5ed', '#e882a0'],
  Tacos: ['🌮', '#e4f3d9', '#78b44f']
};

const statusLabel = document.querySelector('#status');
const reset = document.querySelector('#reset');
const error = document.querySelector('#error');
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
  button.onclick = () => enqueue('vote/' + name);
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
async function update(action = 'results') {
  busy = true;
  try {
    const response = await fetch('/api/' + action, {
      method: action === 'results' ? 'GET' : 'POST',
      signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) throw new Error('Request failed');
    render(await response.json());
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
function enqueue(action) {
  pending = pending.then(() => update(action));
}
reset.onclick = () => {
  if (confirm('Clear all votes for everyone?')) enqueue('reset');
};
setInterval(() => {
  if (!busy) enqueue('results');
}, 2000);
