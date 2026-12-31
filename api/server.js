import { createServer } from 'node:http';
import pg from 'pg';

const db = new pg.Pool({ connectionTimeoutMillis: 3000 });
db.on('error', console.error);

await db.query(`
  CREATE TABLE IF NOT EXISTS choices (
    name text PRIMARY KEY,
    votes integer NOT NULL DEFAULT 0
  );
  INSERT INTO choices (name) VALUES ('Burgers'), ('Pizza'), ('Sushi'), ('Tacos')
  ON CONFLICT DO NOTHING;
  CREATE TABLE IF NOT EXISTS voters (
    name text PRIMARY KEY
  );
  ALTER TABLE voters ADD COLUMN IF NOT EXISTS display_name text;
  ALTER TABLE voters ADD COLUMN IF NOT EXISTS choice text REFERENCES choices(name);
  CREATE TABLE IF NOT EXISTS poll_state (
    id integer PRIMARY KEY,
    closed boolean NOT NULL DEFAULT false
  );
  INSERT INTO poll_state (id) VALUES (1) ON CONFLICT DO NOTHING;
`);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readVoterName(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > 4096) {
      throw new RequestError(400, 'Enter a name up to 100 characters.');
    }
  }

  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new RequestError(400, 'Enter your name to vote.');
  }

  if (typeof data?.name !== 'string' || !data.name.trim()) {
    throw new RequestError(400, 'Enter your name to vote.');
  }

  const name = data.name.trim();
  if (name.length > 100) {
    throw new RequestError(400, 'Enter a name up to 100 characters.');
  }

  return name;
}

async function castVote(choice, name) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT closed FROM poll_state WHERE id = 1 FOR UPDATE');
    if (rows[0].closed) {
      await client.query('ROLLBACK');
      return { status: 409, error: 'This poll is closed. Voting has ended.' };
    }

    const result = await client.query('UPDATE choices SET votes = votes + 1 WHERE name = $1', [choice]);
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return { status: 404, error: 'Unknown choice' };
    }

    const voter = await client.query(
      'INSERT INTO voters (name, display_name, choice) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING name',
      [name.toLowerCase(), name, choice]
    );
    if (!voter.rowCount) {
      await client.query('ROLLBACK');
      return { status: 409, error: 'This name has already voted.' };
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

createServer(async (req, res) => {
  function send(status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }

  try {
    const vote = req.url.match(/^\/api\/vote\/([A-Za-z]+)$/);
    if (req.method === 'POST' && vote) {
      const name = await readVoterName(req);
      const rejection = await castVote(vote[1], name);
      if (rejection) return send(rejection.status, { error: rejection.error });
    } else if (req.method === 'POST' && req.url === '/api/close') {
      await db.query('UPDATE poll_state SET closed = true WHERE id = 1');
    } else if (req.method === 'POST' && req.url === '/api/reset') {
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query('UPDATE poll_state SET closed = false WHERE id = 1');
        await client.query('UPDATE choices SET votes = 0');
        await client.query('DELETE FROM voters');
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    } else if (req.method !== 'GET' || req.url !== '/api/results') {
      return send(404, { error: 'Unknown route' });
    }

    const { rows } = await db.query(`
      SELECT choices.name, choices.votes, poll_state.closed,
        CASE WHEN poll_state.closed THEN (
          SELECT COALESCE(json_agg(voters.display_name ORDER BY voters.name), '[]'::json)
          FROM voters WHERE voters.choice = choices.name
        ) ELSE '[]'::json END AS voters
      FROM choices CROSS JOIN poll_state ORDER BY choices.name
    `);
    send(200, {
      closed: rows[0].closed,
      choices: rows.map(({ name, votes, voters }) => ({
        name,
        votes,
        voters: rows[0].closed ? voters : undefined
      }))
    });
  } catch (error) {
    if (error instanceof RequestError) return send(error.status, { error: error.message });
    console.error(error);
    send(503, { error: 'Database unavailable' });
  }
}).listen(3000, () => console.log('Lunch poll API listening on port 3000'));
