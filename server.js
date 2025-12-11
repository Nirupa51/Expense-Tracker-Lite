const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcrypt');

const app = express();
const PORT = 5000;
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const EXPENSES_FILE = path.join(DATA_DIR, 'expenses.json');
const LIMITS_FILE = path.join(DATA_DIR, 'limits.json');

// Middleware - CORS must be before other middleware
app.use(cors({
  origin: 'http://localhost:5000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session configuration
app.use(
  session({
    secret: 'expense-tracker-secret-key-2024',
    resave: false,
    saveUninitialized: false,
    cookie: { 
      secure: false, 
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000,
      sameSite: 'lax'
    }
  })
);

// Serve static files
app.use(express.static('public'));

// Helper Functions
const readFile = (filePath, defaultValue = []) => {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(defaultValue, null, 2));
      return defaultValue;
    }
    const data = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Error reading ${filePath}:`, error);
    return defaultValue;
  }
};

const writeFile = (filePath, data) => {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error(`Error writing ${filePath}:`, error);
    return false;
  }
};

const generateId = () => Date.now().toString() + Math.random().toString(36).substr(2, 9);

// Middleware to check if user is authenticated
const isAuthenticated = (req, res, next) => {
  if (req.session && req.session.userId) {
    next();
  } else {
    res.status(401).json({ error: 'Unauthorized. Please log in.' });
  }
};

// Auth Routes
app.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    
    if (username.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters long' });
    }
    
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }
    
    const users = readFile(USERS_FILE);
    
    if (users.find((user) => user.username === username)) {
      return res.status(400).json({ error: 'Username already exists' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = { id: generateId(), username, password: hashedPassword };
    users.push(user);
    
    if (writeFile(USERS_FILE, users)) {
      res.status(201).json({ message: 'User registered successfully' });
    } else {
      res.status(500).json({ error: 'Failed to register user' });
    }
  } catch (error) {
    console.error('Error registering user:', error);
    res.status(500).json({ error: 'Internal server error: ' + error.message });
  }
});

app.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    
    const users = readFile(USERS_FILE);
    const user = users.find((u) => u.username === username);
    
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const passwordMatch = await bcrypt.compare(password, user.password);
    
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    req.session.userId = user.id;
    req.session.username = user.username;
    
    res.json({ message: 'Login successful', username: user.username });
  } catch (error) {
    console.error('Error logging in:', error);
    res.status(500).json({ error: 'Internal server error: ' + error.message });
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Error logging out:', err);
      return res.status(500).json({ error: 'Failed to log out' });
    }
    res.clearCookie('connect.sid');
    res.json({ message: 'Logout successful' });
  });
});

app.get('/session', (req, res) => {
  if (req.session && req.session.userId) {
    res.json({ loggedIn: true, username: req.session.username || '' });
  } else {
    res.json({ loggedIn: false });
  }
});

// Expense Routes (Protected)
app.post('/addExpense', isAuthenticated, (req, res) => {
  try {
    const { name, amount, category, date } = req.body;
    
    if (!name || !amount) {
      return res.status(400).json({ error: 'Name and amount are required' });
    }
    
    const expenses = readFile(EXPENSES_FILE);
    const newExpense = {
      id: generateId(),
      userId: req.session.userId,
      name: name.trim(),
      amount: parseFloat(amount),
      category: category || 'Other',
      date: date || new Date().toISOString().split('T')[0],
    };
    
    expenses.push(newExpense);
    
    if (writeFile(EXPENSES_FILE, expenses)) {
      res.status(201).json({ message: 'Expense added successfully', expense: newExpense });
    } else {
      res.status(500).json({ error: 'Failed to save expense' });
    }
  } catch (error) {
    console.error('Error adding expense:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/getExpenses', isAuthenticated, (req, res) => {
  try {
    const expenses = readFile(EXPENSES_FILE).filter((e) => e.userId === req.session.userId);
    res.json(expenses);
  } catch (error) {
    console.error('Error getting expenses:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/getTotal', isAuthenticated, (req, res) => {
  try {
    const expenses = readFile(EXPENSES_FILE).filter((e) => e.userId === req.session.userId);
    const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
    res.json({ total: total.toFixed(2) });
  } catch (error) {
    console.error('Error calculating total:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/deleteExpense/:id', isAuthenticated, (req, res) => {
  try {
    const { id } = req.params;
    let expenses = readFile(EXPENSES_FILE);
    const initialLength = expenses.length;
    expenses = expenses.filter((expense) => !(expense.id === id && expense.userId === req.session.userId));
    
    if (expenses.length === initialLength) {
      return res.status(404).json({ error: 'Expense not found or not authorized' });
    }
    
    if (writeFile(EXPENSES_FILE, expenses)) {
      res.json({ message: 'Expense deleted successfully' });
    } else {
      res.status(500).json({ error: 'Failed to delete expense' });
    }
  } catch (error) {
    console.error('Error deleting expense:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.put('/editExpense/:id', isAuthenticated, (req, res) => {
  try {
    const { id } = req.params;
    const { name, amount, category, date } = req.body;
    let expenses = readFile(EXPENSES_FILE);
    const expenseIndex = expenses.findIndex((expense) => expense.id === id && expense.userId === req.session.userId);
    
    if (expenseIndex === -1) {
      return res.status(404).json({ error: 'Expense not found or not authorized' });
    }
    
    if (name) expenses[expenseIndex].name = name.trim();
    if (amount) expenses[expenseIndex].amount = parseFloat(amount);
    if (category) expenses[expenseIndex].category = category;
    if (date) expenses[expenseIndex].date = date;
    
    if (writeFile(EXPENSES_FILE, expenses)) {
      res.json({ message: 'Expense updated successfully', expense: expenses[expenseIndex] });
    } else {
      res.status(500).json({ error: 'Failed to update expense' });
    }
  } catch (error) {
    console.error('Error editing expense:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/filter', isAuthenticated, (req, res) => {
  try {
    const { category, date, month } = req.query;
    let expenses = readFile(EXPENSES_FILE).filter((e) => e.userId === req.session.userId);
    
    if (category && category !== 'all') {
      expenses = expenses.filter((expense) => expense.category === category);
    }
    
    if (date) {
      expenses = expenses.filter((expense) => expense.date === date);
    }
    
    if (month) {
      expenses = expenses.filter((expense) => expense.date.startsWith(month));
    }
    
    res.json(expenses);
  } catch (error) {
    console.error('Error filtering expenses:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/stats', isAuthenticated, (req, res) => {
  try {
    const expenses = readFile(EXPENSES_FILE).filter((e) => e.userId === req.session.userId);
    const categoryTotals = {};
    
    expenses.forEach((expense) => {
      categoryTotals[expense.category] = (categoryTotals[expense.category] || 0) + expense.amount;
    });
    
    res.json({ labels: Object.keys(categoryTotals), data: Object.values(categoryTotals) });
  } catch (error) {
    console.error('Error getting stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/clearAll', isAuthenticated, (req, res) => {
  try {
    let expenses = readFile(EXPENSES_FILE).filter((e) => e.userId !== req.session.userId);
    
    if (writeFile(EXPENSES_FILE, expenses)) {
      res.json({ message: 'All expenses cleared successfully' });
    } else {
      res.status(500).json({ error: 'Failed to clear expenses' });
    }
  } catch (error) {
    console.error('Error clearing expenses:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/setLimit', isAuthenticated, (req, res) => {
  try {
    const { limit, date } = req.body;
    
    if (!limit || !date) {
      return res.status(400).json({ error: 'Limit and date are required' });
    }
    
    let limits = readFile(LIMITS_FILE);
    limits = limits.filter((l) => !(l.userId === req.session.userId && l.date === date));
    limits.push({ userId: req.session.userId, date, limit: parseFloat(limit) });
    
    if (writeFile(LIMITS_FILE, limits)) {
      res.json({ message: 'Spending limit set successfully' });
    } else {
      res.status(500).json({ error: 'Failed to set limit' });
    }
  } catch (error) {
    console.error('Error setting limit:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/getLimit', isAuthenticated, (req, res) => {
  try {
    const { date } = req.query;
    const limits = readFile(LIMITS_FILE);
    const limit = limits.find((l) => l.userId === req.session.userId && l.date === date);
    res.json({ limit: limit ? limit.limit : null });
  } catch (error) {
    console.error('Error getting limit:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
  console.log(`📊 Expense Tracker Lite is ready!`);
  console.log(`🔐 Auth system enabled`);
});