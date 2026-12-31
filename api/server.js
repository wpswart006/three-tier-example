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
`);

createServer(async (req, res) => {
  function send(status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }

  try {
    const vote = req.url.match(/^\/api\/vote\/([A-Za-z]+)$/);
    if (req.method === 'POST' && vote) {
      const result = await db.query('UPDATE choices SET votes = votes + 1 WHERE name = $1', [vote[1]]);
      if (!result.rowCount) return send(404, { error: 'Unknown choice' });
    } else if (req.method === 'POST' && req.url === '/api/reset') {
      await db.query('UPDATE choices SET votes = 0');
    } else if (req.method !== 'GET' || req.url !== '/api/results') {
      return send(404, { error: 'Unknown route' });
    }

    const { rows } = await db.query('SELECT name, votes FROM choices ORDER BY name');
    send(200, rows);
  } catch (error) {
    console.error(error);
    send(503, { error: 'Database unavailable' });
  }
}).listen(3000, () => console.log('Lunch poll API listening on port 3000'));
