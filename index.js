const express = require("express");
const rateLimit = require("express-rate-limit");
const path = require("path");
const cors = require("cors");
const app = express();
const port = 3000;
const { open } = require("sqlite");
const sqlite3 = require("sqlite3");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
let dbPath = path.join(__dirname, "mydb.db");
let db = null;

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: {
    success: false,
    message: "Too many requests, please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: true,
});

app.use(limiter);

app.use(
  cors({
    origin: "http://localhost:5173",
    methods: "GET,PUT,POST,DELETE",
    credentials: true,
  }),
);

app.use(express.json());
const initializeDBAndServer = async () => {
  try {
    db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    });

    let createTableQuery = `
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL unique,
            password TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS books (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            author TEXT NOT NULL,
            rating INTEGER NOT NULL,
            rating_count INTEGER NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

    `;
    // CREATE TABLE IF NOT EXISTS user_books (
    //         id INTEGER PRIMARY KEY AUTOINCREMENT,
    //         user_id INTEGER NOT NULL,
    //         book_id INTEGER NOT NULL,
    //         FOREIGN KEY (user_id) REFERENCES users (id),
    //         FOREIGN KEY (book_id) REFERENCES books (id)
    //      );
    await db.exec(createTableQuery);

    app.listen(port, () => {
      console.log(`Server Running at http://localhost:${port}/`);
    });
  } catch (e) {
    console.log(`DB Error: ${e.message}`);
    process.exit(1);
  }
};

initializeDBAndServer();

//api
app.post("/register", async (request, response) => {
  const { name, email, password } = request.body;
  const hashedPassword = await bcrypt.hash(request.body.password, 10);
  const selectUserQuery = `SELECT * FROM users WHERE email = '${email}'`;
  const dbUser = await db.get(selectUserQuery);
  if (dbUser === undefined) {
    const insertQuery = `INSERT INTO users (name, email, password) VALUES ('${name}', '${email}', '${hashedPassword}')`;
    const dbResponse = await db.run(insertQuery);
    response.send("User Successfully Added");
  } else {
    response.status(400);
    response.send("User already exists");
  }
});

app.post("/login", async (request, response) => {
  const { email, password } = request.body;
  const selectQuery = `SELECT * FROM users WHERE email = '${email}'`;
  const dbResponse = await db.get(selectQuery);
  if (dbResponse === undefined) {
    response.status(400);
    response.send("Invalid user");
  } else {
    const isPasswordMatched = await bcrypt.compare(
      password,
      dbResponse.password,
    );
    if (isPasswordMatched === true) {
      const payload = {
        email: email,
      };
      const jwtToken = jwt.sign(payload, "MY_SECRET_TOKEN");
      response.send({ jwtToken });
      response.send("Login Success!");
    } else {
      response.status(400);
      response.send("Invalid Password");
    }
  }
});

const authenticateToken = async (req, res, next) => {
  //tokenVerification
  let jwtToken;
  const authHeader = req.headers["authorization"];
  if (authHeader !== undefined) {
    jwtToken = authHeader.split(" ")[1];
    if (jwtToken === undefined) {
      res.status(401);
      res.send("Invalid JWT Token");
    } else {
      jwt.verify(jwtToken, "MY_SECRET_TOKEN", async (error, payload) => {
        if (error) {
          res.status(401);
          res.send("Invalid JWT Token");
        } else {
          next();
        }
      });
    }
  } else {
    res.status(401);
    res.send("Please Provide JWT Token");
  }
};

app.post("/books", authenticateToken, async (request, response) => {
  const books = request.body;
  const insertQuery = `
    INSERT INTO books (title, author, rating, rating_count)
    VALUES (?, ?, ?, ?)
  `;
  for (const book of books) {
    await db.run(insertQuery, [
      book.title,
      book.author,
      book.rating,
      book.rating_count,
    ]);
  }
  response.send("Books Successfully Added");
});

app.get("/users", authenticateToken, async (request, response) => {
  const getQuery = `SELECT * FROM users`;
  const dbResponse = await db.all(getQuery);
  response.send(dbResponse);
});

app.get("/books/", async (request, response) => {
  const getQuery = `SELECT * FROM books`;
  const dbResponse = await db.all(getQuery);
  response.send(dbResponse);
});

app.put("/books/:bookId", authenticateToken, async (request, response) => {
  const { bookId } = request.params;
  const bookDetails = request.body;
  const updateQuery = `
    UPDATE books
    SET title = ?, author = ?, rating = ?, rating_count = ?
    WHERE id = ?
  `;
  const dbResponse = await db.run(updateQuery, [
    bookDetails.title,
    bookDetails.author,
    bookDetails.rating,
    bookDetails.rating_count,
    bookId,
  ]);
  response.send("Book Details Updated");
});

app.delete("/books/:bookId", authenticateToken, async (request, response) => {
  const { bookId } = request.params;
  const deleteQuery = `DELETE FROM books WHERE id = ?`;
  const dbResponse = await db.run(deleteQuery, [bookId]);
  response.send("Book Removed");
});

//foriegn key api
app.post("/users/:userId/books/:bookId", async (request, response) => {
  const { userId, bookId } = request.params;
  const insertQuery = `INSERT INTO user_books (user_id, book_id) VALUES (?, ?)`;
  const dbResponse = await db.run(insertQuery, [userId, bookId]);
  response.send("Book Added to User");
});

app.get("/users/:userId/books", async (request, response) => {
  const { userId } = request.params;
  const getQuery = `SELECT * FROM books join user_books on books.id = user_books.book_id join users on users.id = user_books.user_id WHERE user_books.user_id = ?`;
  const dbResponse = await db.all(getQuery, [userId]);
  response.send(dbResponse);
});

app.patch("/books/:bookId", async (request, response) => {
  const { bookId } = request.params;
  const bookDetails = request.body;
  const updateQuery = `
    UPDATE books
    SET title = ?, author = ?, rating = ?, rating_count = ?
    WHERE id = ?
  `;
  const dbResponse = await db.run(updateQuery, [
    bookDetails.title,
    bookDetails.author,
    bookDetails.rating,
    bookDetails.rating_count,
    bookId,
  ]);
  response.send("Book Details Updated");
});
