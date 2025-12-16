const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs-extra');
require('dotenv').config();

const recorderRoutes = require('./routes/recorder');
const runnerRoutes = require('./routes/runner');
const reportRoutes = require('./routes/report');
const mcpRoutes = require('./routes/mcp');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Serve static files from public directory
app.use(express.static(path.join(__dirname, '../public')));

// Ensure required directories exist
const dirs = [
  path.join(__dirname, '../tests'),
  path.join(__dirname, '../artifacts'),
  path.join(__dirname, '../reports')
];

dirs.forEach(dir => {
  fs.ensureDirSync(dir);
});

// Routes
app.use('/api/recorder', recorderRoutes);
app.use('/api/runner', runnerRoutes);
app.use('/api/report', reportRoutes);
app.use('/api/mcp', mcpRoutes);

// Serve frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
