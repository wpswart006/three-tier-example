import assert from 'node:assert/strict';
import test from 'node:test';

const api = process.env.POLL_API_URL || 'http://127.0.0.1:8169/api';

async function request(path, { name, rawBody } = {}) {
  const options = { method: path === 'results' ? 'GET' : 'POST' };
  if (rawBody !== undefined || name !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = rawBody !== undefined ? rawBody : JSON.stringify({ name });
  }
  const response = await fetch(`${api}/${path}`, options);
  return { status: response.status, body: await response.json() };
}

function total(poll, choice) {
  return poll.choices.find((item) => item.name === choice).votes;
}

// Run against the Compose app. This integration test resets the poll.
test('voting requires a name and allows one vote per case-insensitive name', async (t) => {
  t.after(() => request('reset'));
  await request('reset');

  let response = await request('vote/Pizza', { rawBody: '{}' });
  assert.equal(response.status, 400);
  assert.match(response.body.error, /name/i);

  response = await request('vote/Pizza', { name: '   ' });
  assert.equal(response.status, 400);
  assert.equal(total((await request('results')).body, 'Pizza'), 0);

  response = await request('vote/Pizza', { name: 'Alice' });
  assert.equal(response.status, 200);
  assert.equal(total(response.body, 'Pizza'), 1);
  assert.ok(response.body.choices.every((item) => item.voters === undefined));
  assert.equal(JSON.stringify(response.body).includes('Alice'), false);

  response = await request('vote/Burgers', { name: 'Alice' });
  assert.equal(response.status, 409);
  const duplicateResults = (await request('results')).body;
  assert.equal(total(duplicateResults, 'Burgers'), 0);
  assert.equal(total(duplicateResults, 'Pizza'), 1);

  response = await request('vote/Sushi', { name: '  ALICE  ' });
  assert.equal(response.status, 409);
  assert.equal(total((await request('results')).body, 'Sushi'), 0);

  response = await request('vote/Sushi', { name: 'Bob' });
  assert.equal(response.status, 200);
  assert.equal(total(response.body, 'Sushi'), 1);

  const concurrent = await Promise.all([
    request('vote/Burgers', { name: 'Carol' }),
    request('vote/Tacos', { name: 'carol' })
  ]);
  assert.deepEqual(concurrent.map((item) => item.status).sort(), [200, 409]);
  const results = (await request('results')).body;
  assert.equal(total(results, 'Burgers') + total(results, 'Tacos'), 1);

  response = await request('reset');
  assert.equal(response.status, 200);
  assert.equal(response.body.closed, false);
  assert.ok(response.body.choices.every((item) => item.votes === 0));

  response = await request('vote/Pizza', { name: 'Alice' });
  assert.equal(response.status, 200, 'reset should allow names to vote again');
});

test('closing ends voting and reveals who voted for each option', async (t) => {
  t.after(() => request('reset'));
  await request('reset');
  await request('vote/Pizza', { name: 'Alice' });
  await request('vote/Pizza', { name: 'Charlie' });
  await request('vote/Tacos', { name: 'Bob' });

  let response = await request('close');
  assert.equal(response.status, 200);
  assert.equal(response.body.closed, true);
  assert.equal(total(response.body, 'Pizza'), 2);
  assert.equal(total(response.body, 'Tacos'), 1);
  assert.deepEqual(response.body.choices.find((item) => item.name === 'Pizza').voters, ['Alice', 'Charlie']);
  assert.deepEqual(response.body.choices.find((item) => item.name === 'Tacos').voters, ['Bob']);
  assert.deepEqual(response.body.choices.find((item) => item.name === 'Sushi').voters, []);

  response = await request('vote/Sushi', { name: 'Carol' });
  assert.equal(response.status, 409);
  assert.match(response.body.error, /closed/i);

  response = await request('results');
  assert.equal(response.body.closed, true, 'closed state should survive refreshes');
  assert.equal(total(response.body, 'Sushi'), 0);
  assert.equal(total(response.body, 'Pizza'), 2);
  assert.equal(total(response.body, 'Tacos'), 1);
  assert.deepEqual(response.body.choices.find((item) => item.name === 'Pizza').voters, ['Alice', 'Charlie']);

  response = await request('close');
  assert.equal(response.status, 200, 'closing an already closed poll should be safe');

  response = await request('reset');
  assert.equal(response.status, 200);
  assert.equal(response.body.closed, false);
  assert.ok(response.body.choices.every((item) => item.votes === 0));
  assert.ok(response.body.choices.every((item) => item.voters === undefined));

  response = await request('vote/Sushi', { name: 'Carol' });
  assert.equal(response.status, 200, 'reset should reopen the poll');
});
