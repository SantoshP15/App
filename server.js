const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const crypto = require("crypto");

const app = express();
app.use(cors());
app.use(express.json());

const path = require("path");
app.use("/static", express.static(path.join(__dirname, "static")));
app.use("/templates", express.static(path.join(__dirname, "templates")));
app.use(express.static(path.join(__dirname, "templates")));

app.get("/", (req, res) => {
    res.redirect("/login.html");
});

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return `scrypt$${salt}$${derived}`;
}

function verifyPassword(inputPassword, storedPassword) {
    if (!storedPassword) return false;
    if (storedPassword.startsWith("scrypt$")) {
        const parts = storedPassword.split("$");
        if (parts.length !== 3) return false;
        const [, salt, storedHex] = parts;
        const derivedBuf = crypto.scryptSync(inputPassword, salt, 64);
        const storedBuf = Buffer.from(storedHex, "hex");
        return derivedBuf.length === storedBuf.length && crypto.timingSafeEqual(derivedBuf, storedBuf);
    }
    const inputBuf = Buffer.from(inputPassword, "utf8");
    const storedBuf = Buffer.from(storedPassword, "utf8");
    return inputBuf.length === storedBuf.length && crypto.timingSafeEqual(inputBuf, storedBuf);
}

function formatDisplayName(username, displayName) {
    if (displayName && displayName.trim()) return displayName.trim();
    const base = username.split(".")[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
}

// 1. Connect to MySQL
const db = mysql.createConnection({
    host: "localhost",
    user: "root",          
    password: "untitled09", 
    database: "officedb"
});

db.connect((err) => {
    if (err) {
        console.error("MySQL connection failed:", err.message);
        return;
    }
    console.log("Connected to MySQL database!");

    const createUsersTableSql = `
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(100) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            role VARCHAR(50) NOT NULL DEFAULT 'employee',
            display_name VARCHAR(100) NULL
        )
    `;

    // db.query(createUsersTableSql, (tableErr) => {
    //     if (tableErr) {
    //         console.error("Failed to ensure users table:", tableErr.message);
    //         return;
    //     }
    //     db.query("SELECT COUNT(*) AS count FROM users", (countErr, rows) => {
    //         if (countErr || rows[0].count > 0) return;

    //         const seedUsers = [
    //             ["admin", hashPassword("asap@2026"), "admin", "Admin"],
    //             ["santosh", hashPassword("asap@2026"), "employee", "Santosh"],
    //             ["shubh", hashPassword("asap@2026"), "employee", "Shubh"],
    //             ["mihir", hashPassword("asap@2026"), "employee", "Mihir"],
    //             ["ashish", hashPassword("asap@2026"), "employee", "Ashish"],
    //             ["yo", hashPassword("mama123"), "employee", "Yo"]
    //         ];

    //         db.query(
    //             "INSERT INTO users (username, password, role, display_name) VALUES ?",
    //             [seedUsers],
    //             (seedErr) => {
    //                 if (seedErr) {
    //                     console.error("Failed to seed users:", seedErr.message);
    //                 } else {
    //                     console.log("Seeded default users into officedb.users");
    //                 }
    //             }
    //         );
    //     });
    // });
});

// Login verification against SQL users table
app.post("/api/login", (req, res) => {
    const username = (req.body.username || "").trim();
    const password = (req.body.password || "").trim();

    if (!username || !password) {
        return res.status(400).json({ error: "Please enter both username and password." });
    }

    const sql = "SELECT id, username, password, role, display_name FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1";
    db.query(sql, [username], (err, results) => {
        if (err) return res.status(500).json({ error: "Database error" });
        if (results.length === 0) {
            return res.status(401).json({ error: "Invalid username or password. Please try again." });
        }

        const user = results[0];
        if (!verifyPassword(password, user.password)) {
            return res.status(401).json({ error: "Invalid username or password. Please try again." });
        }

        const role = user.role || (user.username.toLowerCase() === "admin" ? "admin" : "employee");
        const displayName = formatDisplayName(user.username, user.display_name);

        res.json({
            success: true,
            username: user.username,
            displayName,
            role
        });
    });
});

// 2. Get attendance records (Admin gets all, employee gets their own)
app.get("/api/attendance", (req, res) => {
    const { name, role } = req.query;

    if (role === "admin") {
        db.query("SELECT * FROM attendance_records ORDER BY id ASC", (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    } else {
        db.query("SELECT * FROM attendance_records WHERE LOWER(name) = LOWER(?) ORDER BY id ASC", [name], (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    }
});

// 3. Save Punch-In record
app.post("/api/attendance/in", (req, res) => {
    const { name, location, date, inTime, remarks } = req.body;
    const sql = "INSERT INTO attendance_records (name, location, date, in_time, out_time, remarks) VALUES (?, ?, ?, ?, '--:--', ?)";

    db.query(sql, [name, location, date, inTime, remarks], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: result.insertId });
    });
});

// 4. Update Punch-Out record
app.put("/api/attendance/out/:id", (req, res) => {
    const { outTime, remarks } = req.body;
    const sql = "UPDATE attendance_records SET out_time = ?, remarks = ? WHERE id = ?";

    db.query(sql, [outTime, remarks, req.params.id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

app.listen(3000, () => {
    console.log("Server running on http://localhost:3000");
});