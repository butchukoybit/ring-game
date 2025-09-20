const express = require("express");
const mysql = require("mysql");
const cors = require("cors");
const os = require("os");

const app = express();
app.use(cors());
app.use(express.json());

// MySQL connection
// const db = mysql.createConnection({
//   host: "localhost",
//   user: "root", // change if needed
//   password: "", // change if needed
//   database: "ring_game"
// });

const db = mysql.createConnection({
  host: process.env.DB_HOST,     
  user: process.env.DB_USER,     
  password: process.env.DB_PASS, 
  database: process.env.DB_NAME  
});


db.connect(err => {
  if (err) throw err;
  console.log("MySQL connected");
});

// ✅ Get players & rankings
app.get("/players", (req, res) => {
  db.query(
    "SELECT * FROM players ORDER BY wins DESC, reachedAt ASC",
    (err, result) => {
      if (err) throw err;
      let rank = 1;
      result.forEach((player, index) => {
        // if (index > 0 && player.wins < result[index - 1].wins) {
        //   rank = index + 1;
        // }
        rank = index + 1;
        player.rank = rank;
      });
      res.json(result);
    }
  );
});

// ✅ Current match + queue
app.get("/queue", (req, res) => {
  db.query("SELECT * FROM players", (err, results) => {
    if (err) throw err;

    const playerRed = results.find(p => p.side === "red");
    const playerBlue = results.find(p => p.side === "blue");
    const waitingQueue = results
      .filter(p => p.side === null)
      .sort((a, b) => a.position - b.position);

    res.json({
      playerRed,
      playerBlue,
      queue: waitingQueue
    });
  });
});

// ✅ Record match result – winner stays same side
app.post("/match", (req, res) => {
  const { winnerId, loserId, raceTo } = req.body;

  // Add win to winner
  db.query("UPDATE players SET wins = wins + 1, reachedAt = NOW() WHERE id = ?", [winnerId], err => {
    if (err) throw err;

    // Check if winner reached raceTo
    db.query("SELECT * FROM players WHERE id = ?", [winnerId], (err, winRes) => {
      if (err) throw err;
      const winner = winRes[0];

      // if (winner.wins >= raceTo && !winner.reachedAt) {
      //   // Set reachedAt time
      //   db.query(
      //     "UPDATE players SET reachedAt = NOW() WHERE id = ?",
      //     [winnerId],
      //     err => {
      //       if (err) throw err;
      //     }
      //   );
      // }

      // Get loser's side
      db.query("SELECT side FROM players WHERE id = ?", [loserId], (err, loserRes) => {
        if (err) throw err;
        const loserSide = loserRes[0].side;

        // Get next player from queue
        db.query(
          "SELECT * FROM players WHERE side IS NULL ORDER BY position ASC LIMIT 1",
          (err, nextRes) => {
            if (err) throw err;
            if (nextRes.length === 0)
              return res.json({ message: "No more players in queue" });

            const nextPlayer = nextRes[0];

            // Move loser to back of queue
            db.query("SELECT COALESCE(MAX(position), 0) AS maxPos FROM players", (err, posRes) => {
              if (err) throw err;
              const maxPos = posRes[0].maxPos;

              db.query(
                "UPDATE players SET position = ?, side = NULL WHERE id = ?",
                [maxPos + 1, loserId],
                err => {
                  if (err) throw err;

                  // Place next player into loser's side
                  db.query(
                    "UPDATE players SET side = ?, position = NULL WHERE id = ?",
                    [loserSide, nextPlayer.id],
                    err => {
                      if (err) throw err;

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
    if (err) throw err;
    res.json({ message: "Name updated" });
  });
});

// ✅ Reset game
app.post("/reset", (req, res) => {
  db.query(
    "UPDATE players SET wins = 0, reachedAt = NULL, position = id, side = NULL",
    err => {
      if (err) throw err;
      // Assign first 2 players as red and blue
      db.query("UPDATE players SET side = 'red', position = NULL WHERE id = 1");
      db.query("UPDATE players SET side = 'blue', position = NULL WHERE id = 2");
      res.json({ message: "Game reset" });
    }
  );
});

// ✅ Helper to get local IP
// function getLocalIP() {
//   const interfaces = os.networkInterfaces();
//   for (let iface of Object.values(interfaces)) {
//     for (let config of iface) {
//       if (config.family === "IPv4" && !config.internal) {
//         return config.address;
//       }
//     }
//   }
//   return "localhost";
// }

// ✅ Start server on LAN
app.listen(5000, "0.0.0.0", () => {
  console.log(`Backend running on:`);
  console.log(`   Local:   http://localhost:5000`);
  console.log(`   Network: http://${getLocalIP()}:5000`);
});
