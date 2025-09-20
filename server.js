const express = require("express");
const mysql = require("mysql");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// ✅ MySQL connection (use Render environment variables)
const db = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME
});

db.connect(err => {
  if (err) {
    console.error("❌ MySQL connection failed:", err);
    return;
  }
  console.log("✅ MySQL connected");
});

// ✅ Get players & rankings
app.get("/players", (req, res) => {
  db.query(
    "SELECT * FROM players ORDER BY wins DESC, reachedAt ASC",
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message });

      result.forEach((player, index) => {
        player.rank = index + 1;
      });

      res.json(result);
    }
  );
});

// ✅ Current match + queue
app.get("/queue", (req, res) => {
  db.query("SELECT * FROM players", (err, results) => {
    if (err) return res.status(500).json({ error: err.message });

    const playerRed = results.find(p => p.side === "red");
    const playerBlue = results.find(p => p.side === "blue");
    const waitingQueue = results
      .filter(p => p.side === null)
      .sort((a, b) => a.position - b.position);

    res.json({ playerRed, playerBlue, queue: waitingQueue });
  });
});

// ✅ Record match result – winner stays same side
app.post("/match", (req, res) => {
  const { winnerId, loserId, raceTo } = req.body;

  db.query("UPDATE players SET wins = wins + 1, reachedAt = NOW() WHERE id = ?", [winnerId], err => {
    if (err) return res.status(500).json({ error: err.message });

    db.query("SELECT * FROM players WHERE id = ?", [winnerId], (err, winRes) => {
      if (err) return res.status(500).json({ error: err.message });
      const winner = winRes[0];

      db.query("SELECT side FROM players WHERE id = ?", [loserId], (err, loserRes) => {
        if (err) return res.status(500).json({ error: err.message });
        const loserSide = loserRes[0].side;

        db.query(
          "SELECT * FROM players WHERE side IS NULL ORDER BY position ASC LIMIT 1",
          (err, nextRes) => {
            if (err) return res.status(500).json({ error: err.message });
            if (nextRes.length === 0)
              return res.json({ message: "No more players in queue" });

            const nextPlayer = nextRes[0];

            db.query("SELECT COALESCE(MAX(position), 0) AS maxPos FROM players", (err, posRes) => {
              if (err) return res.status(500).json({ error: err.message });
              const maxPos = posRes[0].maxPos;

              db.query(
                "UPDATE players SET position = ?, side = NULL WHERE id = ?",
                [maxPos + 1, loserId],
                err => {
                  if (err) return res.status(500).json({ error: err.message });

                  db.query(
                    "UPDATE players SET side = ?, position = NULL WHERE id = ?",
                    [loserSide, nextPlayer.id],
                    err => {
                      if (err) return res.status(500).json({ error: err.message });

                      if (winner.wins >= raceTo) {
                        return res.json({
                          message: `Winner: ${winner.name}`,
                          gameOver: true
                        });
                      }
                      res.json({ message: "Match recorded", gameOver: false });
                    }
                  );
                }
              );
            });
          }
        );
      });
    });
  });
});

// ✅ Update player name
app.post("/player/:id/name", (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  db.query("UPDATE players SET name = ? WHERE id = ?", [name, id], err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: "Name updated" });
  });
});

// ✅ Reset game
app.post("/reset", (req, res) => {
  db.query(
    "UPDATE players SET wins = 0, reachedAt = NULL, position = id, side = NULL",
    err => {
      if (err) return res.status(500).json({ error: err.message });
      db.query("UPDATE players SET side = 'red', position = NULL WHERE id = 1");
      db.query("UPDATE players SET side = 'blue', position = NULL WHERE id = 2");
      res.json({ message: "Game reset" });
    }
  );
});

// ✅ Start server (Render requires process.env.PORT)
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Backend running on port ${PORT}`);
});
